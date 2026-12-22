import init, { Wurda } from "../wasm/pkg/web/wurda_wasm.js";
import type {
  PackMeta,
  WorkerMethod,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from "./protocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let engine: Wurda | null = null;

function post(msg: WorkerResponseMessage): void {
  ctx.postMessage(msg);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function fetchOptionalInscriptions(packMeta: PackMeta): Promise<{
  bytes: Uint8Array | null;
  effectiveMeta: PackMeta;
}> {
  const insFile = packMeta.inscriptions?.file;
  if (!insFile) {
    return { bytes: null, effectiveMeta: { ...packMeta, inscriptions: null } };
  }
  try {
    const res = await fetch(`/packs/${insFile}`);
    if (!res.ok) {
      return { bytes: null, effectiveMeta: { ...packMeta, inscriptions: null } };
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { bytes, effectiveMeta: packMeta };
  } catch {
    return { bytes: null, effectiveMeta: { ...packMeta, inscriptions: null } };
  }
}

async function handleInit(): Promise<void> {
  try {
    const metaRes = await fetch("/packs/pack-meta.json");
    if (!metaRes.ok) {
      throw new Error(`Failed to fetch pack metadata (HTTP ${metaRes.status}). Run npm run setup.`);
    }
    const packMeta = (await metaRes.json()) as PackMeta;
    const [packRes, insResult] = await Promise.all([
      fetch(`/packs/${packMeta.file}`),
      fetchOptionalInscriptions(packMeta),
    ]);
    if (!packRes.ok) {
      throw new Error(`Failed to fetch pack ${packMeta.file} (HTTP ${packRes.status}).`);
    }
    const packBytes = new Uint8Array(await packRes.arrayBuffer());
    await init();

    const t0 = performance.now();
    engine?.free();
    // Note: Core::open(..., verify_packs = true) checks internal pack format/integrity only.
    // Release Ed25519 signature verification runs once at fetch time in scripts/fetch-pack.mjs;
    // this local app trusts the same-origin files in /packs/.
    engine = insResult.bytes
      ? Wurda.withInscriptions([packBytes], insResult.bytes)
      : new Wurda([packBytes]);
    const openMs = Math.round((performance.now() - t0) * 10) / 10;

    const infoEnv = engine.info();
    const scriptsEnv = engine.scripts();
    const pairingsEnv = engine.pairings();
    const profilesEnv = engine.profiles();
    if (!infoEnv.ok) throw new Error(`${infoEnv.error.code}: ${infoEnv.error.message}`);
    if (!scriptsEnv.ok) throw new Error(`${scriptsEnv.error.code}: ${scriptsEnv.error.message}`);
    if (!pairingsEnv.ok) throw new Error(`${pairingsEnv.error.code}: ${pairingsEnv.error.message}`);
    if (!profilesEnv.ok) throw new Error(`${profilesEnv.error.code}: ${profilesEnv.error.message}`);

    post({
      type: "ready",
      payload: {
        packMeta: insResult.effectiveMeta,
        openMs,
        info: infoEnv.result,
        scripts: scriptsEnv.result,
        pairings: pairingsEnv.result,
        profiles: profilesEnv.result,
      },
    });
  } catch (err) {
    post({ type: "init-error", message: errorMessage(err) });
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
    void handleInit();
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
