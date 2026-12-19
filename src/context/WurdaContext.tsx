import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { WurdaClient } from "../worker/client";
import type { WorkerReadyPayload } from "../worker/protocol";

export interface WurdaContextValue {
  status: "loading" | "ready" | "error";
  error: string | null;
  client: WurdaClient | null;
  meta: WorkerReadyPayload | null;
}

const WurdaContext = createContext<WurdaContextValue>({
  status: "loading",
  error: null,
  client: null,
  meta: null,
});

export function WurdaProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WurdaContextValue>({
    status: "loading",
    error: null,
    client: null,
    meta: null,
  });

  useEffect(() => {
    let active = true;
    const client = new WurdaClient();

    client
      .init()
      .then((meta) => {
        if (!active) {
          client.dispose();
          return;
        }
        setState({ status: "ready", error: null, client, meta });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : String(err);
        setState({ status: "error", error: message, client: null, meta: null });
      });

    return () => {
      active = false;
      client.dispose();
    };
  }, []);

  return <WurdaContext.Provider value={state}>{children}</WurdaContext.Provider>;
}

export function useWurda(): WurdaContextValue {
  return useContext(WurdaContext);
}
