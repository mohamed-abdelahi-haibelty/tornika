import {
  decode,
  hubServerMessageSchema,
  PROTOCOL_VERSION,
  type HubServerMessage,
  type QuickCommand,
} from "@tornika/protocol";
import { monitoringBreadcrumb, monitorSocketClose } from "./monitoring";
import { backoffDelay, type SocketStatus } from "./ws";

/** Connects using the same-origin account cookie. A reconnect reads a fresh friends list. */
export function openHub(
  receive: (message: HubServerMessage) => void,
  status: (status: SocketStatus) => void,
): { close: () => void; send: (message: QuickCommand) => boolean } {
  const url = new URL("/api/hub/ws", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;
  let welcomed = false;

  const connect = () => {
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      monitoringBreadcrumb("ws", "open", { socket: "hub" });
      current.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION }));
    };
    current.onmessage = (event: MessageEvent<unknown>) => {
      if (stopped || typeof event.data !== "string") return;
      const frame = decode(event.data, hubServerMessageSchema);
      if (!frame.ok) return;
      if (frame.message.type === "welcome") {
        attempt = 0;
        welcomed = true;
        status("open");
      }
      receive(frame.message);
    };
    current.onclose = (event) => {
      welcomed = false;
      if (stopped) return;
      if (event.code === 1008) {
        monitorSocketClose("hub", event.code);
        status("closed");
        return;
      }
      monitorSocketClose("hub", event.code, attempt + 1);
      status("reconnecting");
      timer = setTimeout(connect, backoffDelay(attempt++, Math.random));
    };
  };
  status("connecting");
  connect();

  return {
    send: (message) => {
      if (!welcomed || socket?.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    close: () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close(1000);
    },
  };
}
