"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { AppState } from "@/lib/types";

interface Toast {
  id: number;
  text: string;
  kind: "ok" | "err" | "info";
}

interface Ctx {
  state: AppState | null;
  refresh: () => Promise<void>;
  api: <T = unknown>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  toast: (text: string, kind?: Toast["kind"]) => void;
  connected: boolean;
}

const C = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(C);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

export function StateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [connected, setConnected] = useState(false);
  const inflight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const pathname = usePathname() || "";
  const isPublic = pathname.startsWith("/a/") || pathname === "/login";

  const refresh = useCallback(async () => {
    if (inflight.current) {
      again.current = true;
      return inflight.current;
    }
    inflight.current = (async () => {
      try {
        const r = await fetch("/api/state", { cache: "no-store" });
        if (r.ok) setState((await r.json()) as AppState);
      } catch {
        /* offline; SSE reconnect will retry */
      } finally {
        inflight.current = null;
        if (again.current) {
          again.current = false;
          void refresh();
        }
      }
    })();
    return inflight.current;
  }, []);

  const toast = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const api = useCallback(async <T,>(url: string, init?: { method?: string; body?: unknown }): Promise<T> => {
    const r = await fetch(url, {
      method: init?.method || (init?.body !== undefined ? "POST" : "GET"),
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    let data: unknown = null;
    try {
      data = await r.json();
    } catch {
      /* empty */
    }
    if (!r.ok) throw new Error((data as { error?: string })?.error || `Request failed (${r.status})`);
    void refresh();
    return data as T;
  }, [refresh]);

  useEffect(() => {
    if (isPublic) return; // customer-facing pages never load the founder's workspace
    void refresh();
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const connect = () => {
      es = new EventSource("/api/stream");
      es.onopen = () => setConnected(true);
      es.onmessage = () => void refresh();
      es.onerror = () => {
        setConnected(false);
        es?.close();
        retry = setTimeout(connect, 2000);
      };
    };
    connect();
    return () => {
      es?.close();
      if (retry) clearTimeout(retry);
    };
  }, [refresh, isPublic]);

  return (
    <C.Provider value={{ state, refresh, api, toast, connected }}>
      {children}
      <div className="fixed bottom-24 right-4 z-[100] flex flex-col gap-2 sm:right-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`fade-in max-w-sm rounded-lg border px-4 py-3 text-[13px] shadow-lg ${
              t.kind === "err" ? "border-red-200 bg-white text-bad" : t.kind === "info" ? "border-line bg-white text-ink" : "border-ink bg-ink text-white"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </C.Provider>
  );
}
