import { useStore } from "../store/useStore";
import { publishCommand, publishWaypoints } from "../ros/topics";
import { useValidity } from "../useValidity";
import { Panel } from "./Panel";
import { StateChip } from "./StateChip";
import { PlayIcon, StopIcon, PauseIcon, ResetIcon, SendIcon, AlertIcon } from "./icons";

export function ControlPanel() {
  const waypoints = useStore((s) => s.waypoints);
  const dirty = useStore((s) => s.dirty);
  const markSent = useStore((s) => s.markSent);
  const connection = useStore((s) => s.connection);
  const status = useStore((s) => s.status);

  const connected = connection === "connected";
  const state = status?.state ?? "idle";
  const validity = useValidity();
  const hasObstacleConflict = validity.waypointCount > 0 || validity.segmentCount > 0;
  const progress = Math.round((status?.progress ?? 0) * 100);

  const sendWaypoints = () => {
    publishWaypoints(waypoints);
    markSent();
  };

  const go = () => {
    if (dirty) {
      // Send the latest path, then start — with a small gap so the bridge is
      // guaranteed to process the waypoints before the "go" (they arrive on
      // separate topics with no cross-topic ordering guarantee).
      sendWaypoints();
      setTimeout(() => publishCommand("go"), 150);
    } else {
      publishCommand("go");
    }
  };

  return (
    <Panel title="Command" primary actions={<StateChip state={state} />}>
      <button
        className="btn btn--accent command__send"
        onClick={sendWaypoints}
        disabled={!connected || waypoints.length === 0}
      >
        <SendIcon size={15} />
        Send waypoints to robot
        {dirty && <span className="dirty-dot" title="unsent edits" />}
      </button>

      <div className="command__grid">
        <button
          className="btn btn--go"
          onClick={go}
          disabled={!connected || waypoints.length < 2 || state === "running"}
        >
          <PlayIcon size={15} />
          Go
        </button>
        <button
          className="btn btn--stop"
          onClick={() => publishCommand("stop")}
          disabled={!connected}
        >
          <StopIcon size={15} />
          Stop
        </button>
        <button
          className="btn btn--warn"
          onClick={() => publishCommand(state === "paused" ? "resume" : "pause")}
          disabled={!connected || state === "idle" || state === "stopped"}
        >
          {state === "paused" ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
          {state === "paused" ? "Resume" : "Pause"}
        </button>
        <button
          className="btn btn--ghost"
          onClick={() => publishCommand("reset")}
          disabled={!connected}
        >
          <ResetIcon size={14} />
          Reset
        </button>
      </div>

      {status && (
        <div className="progress">
          <div className="progress__meta">
            <span>Waypoint {status.current_waypoint}/{status.total_waypoints}</span>
            <span>{progress}%</span>
          </div>
          <div className="progress__track">
            <div className="progress__fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {hasObstacleConflict && (
        <p className="warn-msg is-danger">
          <AlertIcon size={15} />
          <span>
            {validity.waypointCount} waypoint{validity.waypointCount !== 1 ? "s" : ""} and{" "}
            {validity.segmentCount} leg{validity.segmentCount !== 1 ? "s" : ""} cross obstacles.
          </span>
        </p>
      )}

      {!connected && (
        <p className="warn-msg">
          <AlertIcon size={15} />
          <span>Not connected — commands are disabled.</span>
        </p>
      )}
    </Panel>
  );
}
