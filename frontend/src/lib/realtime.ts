import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";

export type SyncState = "live" | "connecting" | "offline";

interface RealtimeEvent {
  topic: "presence" | "clients" | "offers" | "notes" | "users" | "settings" | "summary";
  client_id?: string | null;
  count?: number;
}

// One WebSocket per signed-in tab; every server-side mutation pushes a {topic, client_id}
// event and we invalidate the matching queries so all devices refetch instantly.
export function useRealtime(enabled: boolean) {
  const qc = useQueryClient();
  const { getToken } = useAuth();
  const [state, setState] = useState<SyncState>("connecting");
  const [online, setOnline] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry: number | undefined;
    let ping: number | undefined;
    let opened = false;

    const handle = (ev: RealtimeEvent) => {
      const cid = ev.client_id ?? undefined;
      const inv = (key: unknown[]) => qc.invalidateQueries({ queryKey: key });
      switch (ev.topic) {
        case "presence":
          setOnline(ev.count ?? 0);
          break;
        case "clients":
          inv(["clients"]); inv(["client"]); inv(["expiring"]); inv(["callbacks"]); inv(["stats"]);
          break;
        case "offers":
          inv(["offers", cid]); inv(["expiring"]); inv(["clients"]); inv(["client", cid]); inv(["stats"]);
          break;
        case "notes":
          inv(["notes", cid]); inv(["clients"]); inv(["client", cid]);
          break;
        case "summary":
          inv(["summary", cid]);
          break;
        case "users":
          inv(["users"]); inv(["me"]);
          break;
        case "settings":
          inv(["settings"]); inv(["expiring"]); inv(["offers"]); inv(["clients"]); inv(["client"]);
          break;
      }
    };

    const connect = async () => {
      setState("connecting");
      let token: string | null = null;
      try {
        token = await getToken();
      } catch (err) {
        console.warn("[realtime] token refresh failed, connecting anonymously", err);
        token = null;
      }
      if (stopped) return;
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${proto}://${window.location.host}/api/ws?token=${encodeURIComponent(token ?? "")}`);
      ws.onopen = () => {
        setState("live");
        if (opened) qc.invalidateQueries(); // catch up on anything missed while disconnected
        opened = true;
        ping = window.setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), 25_000);
      };
      ws.onmessage = (e) => {
        try {
          handle(JSON.parse(e.data as string) as RealtimeEvent);
        } catch (err) {
          console.warn("[realtime] ignored malformed event", err);
        }
      };
      ws.onclose = () => {
        window.clearInterval(ping);
        if (stopped) return;
        setState("offline");
        retry = window.setTimeout(connect, 3000);
      };
    };

    connect();
    const onVisible = () => {
      if (document.visibilityState === "visible" && ws && ws.readyState > WebSocket.OPEN) {
        window.clearTimeout(retry);
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearTimeout(retry);
      window.clearInterval(ping);
      ws?.close();
    };
  }, [enabled, getToken, qc]);

  return { state, online };
}
