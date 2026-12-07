import { useCallback, useEffect, useState } from "react";
import type { CaseRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "./client";

export type CaseState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: CaseRes };

/** Loads one case. `reload` tries again; `replace` swaps in data a later call returned. */
export function useCase(id: string) {
  const [state, setState] = useState<CaseState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // A reload keeps what's on screen; only the first load (or one after an error) shows loading.
    setState((s) => (s.status === "ready" && s.data.id === id ? s : { status: "loading" }));
    api("GET /cases/:id", { params: { id }, signal: controller.signal })
      .then((data) => setState({ status: "ready", data }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: "error", message: e instanceof ApiRequestError ? e.message : MESSAGES.server });
      });
    return () => controller.abort();
  }, [id, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const replace = useCallback((update: (data: CaseRes) => CaseRes) => {
    setState((s) => (s.status === "ready" ? { status: "ready", data: update(s.data) } : s));
  }, []);

  return { state, reload, replace };
}
