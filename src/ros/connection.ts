import ROSLIB, { Ros } from "roslib";
import { activeProfile } from "./config";
import type { ConnectionState } from "../types";

// ─────────────────────────────────────────────────────────────────────────────
// Single shared rosbridge connection with auto-reconnect.
// Everything else in the app imports `ros` from here and reacts to status via
// onConnectionChange().
// ─────────────────────────────────────────────────────────────────────────────

type Listener = (state: ConnectionState) => void;

class Connection {
  readonly ros: Ros;
  private state: ConnectionState = "disconnected";
  private listeners = new Set<Listener>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private url = activeProfile.rosbridgeUrl;

  constructor() {
    this.ros = new ROSLIB.Ros({});

    this.ros.on("connection", () => this.setState("connected"));
    this.ros.on("error", () => this.setState("error"));
    this.ros.on("close", () => {
      this.setState("disconnected");
      this.scheduleReconnect();
    });

    this.connect();
  }

  get connectionState(): ConnectionState {
    return this.state;
  }

  get rosbridgeUrl(): string {
    return this.url;
  }

  connect(url: string = this.url): void {
    this.url = url;
    this.setState("connecting");
    try {
      this.ros.connect(url);
    } catch {
      this.setState("error");
      this.scheduleReconnect();
    }
  }

  onConnectionChange(cb: Listener): () => void {
    this.listeners.add(cb);
    cb(this.state); // fire immediately with current state
    return () => this.listeners.delete(cb);
  }

  private setState(next: ConnectionState): void {
    if (next === this.state) return;
    this.state = next;
    this.listeners.forEach((l) => l(next));
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.state !== "connected") this.connect();
    }, 2000);
  }
}

export const connection = new Connection();
export const ros = connection.ros;
