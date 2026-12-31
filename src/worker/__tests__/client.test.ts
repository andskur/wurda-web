import { describe, expect, it } from "vitest";

import { WurdaClient, type WorkerLike } from "../client";
import type { WorkerReadyPayload, WorkerRequestMessage, WorkerResponseMessage } from "../protocol";

class FakeWorker implements WorkerLike {
  sent: WorkerRequestMessage[] = [];
  terminated = false;
  private listeners = new Set<(event: MessageEvent<WorkerResponseMessage>) => void>();

  postMessage(message: WorkerRequestMessage): void {
    this.sent.push(message);
  }

  addEventListener(_type: "message", listener: (event: MessageEvent<WorkerResponseMessage>) => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(
    _type: "message",
    listener: (event: MessageEvent<WorkerResponseMessage>) => void,
  ): void {
    this.listeners.delete(listener);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(data: WorkerResponseMessage): void {
    const event = { data } as MessageEvent<WorkerResponseMessage>;
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

const sampleReady: WorkerReadyPayload = {
  packMeta: { file: "fixture.wpk" },
  openMs: 12.3,
  verifyMs: null,
  fixtureBuild: true,
  lexiconVerification: null,
  inscriptionsVerification: null,
  inscriptionsWarning: null,
  info: {
    sdk_version: "0.1.0",
    alphabet_version: "0.1.0",
    morphology_version: "0.1.0",
    prosody_version: "0.1.0",
    lexicon_version: "0.1.0",
    alphabet_rule_pack_version: "1",
    morphology_table_pack_version: "1",
    prosody_rule_pack_version: "1",
    packs: [],
    warnings: [],
    licences: ["CC BY-SA 4.0"],
    attribution: ["Test attribution"],
  },
  scripts: [],
  pairings: [],
  profiles: {
    rule_pack_version: "1",
    phonology: [],
    orthography: [],
    transliteration: [],
    pairings: [],
  },
};

describe("WurdaClient", () => {
  it("initializes and correlates out-of-order responses", async () => {
    const worker = new FakeWorker();
    const client = new WurdaClient(worker);

    const readyPromise = client.init();
    expect(worker.sent).toEqual([{ type: "init", forceReload: undefined }]);
    worker.emit({ type: "ready", payload: sampleReady });
    await expect(readyPromise).resolves.toEqual(sampleReady);

    const p1 = client.search({ query: "wolf" });
    const p2 = client.info();
    const p3 = client.attestations("gem-pro/harjaz-1");
    const p4 = client.inscription("DR 207");
    const req1 = worker.sent[1];
    const req2 = worker.sent[2];
    const req3 = worker.sent[3];
    const req4 = worker.sent[4];
    if (req1.type !== "call" || req2.type !== "call" || req3.type !== "call" || req4.type !== "call") {
      throw new Error("expected call messages");
    }

    worker.emit({
      type: "result",
      id: req4.id,
      envelope: {
        format: 1,
        wurda: "0.2.0",
        command: "inscription",
        ok: false,
        result: null,
        error: {
          code: "not_available",
          message: "no inscriptions pack",
          details: {
            pack_code: null,
            field: null,
            limit: null,
            id: null,
            character: null,
            sound: null,
            profile: null,
            span: null,
            candidates: null,
            detail: null,
          },
        },
      },
    });
    worker.emit({
      type: "result",
      id: req3.id,
      envelope: {
        format: 1,
        wurda: "0.2.0",
        command: "attests",
        ok: false,
        result: null,
        error: {
          code: "not_available",
          message: "no inscriptions pack",
          details: {
            pack_code: null,
            field: null,
            limit: null,
            id: null,
            character: null,
            sound: null,
            profile: null,
            span: null,
            candidates: null,
            detail: null,
          },
        },
      },
    });
    worker.emit({
      type: "result",
      id: req2.id,
      envelope: { format: 1, wurda: "0.1.0", command: "info", ok: true, result: sampleReady.info, error: null },
    });
    worker.emit({
      type: "result",
      id: req1.id,
      envelope: {
        format: 1,
        wurda: "0.1.0",
        command: "search",
        ok: true,
        result: { hits: [], truncated: false },
        error: null,
      },
    });

    const [searchEnv, infoEnv, attEnv, insEnv] = await Promise.all([p1, p2, p3, p4]);
    expect(searchEnv.ok).toBe(true);
    expect(infoEnv.ok).toBe(true);
    expect(attEnv.ok).toBe(false);
    expect(insEnv.ok).toBe(false);
    client.dispose();
    expect(worker.terminated).toBe(true);
  });

  it("reports download progress and typed init errors", async () => {
    const w1 = new FakeWorker();
    const c1 = new WurdaClient(w1);
    const seen: string[] = [];
    const initP = c1.init({
      forceReload: true,
      onProgress: (p) => seen.push(`${p.phase}:${p.loadedBytes}/${p.totalBytes}`),
    });
    expect(w1.sent).toEqual([{ type: "init", forceReload: true }]);
    w1.emit({
      type: "progress",
      progress: { phase: "downloading", loadedBytes: 512, totalBytes: 1024 },
    });
    w1.emit({
      type: "progress",
      progress: { phase: "verifying", loadedBytes: 1024, totalBytes: 1024 },
    });
    w1.emit({
      type: "init-error",
      code: "verification_failed",
      message: "The dictionary data could not be verified.",
      devMessage: "bad sig",
    });
    await expect(initP).rejects.toThrow("The dictionary data could not be verified.");
    expect(seen).toEqual(["downloading:512/1024", "verifying:1024/1024"]);
  });

  it("rejects calls before init, on init error, and on dispose", async () => {
    const w1 = new FakeWorker();
    const c1 = new WurdaClient(w1);
    await expect(c1.info()).rejects.toThrow(/not ready/i);

    const initP = c1.init();
    w1.emit({ type: "init-error", code: "load_failed", message: "boom" });
    await expect(initP).rejects.toThrow("boom");

    const w2 = new FakeWorker();
    const c2 = new WurdaClient(w2);
    const readyP = c2.init();
    w2.emit({ type: "ready", payload: sampleReady });
    await readyP;

    const pending = c2.search({ query: "test" });
    c2.dispose();
    await expect(pending).rejects.toThrow(/disposed/i);
  });

  it("correlates metres and metre calls", async () => {
    const worker = new FakeWorker();
    const client = new WurdaClient(worker);
    const readyP = client.init();
    worker.emit({ type: "ready", payload: sampleReady });
    await readyP;

    const pMetres = client.metres();
    const pMetre = client.metre({ text: "ek hlewagastiz", language: "gem-pro" });
    const req1 = worker.sent[1];
    const req2 = worker.sent[2];
    if (req1.type !== "call" || req2.type !== "call") {
      throw new Error("expected call messages");
    }
    expect(req1.method).toBe("metres");
    expect(req2.method).toBe("metre");

    worker.emit({
      type: "result",
      id: req2.id,
      envelope: {
        format: 1,
        wurda: "0.4.2",
        command: "metre",
        ok: true,
        result: {
          source: { kind: "composition", label: "composition", inscription: null },
          language: "gem-pro",
          rule_pack_version: "2026.12.4",
          not_found_words: [],
          suggestions: [],
          metres: [],
        },
        error: null,
      },
    });
    worker.emit({
      type: "result",
      id: req1.id,
      envelope: {
        format: 1,
        wurda: "0.4.2",
        command: "metres",
        ok: true,
        result: { rule_pack_version: "2026.12.4", metres: [] },
        error: null,
      },
    });

    const [metresEnv, metreEnv] = await Promise.all([pMetres, pMetre]);
    expect(metresEnv.ok).toBe(true);
    expect(metreEnv.ok).toBe(true);

    const pBind = client.bindrunes({ script: "elder-futhark" });
    const reqBind = worker.sent[3];
    if (reqBind.type !== "call") throw new Error("expected call message");
    expect(reqBind.method).toBe("bindrunes");
    worker.emit({
      type: "result",
      id: reqBind.id,
      envelope: {
        format: 1,
        wurda: "0.16.0",
        command: "bindrunes",
        ok: true,
        result: {
          script: "elder-futhark",
          combinations: [],
          source: {
            database: "Samnordisk runtextdatabas (Rundata)",
            institution: "Uppsala University",
            licence: "ODbL 1.0",
            note: "Own counts.",
          },
        },
        error: null,
      },
    });
    const bindEnv = await pBind;
    expect(bindEnv.ok).toBe(true);
    client.dispose();
  });

  it("loads an optional language lazily, deduplicates concurrent calls, and handles errors", async () => {
    const worker = new FakeWorker();
    const client = new WurdaClient(worker);
    const readyP = client.init();
    worker.emit({ type: "ready", payload: sampleReady });
    await readyP;

    const seen: string[] = [];
    const p1 = client.loadLanguage("non", {
      onProgress: (p) => seen.push(`${p.phase}:${p.loadedBytes}/${p.totalBytes}`),
    });
    const p2 = client.loadLanguage("non");
    expect(worker.sent.filter((m) => m.type === "load-language")).toHaveLength(1);

    worker.emit({
      type: "language-progress",
      language: "non",
      progress: { phase: "downloading", loadedBytes: 100, totalBytes: 200 },
    });
    worker.emit({
      type: "language-ready",
      language: "non",
      payload: {
        language: "non",
        openMs: 5.5,
        verifyMs: null,
        verification: null,
        info: sampleReady.info,
      },
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.language).toBe("non");
    expect(r2.language).toBe("non");
    expect(seen).toEqual(["downloading:100/200"]);

    const failP = client.loadLanguage("non", { forceReload: true });
    worker.emit({
      type: "language-error",
      language: "non",
      code: "load_failed",
      message: "The Old Norse dictionary could not be downloaded.",
    });
    await expect(failP).rejects.toThrow("The Old Norse dictionary could not be downloaded.");
    client.dispose();
  });
});
