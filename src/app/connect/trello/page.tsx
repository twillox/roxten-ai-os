"use client";

import { useEffect, useState } from "react";

/** Trello sends the token back in the URL fragment (#token=…), which only the browser can read. */
export default function TrelloReturn() {
  const [msg, setMsg] = useState("Finishing the Trello connection…");
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    const go = (q: string) => window.location.replace(`/integrations?${q}`);
    if (!token) {
      go(`error=${encodeURIComponent("You cancelled the Trello sign-in")}&open=trello`);
      return;
    }
    fetch("/api/oauth/trello/callback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then((r) => r.json())
      .then((j: { ok: boolean; status?: string; error?: string }) => (j.ok ? go(`connected=trello&status=${encodeURIComponent(j.status || "")}`) : go(`error=${encodeURIComponent(j.error || "Trello connection failed")}&open=trello`)))
      .catch(() => setMsg("Couldn't reach the app. Go back to Connect apps and try again."));
  }, []);
  return <div className="flex h-[60vh] items-center justify-center text-[14px] text-muted">{msg}</div>;
}
