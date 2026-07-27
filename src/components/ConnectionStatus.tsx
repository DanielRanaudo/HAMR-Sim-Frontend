import { useStore } from "../store/useStore";
import { connection } from "../ros/connection";
import { activeProfile } from "../ros/config";

const LABELS: Record<string, string> = {
  connected: "Connected",
  connecting: "Connecting…",
  disconnected: "Disconnected",
  error: "Error",
};

export function ConnectionStatus() {
  const state = useStore((s) => s.connection);
  return (
    <div className={`conn is-${state}`} title={connection.rosbridgeUrl}>
      <span className="conn__dot" />
      <span className="conn__label">{LABELS[state]}</span>
      <span className="conn__meta">
        {activeProfile.label} · {connection.rosbridgeUrl}
      </span>
    </div>
  );
}
