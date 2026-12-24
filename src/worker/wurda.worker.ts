import init, { verifyRelease, Wurda } from "../wasm/pkg/web/wurda_wasm.js";
import type { VerifyReleaseResult } from "../wasm/pkg/web/types";
import type {
  PackMeta,
  WorkerInitErrorCode,
  WorkerMethod,
  WorkerProgress,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from "./protocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const decoder = new TextDecoder("utf-8", { fatal: true });
let engine: Wurda | null = null;

function post(msg: WorkerResponseMessage): void {
  ctx.postMessage(msg);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function postInitError(code: WorkerInitErrorCode, message: string, devMessage?: string): void {
  post({ type: "init-error", code, message, devMessage });
}

class ProgressTracker {
  private readonly loadedByKey = new Map<string, number>();
  private readonly totalByKey = new Map<string, number>();
  private lastEmit = 0;

  constructor(private readonly fallbackTotal: number) {}

  setTotal(key: string, total: number): void {
    if (total > 0) {
      this.totalByKey.set(key, total);
    }
  }

  setLoaded(key: string, loaded: number, force = false): void {
    this.loadedByKey.set(key, loaded);
    const now = performance.now();
    if (!force && now - this.lastEmit < 60) return;
    this.lastEmit = now;
    this.emit("downloading");
  }

  getLoaded(): number {
    let sum = 0;
    for (const v of this.loadedByKey.values()) sum += v;
    return sum;
  }

  getTotal(): number {
    let sum = 0;
    for (const v of this.totalByKey.values()) sum += v;
    return Math.max(this.fallbackTotal, sum);
  }

  emit(phase: WorkerProgress["phase"]): void {
    const loadedBytes = this.getLoaded();
    const totalBytes = Math.max(loadedBytes, this.getTotal());
    post({
      type: "progress",
      progress: { phase, loadedBytes, totalBytes },
    });
  }
}

async function fetchBytesWithProgress(
  url: string,
  key: string,
  tracker: ProgressTracker,
  initOpts?: RequestInit,
): Promise<Uint8Array> {
  const res = await fetch(url, initOpts);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const contentLengthHeader = res.headers.get("Content-Length");
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : 0;
  if (Number.isFinite(contentLength) && contentLength > 0) {
    tracker.setTotal(key, contentLength);
  }

  if (!res.body || typeof res.body.getReader !== "function") {
    const buf = new Uint8Array(await res.arrayBuffer());
    tracker.setTotal(key, buf.byteLength);
    tracker.setLoaded(key, buf.byteLength, true);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      chunks.push(value);
      loaded += value.byteLength;
      tracker.setLoaded(key, loaded);
    }
  }
  tracker.setTotal(key, loaded);
  tracker.setLoaded(key, loaded, true);

  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

interface DownloadedRelease {
  packBytes: Uint8Array;
  manifestBytes: Uint8Array | null;
  manifestSigBytes: Uint8Array | null;
  packSigBytes: Uint8Array | null;
}

async function downloadInscriptionsRelease(
  packMeta: PackMeta,
  tracker: ProgressTracker,
  requireSignatures: boolean,
  fetchInit?: RequestInit,
): Promise<{
  downloaded: DownloadedRelease | null;
  warning: string | null;
}> {
  const ins = packMeta.inscriptions;
  if (!ins?.file) {
    return { downloaded: null, warning: null };
  }
  if (requireSignatures && (!ins.manifest || !ins.manifestSig || !ins.packSig)) {
    return {
      downloaded: null,
      warning:
        "The inscriptions data could not be verified, so the dictionary opened without inscriptions.",
    };
  }
  try {
    const packPromise = fetchBytesWithProgress(
      `/packs/${ins.file}`,
      "ins-pack",
      tracker,
      fetchInit,
    );
    if (!requireSignatures) {
      const packBytes = await packPromise;
      return {
        downloaded: {
          packBytes,
          manifestBytes: null,
          manifestSigBytes: null,
          packSigBytes: null,
        },
        warning: null,
      };
    }
    const [packBytes, manifestBytes, manifestSigBytes, packSigBytes] = await Promise.all([
      packPromise,
      fetchBytesWithProgress(`/packs/${ins.manifest!}`, "ins-manifest", tracker, fetchInit),
      fetchBytesWithProgress(`/packs/${ins.manifestSig!}`, "ins-manifest-sig", tracker, fetchInit),
      fetchBytesWithProgress(`/packs/${ins.packSig!}`, "ins-pack-sig", tracker, fetchInit),
    ]);
    return {
      downloaded: { packBytes, manifestBytes, manifestSigBytes, packSigBytes },
      warning: null,
    };
  } catch {
    return {
      downloaded: null,
      warning:
        "The inscriptions data could not be loaded, so the dictionary opened without inscriptions.",
    };
  }
}

async function handleInit(forceReload = false): Promise<void> {
  const metaCacheMode: RequestCache = forceReload ? "reload" : "no-cache";
  const assetInit: RequestInit | undefined = forceReload ? { cache: "reload" } : undefined;
  const fixtureBuild = __WURDA_FIXTURE_BUILD__;
  const wasmReady = init();

  try {
    const metaRes = await fetch("/packs/pack-meta.json", { cache: metaCacheMode });
    if (!metaRes.ok) {
      postInitError(
        "load_failed",
        "The dictionary data could not be downloaded.",
        `Failed to fetch /packs/pack-meta.json (HTTP ${metaRes.status}). Run npm run setup.`,
      );
      return;
    }

    let packMeta: PackMeta;
    try {
      packMeta = (await metaRes.json()) as PackMeta;
    } catch (err) {
      postInitError(
        "load_failed",
        "The dictionary data could not be read.",
        `Invalid /packs/pack-meta.json: ${errorMessage(err)}`,
      );
      return;
    }

    if (!packMeta?.file) {
      postInitError(
        "load_failed",
        "The dictionary data could not be read.",
        "pack-meta.json is missing the lexicon filename.",
      );
      return;
    }

    if (!fixtureBuild && (!packMeta.manifest || !packMeta.manifestSig || !packMeta.packSig)) {
      postInitError(
        "verification_failed",
        "The dictionary data could not be verified.",
        "pack-meta.json is missing signature files (manifest, manifestSig, or packSig). Run npm run fetch-pack.",
      );
      return;
    }

    const expectedTotal =
      (typeof packMeta.size === "number" ? packMeta.size : 0) +
      (typeof packMeta.inscriptions?.size === "number" ? packMeta.inscriptions.size : 0);
    const tracker = new ProgressTracker(expectedTotal);
    if (typeof packMeta.size === "number" && packMeta.size > 0) {
      tracker.setTotal("lex-pack", packMeta.size);
    }
    if (typeof packMeta.inscriptions?.size === "number" && packMeta.inscriptions.size > 0) {
      tracker.setTotal("ins-pack", packMeta.inscriptions.size);
    }
    tracker.emit("downloading");

    const lexPackPromise = fetchBytesWithProgress(
      `/packs/${packMeta.file}`,
      "lex-pack",
      tracker,
      assetInit,
    );
    const lexMetaPromise = fixtureBuild
      ? Promise.resolve<[Uint8Array | null, Uint8Array | null, Uint8Array | null]>([
          null,
          null,
          null,
        ])
      : Promise.all([
          fetchBytesWithProgress(`/packs/${packMeta.manifest!}`, "lex-manifest", tracker, assetInit),
          fetchBytesWithProgress(
            `/packs/${packMeta.manifestSig!}`,
            "lex-manifest-sig",
            tracker,
            assetInit,
          ),
          fetchBytesWithProgress(`/packs/${packMeta.packSig!}`, "lex-pack-sig", tracker, assetInit),
        ]);

    let lexPackBytes: Uint8Array;
    let lexManifestBytes: Uint8Array | null;
    let lexManifestSigBytes: Uint8Array | null;
    let lexPackSigBytes: Uint8Array | null;
    let insDownload: { downloaded: DownloadedRelease | null; warning: string | null };

    try {
      const [packBytes, [manifestBytes, manifestSigBytes, packSigBytes], insResult] =
        await Promise.all([
          lexPackPromise,
          lexMetaPromise,
          downloadInscriptionsRelease(packMeta, tracker, !fixtureBuild, assetInit),
        ]);
      lexPackBytes = packBytes;
      lexManifestBytes = manifestBytes;
      lexManifestSigBytes = manifestSigBytes;
      lexPackSigBytes = packSigBytes;
      insDownload = insResult;
    } catch (err) {
      postInitError(
        "load_failed",
        "The dictionary data could not be downloaded.",
        errorMessage(err),
      );
      return;
    }

    await wasmReady;

    let verifyMs: number | null = null;
    let lexiconVerification: VerifyReleaseResult | null = null;
    let inscriptionsVerification: VerifyReleaseResult | null = null;
    let inscriptionsBytes: Uint8Array | null = insDownload.downloaded?.packBytes ?? null;
    let inscriptionsWarning: string | null = insDownload.warning;

    if (!fixtureBuild) {
      tracker.emit("verifying");
      const tVerify0 = performance.now();

      try {
        const lexManifestSig = decoder.decode(lexManifestSigBytes!);
        const lexPackSig = decoder.decode(lexPackSigBytes!);
        const lexEnv = verifyRelease(
          lexManifestBytes!,
          lexManifestSig,
          lexPackBytes,
          lexPackSig,
        );
        if (!lexEnv.ok) {
          postInitError(
            "verification_failed",
            "The dictionary data could not be verified.",
            `Lexicon verifyRelease failed (${lexEnv.error.code}): ${lexEnv.error.message}`,
          );
          return;
        }
        lexiconVerification = lexEnv.result;
      } catch (err) {
        postInitError(
          "verification_failed",
          "The dictionary data could not be verified.",
          `Lexicon signature check threw: ${errorMessage(err)}`,
        );
        return;
      }

      if (packMeta.version && lexiconVerification.data_version !== packMeta.version) {
        postInitError(
          "mismatch",
          "The dictionary files do not match. Please try again.",
          `pack-meta version ${packMeta.version} !== verified ${lexiconVerification.data_version}`,
        );
        return;
      }

      if (insDownload.downloaded) {
        try {
          const insManifestSig = decoder.decode(insDownload.downloaded.manifestSigBytes!);
          const insPackSig = decoder.decode(insDownload.downloaded.packSigBytes!);
          const insEnv = verifyRelease(
            insDownload.downloaded.manifestBytes!,
            insManifestSig,
            insDownload.downloaded.packBytes,
            insPackSig,
          );
          if (!insEnv.ok) {
            inscriptionsBytes = null;
            inscriptionsVerification = null;
            inscriptionsWarning =
              "The inscriptions data could not be verified, so the dictionary opened without inscriptions.";
          } else if (
            packMeta.inscriptions?.version &&
            insEnv.result.data_version !== packMeta.inscriptions.version
          ) {
            inscriptionsBytes = null;
            inscriptionsVerification = null;
            inscriptionsWarning =
              "The inscriptions data did not match this release, so the dictionary opened without inscriptions.";
          } else {
            inscriptionsVerification = insEnv.result;
          }
        } catch {
          inscriptionsBytes = null;
          inscriptionsVerification = null;
          inscriptionsWarning =
            "The inscriptions data could not be verified, so the dictionary opened without inscriptions.";
        }
      }

      verifyMs = Math.round((performance.now() - tVerify0) * 10) / 10;
    }

    tracker.emit("opening");
    const t0 = performance.now();
    engine?.free();
    engine = inscriptionsBytes
      ? Wurda.withInscriptions([lexPackBytes], inscriptionsBytes)
      : new Wurda([lexPackBytes]);
    const openMs = Math.round((performance.now() - t0) * 10) / 10;

    const infoEnv = engine.info();
    const scriptsEnv = engine.scripts();
    const pairingsEnv = engine.pairings();
    const profilesEnv = engine.profiles();
    if (!infoEnv.ok) throw new Error(`${infoEnv.error.code}: ${infoEnv.error.message}`);
    if (!scriptsEnv.ok) throw new Error(`${scriptsEnv.error.code}: ${scriptsEnv.error.message}`);
    if (!pairingsEnv.ok) throw new Error(`${pairingsEnv.error.code}: ${pairingsEnv.error.message}`);
    if (!profilesEnv.ok) throw new Error(`${profilesEnv.error.code}: ${profilesEnv.error.message}`);

    const effectiveMeta: PackMeta = inscriptionsBytes
      ? packMeta
      : { ...packMeta, inscriptions: null };

    post({
      type: "ready",
      payload: {
        packMeta: effectiveMeta,
        openMs,
        verifyMs,
        fixtureBuild,
        lexiconVerification,
        inscriptionsVerification,
        inscriptionsWarning,
        info: infoEnv.result,
        scripts: scriptsEnv.result,
        pairings: pairingsEnv.result,
        profiles: profilesEnv.result,
      },
    });
  } catch (err) {
    postInitError(
      "load_failed",
      "The dictionary could not be opened.",
      errorMessage(err),
    );
  }
}

function dispatch(w: Wurda, method: WorkerMethod, arg: unknown): unknown {
  switch (method) {
    case "info":
      return w.info();
    case "scripts":
      return w.scripts();
    case "pairings":
      return w.pairings();
    case "profiles":
      return w.profiles();
    case "search":
      return w.search(arg as Parameters<Wurda["search"]>[0]);
    case "entry":
      return w.entry(arg as Parameters<Wurda["entry"]>[0]);
    case "etymology":
      return w.etymology(arg as Parameters<Wurda["etymology"]>[0]);
    case "paradigm":
      return w.paradigm(arg as Parameters<Wurda["paradigm"]>[0]);
    case "analyse":
      return w.analyse(arg as Parameters<Wurda["analyse"]>[0]);
    case "attestations":
      return w.attestations(arg as string);
    case "inscription":
      return w.inscription(arg as string);
    case "inscriptions":
      return w.inscriptions();
    case "buildName": {
      const req = arg as { first: string; second: string; female?: boolean };
      return w.buildName(req.first, req.second, req.female);
    }
    case "nameElements":
      return w.nameElements();
    case "write":
      return w.write(arg as Parameters<Wurda["write"]>[0]);
    case "read":
      return w.read(arg as Parameters<Wurda["read"]>[0]);
    case "transliterate":
      return w.transliterate(arg as Parameters<Wurda["transliterate"]>[0]);
    case "alliterate":
      return w.alliterate(arg as Parameters<Wurda["alliterate"]>[0]);
    case "rhyme":
      return w.rhyme(arg as Parameters<Wurda["rhyme"]>[0]);
    case "compare":
      return w.compare(arg as Parameters<Wurda["compare"]>[0]);
    case "metre":
      return w.metre(arg as Parameters<Wurda["metre"]>[0]);
    case "metres":
      return w.metres();
  }
}

ctx.addEventListener("message", (event: MessageEvent<WorkerRequestMessage>) => {
  const msg = event.data;
  if (msg.type === "init") {
    void handleInit(Boolean(msg.forceReload));
    return;
  }
  if (!engine) {
    post({ type: "call-error", id: msg.id, message: "Engine is not initialized yet." });
    return;
  }
  try {
    const envelope = dispatch(engine, msg.method, msg.arg) as Extract<
      WorkerResponseMessage,
      { type: "result" }
    >["envelope"];
    post({ type: "result", id: msg.id, envelope });
  } catch (err) {
    post({ type: "call-error", id: msg.id, message: errorMessage(err) });
  }
});
