import type { InfoResult } from "../wasm/pkg/web/types";
import type {
  LanguageReadyPayload,
  RuneLoreReadyPayload,
  WorkerInitErrorCode,
  WorkerMethod,
  WorkerMethodMap,
  WorkerProgress,
  WorkerReadyPayload,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from "./protocol";

export interface WorkerLike {
  postMessage(message: WorkerRequestMessage): void;
  addEventListener(type: "message", listener: (event: MessageEvent<WorkerResponseMessage>) => void): void;
  removeEventListener(
    type: "message",
    listener: (event: MessageEvent<WorkerResponseMessage>) => void,
  ): void;
  terminate(): void;
}

export class WurdaInitError extends Error {
  readonly code: WorkerInitErrorCode;
  readonly devMessage?: string;

  constructor(code: WorkerInitErrorCode, message: string, devMessage?: string) {
    super(message);
    this.name = "WurdaInitError";
    this.code = code;
    this.devMessage = devMessage;
  }
}

export interface WurdaInitOptions {
  forceReload?: boolean;
  onProgress?: (progress: WorkerProgress) => void;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

interface PendingLanguageLoad {
  resolve: (payload: LanguageReadyPayload) => void;
  reject: (err: Error) => void;
  onProgress: ((progress: WorkerProgress) => void) | null;
  promise: Promise<LanguageReadyPayload>;
}

export class WurdaClient {
  private readonly worker: WorkerLike;
  private readonly pending = new Map<number, PendingCall>();
  private readonly pendingLanguages = new Map<string, PendingLanguageLoad>();
  private nextId = 1;
  private ready = false;
  private disposed = false;
  private initResolve: ((payload: WorkerReadyPayload) => void) | null = null;
  private initReject: ((err: Error) => void) | null = null;
  private initProgress: ((progress: WorkerProgress) => void) | null = null;
  private initPromise: Promise<WorkerReadyPayload> | null = null;
  private runeLoreResolve: ((payload: RuneLoreReadyPayload) => void) | null = null;
  private runeLoreReject: ((err: Error) => void) | null = null;
  private runeLoreProgress: ((progress: WorkerProgress) => void) | null = null;
  private runeLorePromise: Promise<RuneLoreReadyPayload> | null = null;
  private deferredInscriptionsListener:
    | ((event: {
        language: string;
        status: "loading" | "ready" | "error";
        info?: InfoResult;
        inscriptionsWarning?: string | null;
      }) => void)
    | null = null;

  private readonly onMessage = (event: MessageEvent<WorkerResponseMessage>): void => {
    const msg = event.data;
    if (msg.type === "progress") {
      this.initProgress?.(msg.progress);
      return;
    }
    if (msg.type === "ready") {
      this.ready = true;
      const resolve = this.initResolve;
      this.initResolve = null;
      this.initReject = null;
      this.initProgress = null;
      resolve?.(msg.payload);
      return;
    }
    if (msg.type === "init-error") {
      const reject = this.initReject;
      this.initResolve = null;
      this.initReject = null;
      this.initProgress = null;
      reject?.(new WurdaInitError(msg.code, msg.message, msg.devMessage));
      return;
    }
    if (msg.type === "language-progress") {
      this.pendingLanguages.get(msg.language)?.onProgress?.(msg.progress);
      return;
    }
    if (msg.type === "language-ready") {
      const pending = this.pendingLanguages.get(msg.language);
      if (!pending) return;
      this.pendingLanguages.delete(msg.language);
      pending.resolve(msg.payload);
      return;
    }
    if (msg.type === "language-error") {
      const pending = this.pendingLanguages.get(msg.language);
      if (!pending) return;
      this.pendingLanguages.delete(msg.language);
      pending.reject(new WurdaInitError(msg.code, msg.message, msg.devMessage));
      return;
    }
    if (msg.type === "rune-lore-progress") {
      this.runeLoreProgress?.(msg.progress);
      return;
    }
    if (msg.type === "rune-lore-ready") {
      const resolve = this.runeLoreResolve;
      this.runeLoreResolve = null;
      this.runeLoreReject = null;
      this.runeLoreProgress = null;
      this.runeLorePromise = null;
      resolve?.(msg.payload);
      return;
    }
    if (msg.type === "rune-lore-error") {
      const reject = this.runeLoreReject;
      this.runeLoreResolve = null;
      this.runeLoreReject = null;
      this.runeLoreProgress = null;
      this.runeLorePromise = null;
      reject?.(new WurdaInitError(msg.code, msg.message, msg.devMessage));
      return;
    }
    if (msg.type === "deferred-inscriptions-status") {
      this.deferredInscriptionsListener?.({
        language: msg.language,
        status: msg.status,
        info: msg.info,
        inscriptionsWarning: msg.inscriptionsWarning,
      });
      return;
    }
    const pending = this.pending.get(msg.id);
    if (!pending) return;
    this.pending.delete(msg.id);
    if (msg.type === "result") {
      pending.resolve(msg.envelope);
    } else {
      pending.reject(new Error(msg.message));
    }
  };

  constructor(worker?: WorkerLike) {
    this.worker =
      worker ??
      new Worker(new URL("./wurda.worker.ts", import.meta.url), {
        type: "module",
      });
    this.worker.addEventListener("message", this.onMessage);
  }

  init(options?: WurdaInitOptions): Promise<WorkerReadyPayload> {
    if (this.disposed) {
      return Promise.reject(new Error("WurdaClient has been disposed."));
    }
    if (!this.initPromise) {
      this.initProgress = options?.onProgress ?? null;
      this.initPromise = new Promise<WorkerReadyPayload>((resolve, reject) => {
        this.initResolve = resolve;
        this.initReject = reject;
        this.worker.postMessage({
          type: "init",
          forceReload: options?.forceReload,
        });
      });
    }
    return this.initPromise;
  }

  loadLanguage(language: string, options?: WurdaInitOptions): Promise<LanguageReadyPayload> {
    if (this.disposed) {
      return Promise.reject(new Error("WurdaClient has been disposed."));
    }
    if (!this.ready) {
      return Promise.reject(new Error("WurdaClient is not ready yet."));
    }
    const existing = this.pendingLanguages.get(language);
    if (existing) {
      if (options?.onProgress) {
        existing.onProgress = options.onProgress;
      }
      return existing.promise;
    }
    let resolve!: (payload: LanguageReadyPayload) => void;
    let reject!: (err: Error) => void;
    const promise = new Promise<LanguageReadyPayload>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    this.pendingLanguages.set(language, {
      resolve,
      reject,
      onProgress: options?.onProgress ?? null,
      promise,
    });
    this.worker.postMessage({
      type: "load-language",
      language,
      forceReload: options?.forceReload,
    });
    return promise;
  }

  loadRuneLore(options?: WurdaInitOptions): Promise<RuneLoreReadyPayload> {
    if (this.disposed) {
      return Promise.reject(new Error("WurdaClient has been disposed."));
    }
    if (!this.ready) {
      return Promise.reject(new Error("WurdaClient is not ready yet."));
    }
    if (this.runeLorePromise && !options?.forceReload) {
      if (options?.onProgress) this.runeLoreProgress = options.onProgress;
      return this.runeLorePromise;
    }
    this.runeLoreProgress = options?.onProgress ?? null;
    this.runeLorePromise = new Promise<RuneLoreReadyPayload>((resolve, reject) => {
      this.runeLoreResolve = resolve;
      this.runeLoreReject = reject;
      this.worker.postMessage({
        type: "load-rune-lore",
        forceReload: options?.forceReload,
      });
    });
    return this.runeLorePromise;
  }

  private call<M extends WorkerMethod>(
    method: M,
    arg?: WorkerMethodMap[M]["arg"],
  ): Promise<WorkerMethodMap[M]["env"]> {
    if (this.disposed) {
      return Promise.reject(new Error("WurdaClient has been disposed."));
    }
    if (!this.ready) {
      return Promise.reject(new Error("WurdaClient is not ready yet."));
    }
    const id = this.nextId++;
    return new Promise<WorkerMethodMap[M]["env"]>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as WorkerMethodMap[M]["env"]),
        reject,
      });
      this.worker.postMessage({ type: "call", id, method, arg });
    });
  }

  info = () => this.call("info");
  scripts = () => this.call("scripts");
  pairings = () => this.call("pairings");
  profiles = () => this.call("profiles");
  search = (req: WorkerMethodMap["search"]["arg"]) => this.call("search", req);
  entry = (req: WorkerMethodMap["entry"]["arg"]) => this.call("entry", req);
  etymology = (req: WorkerMethodMap["etymology"]["arg"]) => this.call("etymology", req);
  paradigm = (req: WorkerMethodMap["paradigm"]["arg"]) => this.call("paradigm", req);
  analyse = (req: WorkerMethodMap["analyse"]["arg"]) => this.call("analyse", req);
  attestations = (req: WorkerMethodMap["attestations"]["arg"]) => this.call("attestations", req);
  inscription = (idOrSignum: string) => this.call("inscription", idOrSignum);
  inscriptions = () => this.call("inscriptions");
  buildName = (first: string, second: string, female?: boolean) =>
    this.call("buildName", { first, second, female });
  nameElements = () => this.call("nameElements");
  write = (req: WorkerMethodMap["write"]["arg"]) => this.call("write", req);
  bindrunes = (req: WorkerMethodMap["bindrunes"]["arg"]) => this.call("bindrunes", req);
  read = (req: WorkerMethodMap["read"]["arg"]) => this.call("read", req);
  transliterate = (req: WorkerMethodMap["transliterate"]["arg"]) => this.call("transliterate", req);
  alliterate = (req: WorkerMethodMap["alliterate"]["arg"]) => this.call("alliterate", req);
  rhyme = (req: WorkerMethodMap["rhyme"]["arg"]) => this.call("rhyme", req);
  compare = (req: WorkerMethodMap["compare"]["arg"]) => this.call("compare", req);
  metre = (req: WorkerMethodMap["metre"]["arg"]) => this.call("metre", req);
  metres = () => this.call("metres");
  rune = (req: WorkerMethodMap["rune"]["arg"]) => this.call("rune", req);
  poem = (req: WorkerMethodMap["poem"]["arg"]) => this.call("poem", req);
  kennings = (req: WorkerMethodMap["kennings"]["arg"]) => this.call("kennings", req);

  setDeferredInscriptionsListener(
    listener:
      | ((event: {
          language: string;
          status: "loading" | "ready" | "error";
          info?: InfoResult;
          inscriptionsWarning?: string | null;
        }) => void)
      | null,
  ): void {
    this.deferredInscriptionsListener = listener;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    const err = new Error("WurdaClient disposed.");
    if (this.initReject) {
      this.initReject(err);
      this.initResolve = null;
      this.initReject = null;
    }
    this.initProgress = null;
    if (this.runeLoreReject) {
      this.runeLoreReject(err);
      this.runeLoreResolve = null;
      this.runeLoreReject = null;
    }
    this.runeLoreProgress = null;
    this.runeLorePromise = null;
    for (const pendingLang of this.pendingLanguages.values()) {
      pendingLang.reject(err);
    }
    this.pendingLanguages.clear();
    for (const call of this.pending.values()) {
      call.reject(err);
    }
    this.pending.clear();
    this.worker.removeEventListener("message", this.onMessage);
    this.worker.terminate();
  }
}
