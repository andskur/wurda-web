import type {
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

export class WurdaClient {
  private readonly worker: WorkerLike;
  private readonly pending = new Map<number, PendingCall>();
  private nextId = 1;
  private ready = false;
  private disposed = false;
  private initResolve: ((payload: WorkerReadyPayload) => void) | null = null;
  private initReject: ((err: Error) => void) | null = null;
  private initProgress: ((progress: WorkerProgress) => void) | null = null;
  private initPromise: Promise<WorkerReadyPayload> | null = null;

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
  attestations = (idOrLemma: string) => this.call("attestations", idOrLemma);
  inscription = (idOrSignum: string) => this.call("inscription", idOrSignum);
  inscriptions = () => this.call("inscriptions");
  buildName = (first: string, second: string, female?: boolean) =>
    this.call("buildName", { first, second, female });
  nameElements = () => this.call("nameElements");
  write = (req: WorkerMethodMap["write"]["arg"]) => this.call("write", req);
  read = (req: WorkerMethodMap["read"]["arg"]) => this.call("read", req);
  transliterate = (req: WorkerMethodMap["transliterate"]["arg"]) => this.call("transliterate", req);
  alliterate = (req: WorkerMethodMap["alliterate"]["arg"]) => this.call("alliterate", req);
  rhyme = (req: WorkerMethodMap["rhyme"]["arg"]) => this.call("rhyme", req);
  compare = (req: WorkerMethodMap["compare"]["arg"]) => this.call("compare", req);
  metre = (req: WorkerMethodMap["metre"]["arg"]) => this.call("metre", req);
  metres = () => this.call("metres");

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
    for (const call of this.pending.values()) {
      call.reject(err);
    }
    this.pending.clear();
    this.worker.removeEventListener("message", this.onMessage);
    this.worker.terminate();
  }
}
