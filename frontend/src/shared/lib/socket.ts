import { SOCKET_URL } from "./apiClient";

const BASE_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 30000;

class NativeSocket {
  private ws: WebSocket | null = null;
  private listeners: Map<string, Set<(data: any) => void>> = new Map();
  public connected: boolean = false;
  private url: string;
  private manualClose = false;
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string) {
    this.url = url;
    if (typeof window !== "undefined") {
      this.connect();
    }
  }

  public connect() {
    // An explicit connect() always re-enables auto-reconnect.
    this.manualClose = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    try {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.onopen = () => {
        this.attempts = 0;
        this.connected = true;
        // Emitted on every (re)connect so consumers can re-join their rooms.
        this.emitLocal('connect', null);
      };
      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (payload && payload.event) {
            this.emitLocal(payload.event, payload.data);
          }
        } catch (e) {
          // ignore non-json
        }
      };
      ws.onclose = () => {
        if (this.ws !== ws) return; // stale socket, already replaced
        this.ws = null;
        this.connected = false;
        this.emitLocal('disconnect', null);
        this.scheduleReconnect();
      };
      ws.onerror = (err) => {
        this.emitLocal('connect_error', err);
      };
    } catch (err) {
      console.warn('[NativeSocket] Connection failed:', err);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.manualClose || this.reconnectTimer) return;
    // Exponential backoff with jitter, capped at 30s
    const delay = Math.min(BASE_RECONNECT_DELAY_MS * 2 ** this.attempts, MAX_RECONNECT_DELAY_MS) * (0.5 + Math.random() * 0.5);
    this.attempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  public disconnect() {
    this.manualClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      this.connected = false;
      ws.close();
      this.emitLocal('disconnect', null);
    }
  }

  public emit(event: string, data?: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ event, data }));
    }
  }

  public on(event: string, handler: (data: any) => void) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);
  }

  public off(event: string, handler: (data: any) => void) {
    if (this.listeners.has(event)) {
      this.listeners.get(event)!.delete(handler);
    }
  }

  private emitLocal(event: string, data: any) {
    const set = this.listeners.get(event);
    if (set) {
      set.forEach((fn) => fn(data));
    }
  }
}

let socketInstance: NativeSocket | null = null;

function resolveSocketUrl(): string {
  let base = SOCKET_URL || (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1" ? window.location.origin : "http://localhost:5002");
  const wsUrl = new URL('/ws', base);
  wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  return wsUrl.toString();
}

export function getSocket(): any {
  if (typeof window === "undefined") return null;
  if (!socketInstance) {
    socketInstance = new NativeSocket(resolveSocketUrl());
  }
  return socketInstance;
}
