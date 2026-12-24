import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { WurdaClient, WurdaInitError } from "../worker/client";
import type {
  WorkerInitErrorCode,
  WorkerProgress,
  WorkerReadyPayload,
} from "../worker/protocol";

export interface WurdaContextValue {
  status: "loading" | "ready" | "error";
  error: string | null;
  errorCode: WorkerInitErrorCode | null;
  devError: string | null;
  progress: WorkerProgress | null;
  client: WurdaClient | null;
  meta: WorkerReadyPayload | null;
  retry: () => void;
}

const WurdaContext = createContext<WurdaContextValue>({
  status: "loading",
  error: null,
  errorCode: null,
  devError: null,
  progress: null,
  client: null,
  meta: null,
  retry: () => {},
});

export function WurdaProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<WurdaContextValue, "retry">>({
    status: "loading",
    error: null,
    errorCode: null,
    devError: null,
    progress: null,
    client: null,
    meta: null,
  });

  const retry = useCallback(() => {
    setState({
      status: "loading",
      error: null,
      errorCode: null,
      devError: null,
      progress: null,
      client: null,
      meta: null,
    });
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const client = new WurdaClient();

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
        setState({
          status: "ready",
          error: null,
          errorCode: null,
          devError: null,
          progress: null,
          client,
          meta,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : String(err);
        const errorCode: WorkerInitErrorCode =
          err instanceof WurdaInitError ? err.code : "load_failed";
        const devError = err instanceof WurdaInitError ? err.devMessage ?? null : null;
        setState({
          status: "error",
          error: message,
          errorCode,
          devError,
          progress: null,
          client: null,
          meta: null,
        });
      });

    return () => {
      active = false;
      client.dispose();
    };
  }, [attempt]);

  return (
    <WurdaContext.Provider value={{ ...state, retry }}>{children}</WurdaContext.Provider>
  );
}

export function useWurda(): WurdaContextValue {
  return useContext(WurdaContext);
}
