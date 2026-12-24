import init, { verifyRelease, Wurda } from "../wasm/pkg/web/wurda_wasm.js";
import type { VerifyReleaseResult } from "../wasm/pkg/web/types";
import type {
  InscriptionsPackMeta,
  InscriptionsPackVerification,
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
  meta: InscriptionsPackMeta;
  packBytes: Uint8Array;
  manifestBytes: Uint8Array | null;
  manifestSigBytes: Uint8Array | null;
  packSigBytes: Uint8Array | null;
}

function listConfiguredInscriptionsPacks(packMeta: PackMeta): InscriptionsPackMeta[] {
  if (Array.isArray(packMeta.inscriptionsPacks) && packMeta.inscriptionsPacks.length > 0) {
    return packMeta.inscriptionsPacks;
  }
  if (packMeta.inscriptions?.file) {
    return [packMeta.inscriptions];
  }
  return [];
}

function inscriptionsPackLabel(meta: InscriptionsPackMeta): string {
  if (meta.label) return meta.label;
  if (meta.corpus === "continental") return "Germany and neighbours";
  if (meta.corpus === "scandinavia") return "Scandinavia";
  return meta.file;
}

function formatMissingInscriptionsWarning(
  missing: ReadonlyArray<{ label: string; reason: "load" | "verify" | "mismatch" }>,
  loadedCount: number,
): string | null {
  if (missing.length === 0) return null;
  const names = missing.map((m) => m.label).join(", ");
  const hasLoadFail = missing.some((m) => m.reason === "load");
  const hasMismatch = missing.some((m) => m.reason === "mismatch");
  const verb =
    hasLoadFail
      ? "could not be loaded"
      : hasMismatch
        ? "did not match this release"
        : "could not be verified";
  if (loadedCount === 0) {
    return `The inscriptions data ${verb}, so the dictionary opened without inscriptions.`;
  }
  return `The ${names} inscriptions pack ${verb}, so those inscriptions are not shown.`;
}

async function downloadOneInscriptionsRelease(
  ins: InscriptionsPackMeta,
  keyPrefix: string,
  tracker: ProgressTracker,
  requireSignatures: boolean,
  fetchInit?: RequestInit,
): Promise<{
  downloaded: DownloadedRelease | null;
  missing: { label: string; reason: "load" | "verify" | "mismatch" } | null;
}> {
  const label = inscriptionsPackLabel(ins);
  if (!ins.file) {
    return { downloaded: null, missing: { label, reason: "load" } };
  }
  if (requireSignatures && (!ins.manifest || !ins.manifestSig || !ins.packSig)) {
    return { downloaded: null, missing: { label, reason: "verify" } };
  }
  try {
    const packPromise = fetchBytesWithProgress(
      `/packs/${ins.file}`,
      `${keyPrefix}-pack`,
      tracker,
      fetchInit,
    );
    if (!requireSignatures) {
      const packBytes = await packPromise;
      return {
        downloaded: {
          meta: ins,
          packBytes,
          manifestBytes: null,
          manifestSigBytes: null,
          packSigBytes: null,
        },
        missing: null,
      };
    }
    const [packBytes, manifestBytes, manifestSigBytes, packSigBytes] = await Promise.all([
      packPromise,
      fetchBytesWithProgress(
        `/packs/${ins.manifest!}`,
        `${keyPrefix}-manifest`,
        tracker,
        fetchInit,
      ),
      fetchBytesWithProgress(
        `/packs/${ins.manifestSig!}`,
        `${keyPrefix}-manifest-sig`,
        tracker,
        fetchInit,
      ),
      fetchBytesWithProgress(
        `/packs/${ins.packSig!}`,
        `${keyPrefix}-pack-sig`,
        tracker,
        fetchInit,
      ),
    ]);
    return {
      downloaded: { meta: ins, packBytes, manifestBytes, manifestSigBytes, packSigBytes },
      missing: null,
    };
  } catch {
    return { downloaded: null, missing: { label, reason: "load" } };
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

    const configuredInsPacks = listConfiguredInscriptionsPacks(packMeta);
    const expectedTotal =
      (typeof packMeta.size === "number" ? packMeta.size : 0) +
      configuredInsPacks.reduce((sum, p) => sum + (typeof p.size === "number" ? p.size : 0), 0);
    const tracker = new ProgressTracker(expectedTotal);
    if (typeof packMeta.size === "number" && packMeta.size > 0) {
      tracker.setTotal("lex-pack", packMeta.size);
    }
    configuredInsPacks.forEach((p, idx) => {
      if (typeof p.size === "number" && p.size > 0) {
        tracker.setTotal(`ins-${idx}-pack`, p.size);
      }
    });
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
    let insDownloads: Array<{
      downloaded: DownloadedRelease | null;
      missing: { label: string; reason: "load" | "verify" | "mismatch" } | null;
    }>;

    try {
      const [packBytes, [manifestBytes, manifestSigBytes, packSigBytes], insResults] =
        await Promise.all([
          lexPackPromise,
          lexMetaPromise,
          Promise.all(
            configuredInsPacks.map((ins, idx) =>
              downloadOneInscriptionsRelease(ins, `ins-${idx}`, tracker, !fixtureBuild, assetInit),
            ),
          ),
        ]);
      lexPackBytes = packBytes;
      lexManifestBytes = manifestBytes;
      lexManifestSigBytes = manifestSigBytes;
      lexPackSigBytes = packSigBytes;
      insDownloads = insResults;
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
    const missingIns: Array<{ label: string; reason: "load" | "verify" | "mismatch" }> = [];
    const verifiedInsMetas: InscriptionsPackMeta[] = [];
    const verifiedInsBytes: Uint8Array[] = [];
    const inscriptionsVerifications: InscriptionsPackVerification[] = [];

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

      for (const item of insDownloads) {
        if (item.missing) {
          missingIns.push(item.missing);
          continue;
        }
        const dl = item.downloaded;
        if (!dl) continue;
        const label = inscriptionsPackLabel(dl.meta);
        try {
          const insManifestSig = decoder.decode(dl.manifestSigBytes!);
          const insPackSig = decoder.decode(dl.packSigBytes!);
          const insEnv = verifyRelease(
            dl.manifestBytes!,
            insManifestSig,
            dl.packBytes,
            insPackSig,
          );
          if (!insEnv.ok) {
            missingIns.push({ label, reason: "verify" });
          } else if (dl.meta.version && insEnv.result.data_version !== dl.meta.version) {
            missingIns.push({ label, reason: "mismatch" });
          } else {
            verifiedInsMetas.push(dl.meta);
            verifiedInsBytes.push(dl.packBytes);
            inscriptionsVerifications.push({
              corpus: dl.meta.corpus ?? "scandinavia",
              label,
              file: dl.meta.file,
              verification: insEnv.result,
            });
          }
        } catch {
          missingIns.push({ label, reason: "verify" });
        }
      }

      verifyMs = Math.round((performance.now() - tVerify0) * 10) / 10;
    } else {
      for (const item of insDownloads) {
        if (item.missing) {
          missingIns.push(item.missing);
          continue;
        }
        if (item.downloaded) {
          verifiedInsMetas.push(item.downloaded.meta);
          verifiedInsBytes.push(item.downloaded.packBytes);
        }
      }
    }

    tracker.emit("opening");
    const t0 = performance.now();
    engine?.free();
    if (verifiedInsBytes.length > 0) {
      engine = Wurda.withInscriptionsPacks([lexPackBytes], verifiedInsBytes);
    } else {
      engine = new Wurda([lexPackBytes]);
    }
    const openMs = Math.round((performance.now() - t0) * 10) / 10;

    const infoEnv = engine.info();
    const scriptsEnv = engine.scripts();
    const pairingsEnv = engine.pairings();
    const profilesEnv = engine.profiles();
    if (!infoEnv.ok) throw new Error(`${infoEnv.error.code}: ${infoEnv.error.message}`);
    if (!scriptsEnv.ok) throw new Error(`${scriptsEnv.error.code}: ${scriptsEnv.error.message}`);
    if (!pairingsEnv.ok) throw new Error(`${pairingsEnv.error.code}: ${pairingsEnv.error.message}`);
    if (!profilesEnv.ok) throw new Error(`${profilesEnv.error.code}: ${profilesEnv.error.message}`);

    const inscriptionsWarning = formatMissingInscriptionsWarning(missingIns, verifiedInsBytes.length);
    const effectiveMeta: PackMeta = {
      ...packMeta,
      inscriptions: verifiedInsMetas[0] ?? null,
      inscriptionsPacks: verifiedInsMetas,
    };

    post({
      type: "ready",
      payload: {
        packMeta: effectiveMeta,
        openMs,
        verifyMs,
        fixtureBuild,
        lexiconVerification,
        inscriptionsVerification: inscriptionsVerifications[0]?.verification ?? null,
        inscriptionsVerifications,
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
