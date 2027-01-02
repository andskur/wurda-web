import init, { openWithLore, verifyPack, verifyRelease, Wurda } from "../wasm/pkg/web/wurda_wasm.js";
import type { VerifyReleaseResult } from "../wasm/pkg/web/types";
import {
  isOriginNoteGloss,
  languagePosFallback,
  primaryMeaningOrFallback,
} from "../lib/glosses";
import { languageLabel } from "../lib/pairings";
import type {
  InscriptionsPackMeta,
  InscriptionsPackVerification,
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
let runeLoreBytes: Uint8Array | null = null;
let baseInscriptionsBytesList: Uint8Array[] = [];
const optionalPackBytes = new Map<string, Uint8Array>();
const optionalInscriptionsBytes = new Map<string, Uint8Array[]>();
const deferredInscriptionsBytes = new Map<string, Uint8Array[]>();
const deferredInscriptionsInflight = new Set<string>();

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
  meta?: InscriptionsPackMeta;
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
  if (meta.corpus === "viking-age") return "Viking Age Scandinavia";
  if (meta.corpus === "medieval") return "Medieval Scandinavia and North Atlantic";
  if (meta.corpus === "scandinavia") return "Scandinavia";
  if (meta.corpus === "old-english") return "Old English finds";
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
  fixtureBuild: boolean,
  forceReload: boolean,
): Promise<{
  downloaded: DownloadedRelease | null;
  signed: boolean;
  missing: { label: string; reason: "load" | "verify" | "mismatch" } | null;
}> {
  const label = inscriptionsPackLabel(ins);
  if (!ins.file) {
    return { downloaded: null, signed: false, missing: { label, reason: "load" } };
  }
  const signed = hasSignatures(ins);
  if (!signed && !fixtureBuild) {
    return { downloaded: null, signed: false, missing: { label, reason: "verify" } };
  }
  try {
    const fetchOpts = { forceReload };
    const packPromise = fetchBytesWithProgress(
      `/packs/${ins.file}`,
      `${keyPrefix}-pack`,
      tracker,
      fetchOpts,
    );
    if (!signed) {
      const packRes = await packPromise;
      return {
        downloaded: {
          meta: ins,
          packBytes: packRes.bytes,
          manifestBytes: null,
          manifestSigBytes: null,
          packSigBytes: null,
          fromCache: packRes.fromCache,
        },
        signed: false,
        missing: null,
      };
    }
    const [packRes, manifestRes, manifestSigRes, packSigRes] = await Promise.all([
      packPromise,
      fetchBytesWithProgress(
        `/packs/${ins.manifest!}`,
        `${keyPrefix}-manifest`,
        tracker,
        fetchOpts,
      ),
      fetchBytesWithProgress(
        `/packs/${ins.manifestSig!}`,
        `${keyPrefix}-manifest-sig`,
        tracker,
        fetchOpts,
      ),
      fetchBytesWithProgress(
        `/packs/${ins.packSig!}`,
        `${keyPrefix}-pack-sig`,
        tracker,
        fetchOpts,
      ),
    ]);
    return {
      downloaded: {
        meta: ins,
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
      missing: null,
    };
  } catch {
    return { downloaded: null, signed, missing: { label, reason: "load" } };
  }
}

function buildEngine(
  primaryBytes: Uint8Array,
  optMap: Map<string, Uint8Array>,
  insBytesList: Uint8Array[],
  loreBytes: Uint8Array | null = runeLoreBytes,
): Wurda {
  const packs: Uint8Array[] = [primaryBytes, ...optMap.values()];
  if (loreBytes) {
    return openWithLore(packs, insBytesList, loreBytes);
  }
  return insBytesList.length > 0
    ? Wurda.withInscriptionsPacks(packs, insBytesList)
    : new Wurda(packs);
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

    const configuredInsPacks = listConfiguredInscriptionsPacks(packMeta);
    const expectedTotal =
      (typeof packMeta.size === "number" ? packMeta.size : 0) +
      configuredInsPacks.reduce((sum, p) => sum + (typeof p.size === "number" ? p.size : 0), 0);
    const tracker = new ProgressTracker(expectedTotal, (progress) =>
      post({ type: "progress", progress }),
    );
    if (typeof packMeta.size === "number" && packMeta.size > 0) {
      tracker.setTotal("lex-pack", packMeta.size);
    }
    configuredInsPacks.forEach((p, idx) => {
      if (typeof p.size === "number" && p.size > 0) {
        tracker.setTotal(`ins-${idx}-pack`, p.size);
      }
    });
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
    let insDownloads: Array<{
      downloaded: DownloadedRelease | null;
      signed: boolean;
      missing: { label: string; reason: "load" | "verify" | "mismatch" } | null;
    }>;

    try {
      const [packRes, sigRes, insResults] = await Promise.all([
        lexPackPromise,
        lexMetaPromise,
        Promise.all(
          configuredInsPacks.map((ins, idx) =>
            downloadOneInscriptionsRelease(ins, `ins-${idx}`, tracker, fixtureBuild, forceReload),
          ),
        ),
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

    if (lexSigned || insDownloads.some((d) => d.downloaded && d.signed)) {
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

      for (const item of insDownloads) {
        if (item.missing) {
          missingIns.push(item.missing);
          continue;
        }
        const dl = item.downloaded;
        if (!dl || !dl.meta) continue;
        const label = inscriptionsPackLabel(dl.meta);
        if (!item.signed) {
          if (fixtureBuild) {
            verifiedInsMetas.push(dl.meta);
            verifiedInsBytes.push(dl.packBytes);
          } else {
            missingIns.push({ label, reason: "verify" });
          }
          continue;
        }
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
        if (item.downloaded?.meta) {
          verifiedInsMetas.push(item.downloaded.meta);
          verifiedInsBytes.push(item.downloaded.packBytes);
        }
      }
    }

    tracker.emit("opening");
    const t0 = performance.now();
    const nextEngine = buildEngine(lexDownloaded.packBytes, new Map(), verifiedInsBytes);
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
    runeLoreBytes = null;
    baseInscriptionsBytesList = verifiedInsBytes;
    optionalPackBytes.clear();
    optionalInscriptionsBytes.clear();
    deferredInscriptionsBytes.clear();
    deferredInscriptionsInflight.clear();

    const inscriptionsWarning = formatMissingInscriptionsWarning(missingIns, verifiedInsBytes.length);
    const effectiveMeta: PackMeta = {
      ...packMeta,
      inscriptions: verifiedInsMetas[0] ?? null,
      inscriptionsPacks: verifiedInsMetas,
    };
    loadedPackMeta = effectiveMeta;

    void cacheVerifiedRelease(packMeta.file, packMeta, lexDownloaded);
    for (const item of insDownloads) {
      const dl = item.downloaded;
      if (dl?.meta && verifiedInsMetas.some((m) => m.file === dl.meta!.file)) {
        void cacheVerifiedRelease(dl.meta.file, dl.meta, dl);
      }
    }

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
    postInitError("load_failed", "The dictionary could not be opened.", errorMessage(err));
  }
}

interface CompanionPack {
  language: string;
  meta: OptionalPackMeta;
  downloaded: DownloadedRelease;
}

/**
 * Downloads and verifies the packs that belong to an optional language, such as
 * the words from Gotland beside Old Norse. A companion that cannot be used is left out,
 * so it never keeps the language itself from opening.
 */
async function loadCompanionPacks(
  language: string,
  tracker: ProgressTracker,
  fixtureBuild: boolean,
  forceReload: boolean,
): Promise<CompanionPack[]> {
  const companions = Object.entries(loadedPackMeta?.optionalPacks ?? {}).filter(
    ([, meta]) => meta.companionOf === language && Boolean(meta.file),
  );
  for (const [key, meta] of companions) {
    if (typeof meta.size === "number" && meta.size > 0) {
      tracker.setTotal(`opt-${key}-pack`, meta.size);
    }
  }
  const loaded = await Promise.all(
    companions.map(async ([key, meta]): Promise<CompanionPack | null> => {
      try {
        const signed = hasSignatures(meta);
        if (!signed && !fixtureBuild) throw new Error("signature files are missing");
        const fetchPart = (file: string, part: string) =>
          fetchBytesWithProgress(`/packs/${file}`, `opt-${key}-${part}`, tracker, { forceReload });
        const [pack, sigs] = await Promise.all([
          fetchPart(meta.file, "pack"),
          signed
            ? Promise.all([
                fetchPart(meta.manifest!, "manifest"),
                fetchPart(meta.manifestSig!, "manifest-sig"),
                fetchPart(meta.packSig!, "pack-sig"),
              ])
            : Promise.resolve(null),
        ]);
        if (sigs) {
          const env = verifyRelease(
            sigs[0].bytes,
            decoder.decode(sigs[1].bytes),
            pack.bytes,
            decoder.decode(sigs[2].bytes),
          );
          if (!env.ok) throw new Error(`${env.error.code}: ${env.error.message}`);
          if (meta.version && env.result.data_version !== meta.version) {
            throw new Error(`version ${meta.version} !== verified ${env.result.data_version}`);
          }
        }
        return {
          language: key,
          meta,
          downloaded: {
            packBytes: pack.bytes,
            manifestBytes: sigs ? sigs[0].bytes : null,
            manifestSigBytes: sigs ? sigs[1].bytes : null,
            packSigBytes: sigs ? sigs[2].bytes : null,
            fromCache: pack.fromCache && (!sigs || sigs.every((s) => s.fromCache)),
          },
        };
      } catch (err) {
        console.warn(`Companion pack ${key} was left out: ${errorMessage(err)}`);
        return null;
      }
    }),
  );
  return loaded.filter((c): c is CompanionPack => c !== null);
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
      `The ${languageLabel(language)} dictionary is not available in this build.`,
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
      `The ${languageLabel(language)} dictionary could not be verified.`,
      `optionalPacks.${language} is missing signature files and WURDA_FIXTURE_BUILD is not enabled.`,
    );
    return;
  }

  const optInsMetas = Array.isArray(optMeta.inscriptionsPacks) ? optMeta.inscriptionsPacks : [];
  const expectedTotal =
    (typeof optMeta.size === "number" ? optMeta.size : 0) +
    optInsMetas.reduce((sum, p) => sum + (typeof p.size === "number" ? p.size : 0), 0);
  const tracker = new ProgressTracker(expectedTotal, (p) =>
    post({ type: "language-progress", language, progress: p }),
  );
  if (typeof optMeta.size === "number" && optMeta.size > 0) {
    tracker.setTotal(`opt-${language}-pack`, optMeta.size);
  }
  optInsMetas.forEach((p, idx) => {
    if (typeof p.size === "number" && p.size > 0) {
      tracker.setTotal(`opt-${language}-ins-${idx}-pack`, p.size);
    }
  });
  tracker.emit("downloading");

  const companionsPromise = loadCompanionPacks(language, tracker, fixtureBuild, forceReload);

  let downloaded: DownloadedRelease;
  let optInsDownloads: Array<{
    downloaded: DownloadedRelease | null;
    signed: boolean;
    missing: { label: string; reason: "load" | "verify" | "mismatch" } | null;
  }>;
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
    const optInsPromise = Promise.all(
      optInsMetas.map((ins, idx) =>
        downloadOneInscriptionsRelease(
          ins,
          `opt-${language}-ins-${idx}`,
          tracker,
          fixtureBuild,
          forceReload,
        ),
      ),
    );
    const [packRes, sigRes, insRes] = await Promise.all([packPromise, sigPromise, optInsPromise]);
    optInsDownloads = insRes;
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
      `The ${languageLabel(language)} dictionary could not be downloaded.`,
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
          `The ${languageLabel(language)} dictionary could not be verified.`,
          `verifyRelease failed (${env.error.code}): ${env.error.message}`,
        );
        return;
      }
      verification = env.result;
    } catch (err) {
      postLanguageError(
        language,
        "verification_failed",
        `The ${languageLabel(language)} dictionary could not be verified.`,
        `Signature check threw: ${errorMessage(err)}`,
      );
      return;
    }
    if (optMeta.version && verification.data_version !== optMeta.version) {
      postLanguageError(
        language,
        "mismatch",
        `The ${languageLabel(language)} dictionary files do not match. Please try again.`,
        `pack-meta version ${optMeta.version} !== verified ${verification.data_version}`,
      );
      return;
    }
    verifyMs = Math.round((performance.now() - tVerify0) * 10) / 10;
  }

  const verifiedOptInsBytes: Uint8Array[] = [];
  const missingOptIns: Array<{ label: string; reason: "load" | "verify" | "mismatch" }> = [];
  for (const item of optInsDownloads) {
    if (item.missing) {
      missingOptIns.push(item.missing);
      continue;
    }
    const dl = item.downloaded;
    if (!dl || !dl.meta) continue;
    const label = inscriptionsPackLabel(dl.meta);
    if (!item.signed) {
      if (fixtureBuild) {
        verifiedOptInsBytes.push(dl.packBytes);
      } else {
        missingOptIns.push({ label, reason: "verify" });
      }
      continue;
    }
    try {
      const insManifestSig = decoder.decode(dl.manifestSigBytes!);
      const insPackSig = decoder.decode(dl.packSigBytes!);
      const insEnv = verifyRelease(dl.manifestBytes!, insManifestSig, dl.packBytes, insPackSig);
      if (!insEnv.ok) {
        missingOptIns.push({ label, reason: "verify" });
      } else if (dl.meta.version && insEnv.result.data_version !== dl.meta.version) {
        missingOptIns.push({ label, reason: "mismatch" });
      } else {
        verifiedOptInsBytes.push(dl.packBytes);
        void cacheVerifiedRelease(dl.meta.file, dl.meta, dl);
      }
    } catch {
      missingOptIns.push({ label, reason: "verify" });
    }
  }

  const companions = await companionsPromise;
  tracker.emit("opening");
  const nextOptIns = new Map(optionalInscriptionsBytes);
  nextOptIns.set(language, verifiedOptInsBytes);
  const nextAllIns = [...baseInscriptionsBytesList];
  for (const list of nextOptIns.values()) {
    nextAllIns.push(...list);
  }
  for (const list of deferredInscriptionsBytes.values()) {
    nextAllIns.push(...list);
  }

  try {
    const t0 = performance.now();
    const openWith = (extra: CompanionPack[]) => {
      const nextOptional = new Map(optionalPackBytes);
      nextOptional.set(language, downloaded.packBytes);
      for (const c of extra) nextOptional.set(c.language, c.downloaded.packBytes);
      const core = buildEngine(pgmcPackBytes!, nextOptional, nextAllIns);
      const env = core.info();
      if (!env.ok) {
        core.free();
        throw new Error(`${env.error.code}: ${env.error.message}`);
      }
      return { core, info: env.result };
    };
    let opened: ReturnType<typeof openWith>;
    let usedCompanions = companions;
    try {
      opened = openWith(companions);
    } catch (err) {
      if (companions.length === 0) throw err;
      console.warn(`Companion packs were left out: ${errorMessage(err)}`);
      usedCompanions = [];
      opened = openWith([]);
    }
    const openMs = Math.round((performance.now() - t0) * 10) / 10;

    // Only swap after construction succeeds so Proto-Germanic keeps working on failure.
    engine.free();
    engine = opened.core;
    optionalPackBytes.set(language, downloaded.packBytes);
    optionalInscriptionsBytes.set(language, verifiedOptInsBytes);

    void cacheVerifiedRelease(optMeta.file, optMeta, downloaded);
    for (const c of usedCompanions) {
      optionalPackBytes.set(c.language, c.downloaded.packBytes);
      void cacheVerifiedRelease(c.meta.file, c.meta, c.downloaded);
    }
    const optInsWarning = formatMissingInscriptionsWarning(missingOptIns, nextAllIns.length);

    post({
      type: "language-ready",
      language,
      payload: {
        language,
        openMs,
        verifyMs,
        verification,
        inscriptionsWarning: optInsWarning,
        info: opened.info,
      },
    });

    const deferredMetas = Array.isArray(optMeta.deferredInscriptionsPacks)
      ? optMeta.deferredInscriptionsPacks
      : [];
    if (deferredMetas.length > 0 && (forceReload || !deferredInscriptionsBytes.has(language))) {
      void handleLoadDeferredInscriptions(language, deferredMetas, forceReload);
    }
  } catch (err) {
    postLanguageError(
      language,
      "load_failed",
      `The ${languageLabel(language)} dictionary could not be opened.`,
      errorMessage(err),
    );
  }
}

async function handleLoadDeferredInscriptions(
  language: string,
  metas: InscriptionsPackMeta[],
  forceReload = false,
): Promise<void> {
  if (!pgmcPackBytes || !engine || deferredInscriptionsInflight.has(language)) {
    return;
  }
  deferredInscriptionsInflight.add(language);
  post({ type: "deferred-inscriptions-status", language, status: "loading" });

  const fixtureBuild = __WURDA_FIXTURE_BUILD__;
  const tracker = new ProgressTracker(
    metas.reduce((sum, p) => sum + (typeof p.size === "number" ? p.size : 0), 0),
    () => {},
  );

  try {
    const downloads = await Promise.all(
      metas.map((ins, idx) =>
        downloadOneInscriptionsRelease(
          ins,
          `def-${language}-ins-${idx}`,
          tracker,
          fixtureBuild,
          forceReload,
        ),
      ),
    );

    const verifiedBytes: Uint8Array[] = [];
    const missing: Array<{ label: string; reason: "load" | "verify" | "mismatch" }> = [];
    for (const item of downloads) {
      if (item.missing) {
        missing.push(item.missing);
        continue;
      }
      const dl = item.downloaded;
      if (!dl || !dl.meta) continue;
      const label = inscriptionsPackLabel(dl.meta);
      if (!item.signed) {
        if (fixtureBuild) {
          verifiedBytes.push(dl.packBytes);
        } else {
          missing.push({ label, reason: "verify" });
        }
        continue;
      }
      try {
        const insManifestSig = decoder.decode(dl.manifestSigBytes!);
        const insPackSig = decoder.decode(dl.packSigBytes!);
        const insEnv = verifyRelease(dl.manifestBytes!, insManifestSig, dl.packBytes, insPackSig);
        if (!insEnv.ok) {
          missing.push({ label, reason: "verify" });
        } else if (dl.meta.version && insEnv.result.data_version !== dl.meta.version) {
          missing.push({ label, reason: "mismatch" });
        } else {
          verifiedBytes.push(dl.packBytes);
          void cacheVerifiedRelease(dl.meta.file, dl.meta, dl);
        }
      } catch {
        missing.push({ label, reason: "verify" });
      }
    }

    if (verifiedBytes.length === 0) {
      const warning = formatMissingInscriptionsWarning(missing, baseInscriptionsBytesList.length);
      post({
        type: "deferred-inscriptions-status",
        language,
        status: "error",
        inscriptionsWarning: warning,
      });
      return;
    }

    const nextDeferred = new Map(deferredInscriptionsBytes);
    nextDeferred.set(language, verifiedBytes);
    const nextAllIns = [...baseInscriptionsBytesList];
    for (const list of optionalInscriptionsBytes.values()) {
      nextAllIns.push(...list);
    }
    for (const list of nextDeferred.values()) {
      nextAllIns.push(...list);
    }

    const nextEngine = buildEngine(pgmcPackBytes, optionalPackBytes, nextAllIns);
    const infoEnv = nextEngine.info();
    if (!infoEnv.ok) {
      nextEngine.free();
      throw new Error(`${infoEnv.error.code}: ${infoEnv.error.message}`);
    }
    engine.free();
    engine = nextEngine;
    deferredInscriptionsBytes.set(language, verifiedBytes);

    const warning = formatMissingInscriptionsWarning(missing, nextAllIns.length);
    post({
      type: "deferred-inscriptions-status",
      language,
      status: "ready",
      info: infoEnv.result,
      inscriptionsWarning: warning,
    });
  } catch {
    post({
      type: "deferred-inscriptions-status",
      language,
      status: "error",
    });
  } finally {
    deferredInscriptionsInflight.delete(language);
  }
}

function sanitizeHitGloss<
  T extends {
    entry_id: string;
    language: string;
    pos: string;
    lemma: string;
    gloss_preview: string;
  },
>(w: Wurda, hit: T): T {
  if (!hit.gloss_preview || !isOriginNoteGloss(hit.gloss_preview)) return hit;
  try {
    const res = w.entry({ id_or_lemma: hit.entry_id, with_runes: false });
    if (res.ok && "found" in res.result) {
      return { ...hit, gloss_preview: primaryMeaningOrFallback(res.result.found) };
    }
  } catch {
    // Fall back to language and part of speech below.
  }
  return { ...hit, gloss_preview: languagePosFallback(hit.language, hit.pos, hit.lemma) };
}

function sanitizeHitsEnvelope(
  w: Wurda,
  envelope: ReturnType<Wurda["search"]> | ReturnType<Wurda["alliterate"]> | ReturnType<Wurda["rhyme"]>,
) {
  if (!envelope.ok || !Array.isArray(envelope.result.hits)) return envelope;
  let changed = false;
  const hits = envelope.result.hits.map((hit) => {
    const clean = sanitizeHitGloss(w, hit);
    if (clean !== hit) changed = true;
    return clean;
  });
  return changed ? { ...envelope, result: { ...envelope.result, hits } } : envelope;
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
      return sanitizeHitsEnvelope(w, w.search(arg as Parameters<Wurda["search"]>[0]));
    case "entry":
      return w.entry(arg as Parameters<Wurda["entry"]>[0]);
    case "etymology":
      return w.etymology(arg as Parameters<Wurda["etymology"]>[0]);
    case "paradigm":
      return w.paradigm(arg as Parameters<Wurda["paradigm"]>[0]);
    case "analyse":
      return w.analyse(arg as Parameters<Wurda["analyse"]>[0]);
    case "attestations":
      return w.attestations(arg as Parameters<Wurda["attestations"]>[0]);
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
    case "bindrunes":
      return w.bindrunes(arg as Parameters<Wurda["bindrunes"]>[0]);
    case "read":
      return w.read(arg as Parameters<Wurda["read"]>[0]);
    case "transliterate":
      return w.transliterate(arg as Parameters<Wurda["transliterate"]>[0]);
    case "alliterate":
      return sanitizeHitsEnvelope(w, w.alliterate(arg as Parameters<Wurda["alliterate"]>[0]));
    case "rhyme":
      return sanitizeHitsEnvelope(w, w.rhyme(arg as Parameters<Wurda["rhyme"]>[0]));
    case "compare":
      return w.compare(arg as Parameters<Wurda["compare"]>[0]);
    case "metre":
      return w.metre(arg as Parameters<Wurda["metre"]>[0]);
    case "metres":
      return w.metres();
    case "rune":
      return w.rune(arg as Parameters<Wurda["rune"]>[0]);
    case "poem":
      return w.poem(arg as Parameters<Wurda["poem"]>[0]);
    case "kennings":
      return w.kennings(arg as Parameters<Wurda["kennings"]>[0]);
  }
}

async function handleLoadRuneLore(forceReload = false): Promise<void> {
  if (!engine || !pgmcPackBytes || !loadedPackMeta) {
    post({
      type: "rune-lore-error",
      code: "load_failed",
      message: "The main dictionary is not ready yet.",
      devMessage: "load-rune-lore called before init completed.",
    });
    return;
  }

  const rlMeta = loadedPackMeta.runeLore;
  if (!rlMeta?.file) {
    post({
      type: "rune-lore-error",
      code: "load_failed",
      message: "Rune poems and kennings are not available in this build.",
      devMessage: "pack-meta.json has no runeLore entry.",
    });
    return;
  }

  if (!forceReload && runeLoreBytes) {
    const infoEnv = engine.info();
    if (infoEnv.ok) {
      post({
        type: "rune-lore-ready",
        payload: { openMs: 0, verifyMs: null, info: infoEnv.result },
      });
      return;
    }
  }

  const fixtureBuild = __WURDA_FIXTURE_BUILD__;
  const signed = Boolean(rlMeta.packSig && rlMeta.manifest && rlMeta.manifestSig);
  if (!signed && !fixtureBuild) {
    post({
      type: "rune-lore-error",
      code: "verification_failed",
      message: "The rune-lore data could not be verified.",
      devMessage: "pack-meta.json runeLore entry is missing packSig, manifest, or manifestSig.",
    });
    return;
  }
  if (!fixtureBuild && (!rlMeta.sha256 || !/^[0-9a-f]{64}$/.test(rlMeta.sha256))) {
    post({
      type: "rune-lore-error",
      code: "verification_failed",
      message: "The rune-lore data could not be verified.",
      devMessage: "pack-meta.json runeLore entry is missing a valid sha256 pin.",
    });
    return;
  }

  const tracker = new ProgressTracker(typeof rlMeta.size === "number" ? rlMeta.size : 0, (p) =>
    post({ type: "rune-lore-progress", progress: p }),
  );
  if (typeof rlMeta.size === "number" && rlMeta.size > 0) {
    tracker.setTotal("rl-pack", rlMeta.size);
  }
  tracker.emit("downloading");

  let packRes: FetchResult;
  let packSigRes: FetchResult | null = null;
  let manifestRes: FetchResult | null = null;
  let manifestSigRes: FetchResult | null = null;
  try {
    const fetchOpts = { forceReload };
    packRes = await fetchBytesWithProgress(`/packs/${rlMeta.file}`, "rl-pack", tracker, fetchOpts);
    if (signed) {
      [packSigRes, manifestRes, manifestSigRes] = await Promise.all([
        fetchBytesWithProgress(`/packs/${rlMeta.packSig!}`, "rl-pack-sig", tracker, fetchOpts),
        fetchBytesWithProgress(`/packs/${rlMeta.manifest!}`, "rl-manifest", tracker, fetchOpts),
        fetchBytesWithProgress(
          `/packs/${rlMeta.manifestSig!}`,
          "rl-manifest-sig",
          tracker,
          fetchOpts,
        ),
      ]);
    }
  } catch (err) {
    post({
      type: "rune-lore-error",
      code: "load_failed",
      message: "The rune-lore data could not be downloaded.",
      devMessage: errorMessage(err),
    });
    return;
  }

  let verifyMs: number | null = null;
  if (signed && packSigRes && manifestRes && manifestSigRes) {
    tracker.emit("verifying");
    const tVerify0 = performance.now();
    try {
      const manifestSigText = decoder.decode(manifestSigRes.bytes);
      const manifestEnv = verifyPack(manifestRes.bytes, manifestSigText);
      if (!manifestEnv.ok) {
        post({
          type: "rune-lore-error",
          code: "verification_failed",
          message: "The rune-lore data could not be verified.",
          devMessage: `verifyPack(manifest) failed (${manifestEnv.error.code}): ${manifestEnv.error.message}`,
        });
        return;
      }

      const sigText = decoder.decode(packSigRes.bytes);
      const env = verifyPack(packRes.bytes, sigText);
      if (!env.ok) {
        post({
          type: "rune-lore-error",
          code: "verification_failed",
          message: "The rune-lore data could not be verified.",
          devMessage: `verifyPack(pack) failed (${env.error.code}): ${env.error.message}`,
        });
        return;
      }

      const manifest = JSON.parse(decoder.decode(manifestRes.bytes)) as Record<string, unknown>;
      if (
        !manifest ||
        manifest.format_version !== 1 ||
        manifest.pack_type !== "rune-lore" ||
        manifest.file !== rlMeta.file ||
        (rlMeta.version && manifest.data_version !== rlMeta.version) ||
        manifest.size_bytes !== packRes.bytes.byteLength ||
        typeof manifest.sha256 !== "string" ||
        manifest.sha256 !== env.result.sha256 ||
        (rlMeta.sha256 && env.result.sha256 !== rlMeta.sha256)
      ) {
        post({
          type: "rune-lore-error",
          code: "verification_failed",
          message: "The rune-lore data could not be verified.",
          devMessage: "Rune-lore manifest metadata, size, version, or sha256 did not match.",
        });
        return;
      }
    } catch (err) {
      post({
        type: "rune-lore-error",
        code: "verification_failed",
        message: "The rune-lore data could not be verified.",
        devMessage: `verifyRuneLore threw: ${errorMessage(err)}`,
      });
      return;
    }
    verifyMs = Math.round((performance.now() - tVerify0) * 10) / 10;
  }

  tracker.emit("opening");
  const allIns = [...baseInscriptionsBytesList];
  for (const list of optionalInscriptionsBytes.values()) {
    allIns.push(...list);
  }
  for (const list of deferredInscriptionsBytes.values()) {
    allIns.push(...list);
  }

  try {
    const t0 = performance.now();
    const nextEngine = buildEngine(pgmcPackBytes, optionalPackBytes, allIns, packRes.bytes);
    const infoEnv = nextEngine.info();
    if (!infoEnv.ok) {
      nextEngine.free();
      throw new Error(`${infoEnv.error.code}: ${infoEnv.error.message}`);
    }
    if (
      signed &&
      rlMeta.version &&
      infoEnv.result.rune_lore_pack?.data_version !== rlMeta.version
    ) {
      nextEngine.free();
      post({
        type: "rune-lore-error",
        code: "verification_failed",
        message: "The rune-lore data could not be verified.",
        devMessage: `Rune-lore pack data_version "${infoEnv.result.rune_lore_pack?.data_version ?? ""}" does not match expected "${rlMeta.version}".`,
      });
      return;
    }
    const openMs = Math.round((performance.now() - t0) * 10) / 10;
    engine.free();
    engine = nextEngine;
    runeLoreBytes = packRes.bytes;

    if (!packRes.fromCache) {
      void writeToPackCache(`/packs/${rlMeta.file}`, packRes.bytes, "application/octet-stream");
    }
    if (signed && packSigRes && !packSigRes.fromCache && rlMeta.packSig) {
      void writeToPackCache(`/packs/${rlMeta.packSig}`, packSigRes.bytes, "text/plain");
    }
    if (signed && manifestRes && !manifestRes.fromCache && rlMeta.manifest) {
      void writeToPackCache(
        `/packs/${rlMeta.manifest}`,
        manifestRes.bytes,
        "application/json",
      );
    }
    if (signed && manifestSigRes && !manifestSigRes.fromCache && rlMeta.manifestSig) {
      void writeToPackCache(
        `/packs/${rlMeta.manifestSig}`,
        manifestSigRes.bytes,
        "text/plain",
      );
    }

    post({
      type: "rune-lore-ready",
      payload: { openMs, verifyMs, info: infoEnv.result },
    });
  } catch (err) {
    post({
      type: "rune-lore-error",
      code: "load_failed",
      message: "The rune-lore data could not be opened.",
      devMessage: errorMessage(err),
    });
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
  if (msg.type === "load-rune-lore") {
    void handleLoadRuneLore(Boolean(msg.forceReload));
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
