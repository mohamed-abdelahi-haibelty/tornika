import {
  decode,
  hubServerMessageSchema,
  PROTOCOL_VERSION,
  type HubServerMessage,
} from "@tornika/protocol";
import { backoffDelay, type SocketStatus } from "./ws";

/** Connects using the same-origin account cookie. A reconnect reads a fresh friends list. */
export function openHub(
  receive: (message: HubServerMessage) => void,
  status: (status: SocketStatus) => void,
): () => void {
  const url = new URL("/api/hub/ws", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;

  const connect = () => {
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      current.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION }));
    };
    current.onmessage = (event: MessageEvent<unknown>) => {
      if (stopped || typeof event.data !== "string") return;
      const frame = decode(event.data, hubServerMessageSchema);
      if (!frame.ok) return;
      if (frame.message.type === "welcome") {
        attempt = 0;
        status("open");
      }
      receive(frame.message);
    };
    current.onclose = (event) => {
      if (stopped) return;
      if (event.code === 1008) {
        status("closed");
        return;
      }
      status("reconnecting");
      timer = setTimeout(connect, backoffDelay(attempt++, Math.random));
    };
  };
  status("connecting");
  connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close(1000);
  };
}
