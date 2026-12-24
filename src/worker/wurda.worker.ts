import init, { verifyRelease, Wurda } from "../wasm/pkg/web/wurda_wasm.js";
import type { VerifyReleaseResult } from "../wasm/pkg/web/types";
import type {
  OptionalPackMeta,
  PackMeta,
  WorkerInitErrorCode,
  WorkerMethod,
  WorkerProgress,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from "./protocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const decoder = new TextDecoder("utf-8", { fatal: true });
const PACK_CACHE_NAME = "wurda-packs-v1";

let engine: Wurda | null = null;
let loadedPackMeta: PackMeta | null = null;
let pgmcPackBytes: Uint8Array | null = null;
let inscriptionsBytesRef: Uint8Array | null = null;
const optionalPackBytes = new Map<string, Uint8Array>();

function post(msg: WorkerResponseMessage): void {
  ctx.postMessage(msg);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function postInitError(code: WorkerInitErrorCode, message: string, devMessage?: string): void {
  post({ type: "init-error", code, message, devMessage });
}

function postLanguageError(
  language: string,
  code: WorkerInitErrorCode,
  message: string,
  devMessage?: string,
): void {
  post({ type: "language-error", language, code, message, devMessage });
}

function hasSignatures(meta: {
  manifest?: string;
  manifestSig?: string;
  packSig?: string;
}): boolean {
  return Boolean(meta.manifest && meta.manifestSig && meta.packSig);
}

async function readFromPackCache(url: string): Promise<Uint8Array | null> {
  try {
    if (typeof caches === "undefined") return null;
    const cache = await caches.open(PACK_CACHE_NAME);
    const hit = await cache.match(url);
    if (!hit) return null;
    return new Uint8Array(await hit.arrayBuffer());
  } catch {
    return null;
  }
}

async function writeToPackCache(url: string, bytes: Uint8Array, contentType: string): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(PACK_CACHE_NAME);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await cache.put(
      url,
      new Response(copy, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(copy.byteLength),
        },
      }),
    );
  } catch {
    // Ignore Cache Storage errors in private/restricted browsing contexts.
  }
}

class ProgressTracker {
  private readonly loadedByKey = new Map<string, number>();
  private readonly totalByKey = new Map<string, number>();
  private lastEmit = 0;

  constructor(
    private readonly fallbackTotal: number,
    private readonly onEmit: (progress: WorkerProgress) => void,
  ) {}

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
    this.onEmit({ phase, loadedBytes, totalBytes });
  }
}

interface FetchResult {
  bytes: Uint8Array;
  fromCache: boolean;
}

async function fetchBytesWithProgress(
  url: string,
  key: string,
  tracker: ProgressTracker,
  options?: { forceReload?: boolean; useCache?: boolean },
): Promise<FetchResult> {
  const forceReload = Boolean(options?.forceReload);
  const useCache = options?.useCache !== false;

  if (useCache && !forceReload) {
    const cached = await readFromPackCache(url);
    if (cached && cached.byteLength > 0) {
      tracker.setTotal(key, cached.byteLength);
      tracker.setLoaded(key, cached.byteLength, true);
      return { bytes: cached, fromCache: true };
    }
  }

  const initOpts: RequestInit | undefined = forceReload ? { cache: "reload" } : undefined;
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
    return { bytes: buf, fromCache: false };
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
  return { bytes: out, fromCache: false };
}

interface DownloadedRelease {
  packBytes: Uint8Array;
  manifestBytes: Uint8Array | null;
  manifestSigBytes: Uint8Array | null;
  packSigBytes: Uint8Array | null;
  fromCache: boolean;
}

async function cacheVerifiedRelease(
  packFile: string,
  meta: { manifest?: string; manifestSig?: string; packSig?: string },
  downloaded: DownloadedRelease,
): Promise<void> {
  if (downloaded.fromCache) return;
  const tasks: Promise<void>[] = [
    writeToPackCache(`/packs/${packFile}`, downloaded.packBytes, "application/octet-stream"),
  ];
  if (downloaded.manifestBytes && meta.manifest) {
    tasks.push(
      writeToPackCache(`/packs/${meta.manifest}`, downloaded.manifestBytes, "application/json"),
    );
  }
  if (downloaded.manifestSigBytes && meta.manifestSig) {
    tasks.push(
      writeToPackCache(`/packs/${meta.manifestSig}`, downloaded.manifestSigBytes, "text/plain"),
    );
  }
  if (downloaded.packSigBytes && meta.packSig) {
    tasks.push(writeToPackCache(`/packs/${meta.packSig}`, downloaded.packSigBytes, "text/plain"));
  }
  await Promise.all(tasks);
}

async function downloadInscriptionsRelease(
  packMeta: PackMeta,
  tracker: ProgressTracker,
  fixtureBuild: boolean,
  forceReload: boolean,
): Promise<{
  downloaded: DownloadedRelease | null;
  signed: boolean;
  warning: string | null;
}> {
  const ins = packMeta.inscriptions;
  if (!ins?.file) {
    return { downloaded: null, signed: false, warning: null };
  }
  const signed = hasSignatures(ins);
  if (!signed && !fixtureBuild) {
    return {
      downloaded: null,
      signed: false,
      warning:
        "The inscriptions data could not be verified, so the dictionary opened without inscriptions.",
    };
  }
  try {
    const fetchOpts = { forceReload };
    const packPromise = fetchBytesWithProgress(`/packs/${ins.file}`, "ins-pack", tracker, fetchOpts);
    if (!signed) {
      const packRes = await packPromise;
      return {
        downloaded: {
          packBytes: packRes.bytes,
          manifestBytes: null,
          manifestSigBytes: null,
          packSigBytes: null,
          fromCache: packRes.fromCache,
        },
        signed: false,
        warning: null,
      };
    }
    const [packRes, manifestRes, manifestSigRes, packSigRes] = await Promise.all([
      packPromise,
      fetchBytesWithProgress(`/packs/${ins.manifest!}`, "ins-manifest", tracker, fetchOpts),
      fetchBytesWithProgress(`/packs/${ins.manifestSig!}`, "ins-manifest-sig", tracker, fetchOpts),
      fetchBytesWithProgress(`/packs/${ins.packSig!}`, "ins-pack-sig", tracker, fetchOpts),
    ]);
    return {
      downloaded: {
        packBytes: packRes.bytes,
        manifestBytes: manifestRes.bytes,
        manifestSigBytes: manifestSigRes.bytes,
        packSigBytes: packSigRes.bytes,
        fromCache:
          packRes.fromCache &&
          manifestRes.fromCache &&
          manifestSigRes.fromCache &&
          packSigRes.fromCache,
      },
      signed: true,
      warning: null,
    };
  } catch {
    return {
      downloaded: null,
      signed,
      warning:
        "The inscriptions data could not be loaded, so the dictionary opened without inscriptions.",
    };
  }
}

function buildEngine(
  primaryBytes: Uint8Array,
  optMap: Map<string, Uint8Array>,
  insBytes: Uint8Array | null,
): Wurda {
  const packs: Uint8Array[] = [primaryBytes, ...optMap.values()];
  return insBytes ? Wurda.withInscriptions(packs, insBytes) : new Wurda(packs);
}

async function handleInit(forceReload = false): Promise<void> {
  const metaCacheMode: RequestCache = forceReload ? "reload" : "no-cache";
  const fixtureBuild = __WURDA_FIXTURE_BUILD__;
  const wasmReady = init();

  try {
    let packMeta: PackMeta;
    let metaText: string | null = null;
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
      metaText = await metaRes.text();
    } catch (err) {
      if (!forceReload) {
        const cached = await readFromPackCache("/packs/pack-meta.json");
        if (cached && cached.byteLength > 0) {
          metaText = decoder.decode(cached);
        }
      }
      if (metaText === null) {
        postInitError(
          "load_failed",
          "The dictionary data could not be downloaded.",
          `Failed to fetch /packs/pack-meta.json: ${errorMessage(err)}`,
        );
        return;
      }
    }

    try {
      packMeta = JSON.parse(metaText) as PackMeta;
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

    void writeToPackCache(
      "/packs/pack-meta.json",
      new TextEncoder().encode(metaText),
      "application/json",
    );

    const lexSigned = hasSignatures(packMeta);
    if (!lexSigned && !fixtureBuild) {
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
    const tracker = new ProgressTracker(expectedTotal, (progress) =>
      post({ type: "progress", progress }),
    );
    if (typeof packMeta.size === "number" && packMeta.size > 0) {
      tracker.setTotal("lex-pack", packMeta.size);
    }
    if (typeof packMeta.inscriptions?.size === "number" && packMeta.inscriptions.size > 0) {
      tracker.setTotal("ins-pack", packMeta.inscriptions.size);
    }
    tracker.emit("downloading");

    const fetchOpts = { forceReload };
    const lexPackPromise = fetchBytesWithProgress(
      `/packs/${packMeta.file}`,
      "lex-pack",
      tracker,
      fetchOpts,
    );
    const lexMetaPromise = !lexSigned
      ? Promise.resolve<null>(null)
      : Promise.all([
          fetchBytesWithProgress(`/packs/${packMeta.manifest!}`, "lex-manifest", tracker, fetchOpts),
          fetchBytesWithProgress(
            `/packs/${packMeta.manifestSig!}`,
            "lex-manifest-sig",
            tracker,
            fetchOpts,
          ),
          fetchBytesWithProgress(`/packs/${packMeta.packSig!}`, "lex-pack-sig", tracker, fetchOpts),
        ]);

    let lexDownloaded: DownloadedRelease;
    let insDownload: { downloaded: DownloadedRelease | null; signed: boolean; warning: string | null };

    try {
      const [packRes, sigRes, insResult] = await Promise.all([
        lexPackPromise,
        lexMetaPromise,
        downloadInscriptionsRelease(packMeta, tracker, fixtureBuild, forceReload),
      ]);
      lexDownloaded = {
        packBytes: packRes.bytes,
        manifestBytes: sigRes ? sigRes[0].bytes : null,
        manifestSigBytes: sigRes ? sigRes[1].bytes : null,
        packSigBytes: sigRes ? sigRes[2].bytes : null,
        fromCache:
          packRes.fromCache &&
          (!sigRes || (sigRes[0].fromCache && sigRes[1].fromCache && sigRes[2].fromCache)),
      };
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

    if (lexSigned || (insDownload.downloaded && insDownload.signed)) {
      tracker.emit("verifying");
      const tVerify0 = performance.now();

      if (lexSigned) {
        try {
          const lexManifestSig = decoder.decode(lexDownloaded.manifestSigBytes!);
          const lexPackSig = decoder.decode(lexDownloaded.packSigBytes!);
          const lexEnv = verifyRelease(
            lexDownloaded.manifestBytes!,
            lexManifestSig,
            lexDownloaded.packBytes,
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
      }

      if (insDownload.downloaded && insDownload.signed) {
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
    const nextEngine = buildEngine(lexDownloaded.packBytes, new Map(), inscriptionsBytes);
    const openMs = Math.round((performance.now() - t0) * 10) / 10;

    const infoEnv = nextEngine.info();
    const scriptsEnv = nextEngine.scripts();
    const pairingsEnv = nextEngine.pairings();
    const profilesEnv = nextEngine.profiles();
    if (!infoEnv.ok) {
      nextEngine.free();
      throw new Error(`${infoEnv.error.code}: ${infoEnv.error.message}`);
    }
    if (!scriptsEnv.ok) {
      nextEngine.free();
      throw new Error(`${scriptsEnv.error.code}: ${scriptsEnv.error.message}`);
    }
    if (!pairingsEnv.ok) {
      nextEngine.free();
      throw new Error(`${pairingsEnv.error.code}: ${pairingsEnv.error.message}`);
    }
    if (!profilesEnv.ok) {
      nextEngine.free();
      throw new Error(`${profilesEnv.error.code}: ${profilesEnv.error.message}`);
    }

    engine?.free();
    engine = nextEngine;
    pgmcPackBytes = lexDownloaded.packBytes;
    inscriptionsBytesRef = inscriptionsBytes;
    optionalPackBytes.clear();

    const effectiveMeta: PackMeta = inscriptionsBytes
      ? packMeta
      : { ...packMeta, inscriptions: null };
    loadedPackMeta = effectiveMeta;

    void cacheVerifiedRelease(packMeta.file, packMeta, lexDownloaded);
    if (inscriptionsBytes && insDownload.downloaded && packMeta.inscriptions) {
      void cacheVerifiedRelease(
        packMeta.inscriptions.file,
        packMeta.inscriptions,
        insDownload.downloaded,
      );
    }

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
    postInitError("load_failed", "The dictionary could not be opened.", errorMessage(err));
  }
}

async function handleLoadLanguage(language: string, forceReload = false): Promise<void> {
  if (!engine || !pgmcPackBytes || !loadedPackMeta) {
    postLanguageError(
      language,
      "load_failed",
      "The main dictionary is not ready yet.",
      "load-language called before init completed.",
    );
    return;
  }

  const optMeta: OptionalPackMeta | undefined = loadedPackMeta.optionalPacks?.[language];
  if (!optMeta?.file) {
    postLanguageError(
      language,
      "load_failed",
      `The ${language === "non" ? "Old Norse" : language} dictionary is not available in this build.`,
      `pack-meta.json has no optionalPacks.${language} entry.`,
    );
    return;
  }

  if (!forceReload && optionalPackBytes.has(language)) {
    const infoEnv = engine.info();
    if (infoEnv.ok) {
      post({
        type: "language-ready",
        language,
        payload: {
          language,
          openMs: 0,
          verifyMs: null,
          verification: null,
          info: infoEnv.result,
        },
      });
      return;
    }
  }

  const fixtureBuild = __WURDA_FIXTURE_BUILD__;
  const signed = hasSignatures(optMeta);
  if (!signed && !fixtureBuild) {
    postLanguageError(
      language,
      "verification_failed",
      "The Old Norse dictionary could not be verified.",
      `optionalPacks.${language} is missing signature files and WURDA_FIXTURE_BUILD is not enabled.`,
    );
    return;
  }

  const tracker = new ProgressTracker(typeof optMeta.size === "number" ? optMeta.size : 0, (p) =>
    post({ type: "language-progress", language, progress: p }),
  );
  if (typeof optMeta.size === "number" && optMeta.size > 0) {
    tracker.setTotal(`opt-${language}-pack`, optMeta.size);
  }
  tracker.emit("downloading");

  let downloaded: DownloadedRelease;
  try {
    const fetchOpts = { forceReload };
    const packPromise = fetchBytesWithProgress(
      `/packs/${optMeta.file}`,
      `opt-${language}-pack`,
      tracker,
      fetchOpts,
    );
    const sigPromise = !signed
      ? Promise.resolve<null>(null)
      : Promise.all([
          fetchBytesWithProgress(
            `/packs/${optMeta.manifest!}`,
            `opt-${language}-manifest`,
            tracker,
            fetchOpts,
          ),
          fetchBytesWithProgress(
            `/packs/${optMeta.manifestSig!}`,
            `opt-${language}-manifest-sig`,
            tracker,
            fetchOpts,
          ),
          fetchBytesWithProgress(
            `/packs/${optMeta.packSig!}`,
            `opt-${language}-pack-sig`,
            tracker,
            fetchOpts,
          ),
        ]);
    const [packRes, sigRes] = await Promise.all([packPromise, sigPromise]);
    downloaded = {
      packBytes: packRes.bytes,
      manifestBytes: sigRes ? sigRes[0].bytes : null,
      manifestSigBytes: sigRes ? sigRes[1].bytes : null,
      packSigBytes: sigRes ? sigRes[2].bytes : null,
      fromCache:
        packRes.fromCache &&
        (!sigRes || (sigRes[0].fromCache && sigRes[1].fromCache && sigRes[2].fromCache)),
    };
  } catch (err) {
    postLanguageError(
      language,
      "load_failed",
      "The Old Norse dictionary could not be downloaded.",
      errorMessage(err),
    );
    return;
  }

  let verifyMs: number | null = null;
  let verification: VerifyReleaseResult | null = null;
  if (signed) {
    tracker.emit("verifying");
    const tVerify0 = performance.now();
    try {
      const manifestSig = decoder.decode(downloaded.manifestSigBytes!);
      const packSig = decoder.decode(downloaded.packSigBytes!);
      const env = verifyRelease(downloaded.manifestBytes!, manifestSig, downloaded.packBytes, packSig);
      if (!env.ok) {
        postLanguageError(
          language,
          "verification_failed",
          "The Old Norse dictionary could not be verified.",
          `verifyRelease failed (${env.error.code}): ${env.error.message}`,
        );
        return;
      }
      verification = env.result;
    } catch (err) {
      postLanguageError(
        language,
        "verification_failed",
        "The Old Norse dictionary could not be verified.",
        `Signature check threw: ${errorMessage(err)}`,
      );
      return;
    }
    if (optMeta.version && verification.data_version !== optMeta.version) {
      postLanguageError(
        language,
        "mismatch",
        "The Old Norse dictionary files do not match. Please try again.",
        `pack-meta version ${optMeta.version} !== verified ${verification.data_version}`,
      );
      return;
    }
    verifyMs = Math.round((performance.now() - tVerify0) * 10) / 10;
  }

  tracker.emit("opening");
  const nextOptional = new Map(optionalPackBytes);
  nextOptional.set(language, downloaded.packBytes);

  try {
    const t0 = performance.now();
    const nextEngine = buildEngine(pgmcPackBytes, nextOptional, inscriptionsBytesRef);
    const infoEnv = nextEngine.info();
    if (!infoEnv.ok) {
      nextEngine.free();
      throw new Error(`${infoEnv.error.code}: ${infoEnv.error.message}`);
    }
    const openMs = Math.round((performance.now() - t0) * 10) / 10;

    // Only swap after construction succeeds so Proto-Germanic keeps working on failure.
    engine.free();
    engine = nextEngine;
    optionalPackBytes.set(language, downloaded.packBytes);

    void cacheVerifiedRelease(optMeta.file, optMeta, downloaded);

    post({
      type: "language-ready",
      language,
      payload: {
        language,
        openMs,
        verifyMs,
        verification,
        info: infoEnv.result,
      },
    });
  } catch (err) {
    postLanguageError(
      language,
      "load_failed",
      "The Old Norse dictionary could not be opened.",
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
  if (msg.type === "load-language") {
    void handleLoadLanguage(msg.language, Boolean(msg.forceReload));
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
