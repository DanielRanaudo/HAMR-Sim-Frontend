import type { RunState } from "../types";

const LABELS: Record<RunState, string> = {
  idle: "Idle",
  running: "Running",
  paused: "Paused",
  stopped: "Stopped",
};

/** Compact mission-state badge (color + dot) for the command deck header. */
export function StateChip({ state }: { state: RunState }) {
  return (
    <span className={`state-chip state-${state}`}>
      <span className="state-chip__dot" />
      {LABELS[state]}
    </span>
  );
}
