import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { WurdaClient, WurdaInitError } from "../worker/client";
import type {
  WorkerInitErrorCode,
  WorkerProgress,
  WorkerReadyPayload,
} from "../worker/protocol";

export interface LanguageLoadState {
  status: "idle" | "loading" | "ready" | "error";
  progress: WorkerProgress | null;
  error: string | null;
  errorCode: WorkerInitErrorCode | null;
  devError: string | null;
  openMs: number | null;
  verifyMs: number | null;
  totalLoadMs: number | null;
}

export interface RuneLoreLoadState {
  status: "idle" | "loading" | "ready" | "error";
  progress: WorkerProgress | null;
  error: string | null;
  errorCode: WorkerInitErrorCode | null;
  devError: string | null;
}

export interface WurdaContextValue {
  status: "loading" | "ready" | "error";
  error: string | null;
  errorCode: WorkerInitErrorCode | null;
  devError: string | null;
  progress: WorkerProgress | null;
  client: WurdaClient | null;
  meta: WorkerReadyPayload | null;
  loadedLanguages: readonly string[];
  languageStates: Record<string, LanguageLoadState>;
  runeLoreState: RuneLoreLoadState;
  inscriptionsRevision: number;
  deferredInscriptionsLoading: boolean;
  ensureLanguage: (language: string, options?: { forceReload?: boolean }) => Promise<boolean>;
  ensureRuneLore: (options?: { forceReload?: boolean }) => Promise<boolean>;
  retry: () => void;
}

const IDLE_RUNE_LORE_STATE: RuneLoreLoadState = {
  status: "idle",
  progress: null,
  error: null,
  errorCode: null,
  devError: null,
};

const WurdaContext = createContext<WurdaContextValue>({
  status: "loading",
  error: null,
  errorCode: null,
  devError: null,
  progress: null,
  client: null,
  meta: null,
  loadedLanguages: [],
  languageStates: {},
  runeLoreState: IDLE_RUNE_LORE_STATE,
  inscriptionsRevision: 0,
  deferredInscriptionsLoading: false,
  ensureLanguage: async () => false,
  ensureRuneLore: async () => false,
  retry: () => {},
});

export function WurdaProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<
    Pick<
      WurdaContextValue,
      | "status"
      | "error"
      | "errorCode"
      | "devError"
      | "progress"
      | "client"
      | "meta"
      | "languageStates"
      | "runeLoreState"
      | "inscriptionsRevision"
      | "deferredInscriptionsLoading"
    >
  >({
    status: "loading",
    error: null,
    errorCode: null,
    devError: null,
    progress: null,
    client: null,
    meta: null,
    languageStates: {},
    runeLoreState: IDLE_RUNE_LORE_STATE,
    inscriptionsRevision: 0,
    deferredInscriptionsLoading: false,
  });

  const clientRef = useRef<WurdaClient | null>(null);
  const inflightRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const runeLoreInflightRef = useRef<Promise<boolean> | null>(null);
  const runeLoreReadyRef = useRef(false);

  const retry = useCallback(() => {
    inflightRef.current.clear();
    runeLoreInflightRef.current = null;
    runeLoreReadyRef.current = false;
    setState({
      status: "loading",
      error: null,
      errorCode: null,
      devError: null,
      progress: null,
      client: null,
      meta: null,
      languageStates: {},
      runeLoreState: IDLE_RUNE_LORE_STATE,
      inscriptionsRevision: 0,
      deferredInscriptionsLoading: false,
    });
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const inflight = inflightRef.current;
    const client = new WurdaClient();
    clientRef.current = client;
    client.setDeferredInscriptionsListener((event) => {
      if (!active) return;
      setState((prev) => ({
        ...prev,
        deferredInscriptionsLoading: event.status === "loading",
        inscriptionsRevision:
          event.status === "ready" ? prev.inscriptionsRevision + 1 : prev.inscriptionsRevision,
        meta:
          prev.meta && event.info
            ? {
                ...prev.meta,
                info: event.info,
                inscriptionsWarning:
                  event.inscriptionsWarning ?? prev.meta.inscriptionsWarning,
              }
            : prev.meta,
      }));
    });

    client
      .init({
        forceReload: attempt > 0,
        onProgress: (progress) => {
          if (!active) return;
          setState((prev) => ({ ...prev, progress }));
        },
      })
      .then((meta) => {
        if (!active) {
          client.dispose();
          return;
        }
        const initialLangs: Record<string, LanguageLoadState> = {};
        for (const pack of meta.info.packs) {
          for (const lang of pack.languages) {
            initialLangs[lang] = {
              status: "ready",
              progress: null,
              error: null,
              errorCode: null,
              devError: null,
              openMs: meta.openMs,
              verifyMs: meta.verifyMs,
              totalLoadMs: null,
            };
          }
        }
        setState({
          status: "ready",
          error: null,
          errorCode: null,
          devError: null,
          progress: null,
          client,
          meta,
          languageStates: initialLangs,
          runeLoreState: meta.info.rune_lore_pack
            ? { ...IDLE_RUNE_LORE_STATE, status: "ready" }
            : IDLE_RUNE_LORE_STATE,
          inscriptionsRevision: 0,
          deferredInscriptionsLoading: false,
        });
        runeLoreReadyRef.current = Boolean(meta.info.rune_lore_pack);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : String(err);
        const errorCode: WorkerInitErrorCode =
          err instanceof WurdaInitError ? err.code : "load_failed";
        const devError = err instanceof WurdaInitError ? err.devMessage ?? null : null;
        runeLoreReadyRef.current = false;
        setState({
          status: "error",
          error: message,
          errorCode,
          devError,
          progress: null,
          client: null,
          meta: null,
          languageStates: {},
          runeLoreState: IDLE_RUNE_LORE_STATE,
          inscriptionsRevision: 0,
          deferredInscriptionsLoading: false,
        });
      });

    return () => {
      active = false;
      clientRef.current = null;
      inflight.clear();
      runeLoreInflightRef.current = null;
      runeLoreReadyRef.current = false;
      client.dispose();
    };
  }, [attempt]);

  const ensureLanguage = useCallback(
    (language: string, options?: { forceReload?: boolean }): Promise<boolean> => {
      const client = clientRef.current;
      if (!client) {
        return Promise.resolve(false);
      }
      const existing = inflightRef.current.get(language);
      if (existing && !options?.forceReload) {
        return existing;
      }

      const tStart = performance.now();
      setState((prev) => ({
        ...prev,
        languageStates: {
          ...prev.languageStates,
          [language]: {
            status: "loading",
            progress: prev.languageStates[language]?.progress ?? null,
            error: null,
            errorCode: null,
            devError: null,
            openMs: null,
            verifyMs: null,
            totalLoadMs: null,
          },
        },
      }));

      const promise = client
        .loadLanguage(language, {
          forceReload: options?.forceReload,
          onProgress: (progress) => {
            if (clientRef.current !== client) return;
            setState((prev) => ({
              ...prev,
              languageStates: {
                ...prev.languageStates,
                [language]: {
                  ...(prev.languageStates[language] ?? {
                    status: "loading",
                    progress: null,
                    error: null,
                    errorCode: null,
                    devError: null,
                    openMs: null,
                    verifyMs: null,
                    totalLoadMs: null,
                  }),
                  status: "loading",
                  progress,
                },
              },
            }));
          },
        })
        .then((payload) => {
          inflightRef.current.delete(language);
          if (clientRef.current !== client) return false;
          const totalLoadMs = Math.round((performance.now() - tStart) * 10) / 10;
          setState((prev) => {
            const nextStates = { ...prev.languageStates };
            for (const pack of payload.info.packs) {
              for (const lang of pack.languages) {
                nextStates[lang] = {
                  status: "ready",
                  progress: null,
                  error: null,
                  errorCode: null,
                  devError: null,
                  openMs: lang === language ? payload.openMs : (nextStates[lang]?.openMs ?? null),
                  verifyMs:
                    lang === language ? payload.verifyMs : (nextStates[lang]?.verifyMs ?? null),
                  totalLoadMs:
                    lang === language ? totalLoadMs : (nextStates[lang]?.totalLoadMs ?? null),
                };
              }
            }
            return {
              ...prev,
              meta: prev.meta
                ? {
                    ...prev.meta,
                    info: payload.info,
                    inscriptionsWarning:
                      payload.inscriptionsWarning ?? prev.meta.inscriptionsWarning,
                  }
                : prev.meta,
              languageStates: nextStates,
            };
          });
          return true;
        })
        .catch((err: unknown) => {
          inflightRef.current.delete(language);
          if (clientRef.current !== client) return false;
          const message = err instanceof Error ? err.message : String(err);
          const errorCode: WorkerInitErrorCode =
            err instanceof WurdaInitError ? err.code : "load_failed";
          const devError = err instanceof WurdaInitError ? err.devMessage ?? null : null;
          setState((prev) => ({
            ...prev,
            languageStates: {
              ...prev.languageStates,
              [language]: {
                status: "error",
                progress: null,
                error: message,
                errorCode,
                devError,
                openMs: null,
                verifyMs: null,
                totalLoadMs: null,
              },
            },
          }));
          return false;
        });

      inflightRef.current.set(language, promise);
      return promise;
    },
    [],
  );

  const ensureRuneLore = useCallback(
    (options?: { forceReload?: boolean }): Promise<boolean> => {
      const client = clientRef.current;
      if (!client) return Promise.resolve(false);
      if (runeLoreReadyRef.current && !options?.forceReload) {
        return Promise.resolve(true);
      }
      if (runeLoreInflightRef.current && !options?.forceReload) {
        return runeLoreInflightRef.current;
      }
      setState((prev) => ({
        ...prev,
        runeLoreState: {
          status: "loading",
          progress: prev.runeLoreState.progress,
          error: null,
          errorCode: null,
          devError: null,
        },
      }));
      const promise = client
        .loadRuneLore({
          forceReload: options?.forceReload,
          onProgress: (progress) => {
            if (clientRef.current !== client) return;
            setState((prev) => ({
              ...prev,
              runeLoreState: {
                ...prev.runeLoreState,
                status: "loading",
                progress,
              },
            }));
          },
        })
        .then((payload) => {
          runeLoreInflightRef.current = null;
          if (clientRef.current !== client) return false;
          runeLoreReadyRef.current = true;
          setState((prev) => ({
            ...prev,
            meta: prev.meta ? { ...prev.meta, info: payload.info } : prev.meta,
            runeLoreState: { ...IDLE_RUNE_LORE_STATE, status: "ready" },
          }));
          return true;
        })
        .catch((err: unknown) => {
          runeLoreInflightRef.current = null;
          if (clientRef.current !== client) return false;
          const message = err instanceof Error ? err.message : String(err);
          const errorCode: WorkerInitErrorCode =
            err instanceof WurdaInitError ? err.code : "load_failed";
          const devError = err instanceof WurdaInitError ? err.devMessage ?? null : null;
          setState((prev) => ({
            ...prev,
            runeLoreState: {
              status: "error",
              progress: null,
              error: message,
              errorCode,
              devError,
            },
          }));
          return false;
        });
      runeLoreInflightRef.current = promise;
      return promise;
    },
    [],
  );

  const loadedLanguages = useMemo(() => {
    const out = new Set<string>();
    for (const pack of state.meta?.info.packs ?? []) {
      for (const lang of pack.languages) {
        out.add(lang);
      }
    }
    return Array.from(out).sort();
  }, [state.meta]);

  return (
    <WurdaContext.Provider value={{ ...state, loadedLanguages, ensureLanguage, ensureRuneLore, retry }}>
      {children}
    </WurdaContext.Provider>
  );
}

export function useWurda(): WurdaContextValue {
  return useContext(WurdaContext);
}
