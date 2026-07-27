import { useStore } from "../store/useStore";
import { Panel } from "./Panel";

const fmt = (n: number | undefined, digits = 2) =>
  n === undefined || n === null ? "—" : n.toFixed(digits);

const deg = (rad: number | undefined) =>
  rad === undefined || rad === null ? "—" : `${((rad * 180) / Math.PI).toFixed(1)}°`;

/** One label + a row of monospace k/value cells, read like an instrument. */
function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="stat">
      <div className="stat__label">{label}</div>
      <div className="stat__row">{children}</div>
    </div>
  );
}

export function Telemetry() {
  const pose = useStore((s) => s.pose);
  const reference = useStore((s) => s.reference);
  const err = useStore((s) => s.stateError);

  const errNorm = err ? Math.hypot(err.x, err.y) : undefined;
  const alert = (errNorm ?? 0) > 0.15;

  return (
    <Panel title="Telemetry">
      <div className="stat-list">
        <Stat label="Robot pose">
          <span className="stat__cell"><span className="k">x</span>{fmt(pose?.x)}</span>
          <span className="stat__cell"><span className="k">y</span>{fmt(pose?.y)}</span>
          <span className="stat__cell"><span className="k">θ</span>{deg(pose?.yaw)}</span>
        </Stat>

        <Stat label="Setpoint">
          <span className="stat__cell"><span className="k">x</span>{fmt(reference?.x)}</span>
          <span className="stat__cell"><span className="k">y</span>{fmt(reference?.y)}</span>
          <span className="stat__cell"><span className="k">θ</span>{deg(reference?.yaw)}</span>
        </Stat>

        <Stat label="Tracking error">
          <span className={`stat__cell${alert ? " is-alert" : ""}`}>
            <span className="k">dist</span>{fmt(errNorm)} m
          </span>
          <span className={`stat__cell${alert ? " is-alert" : ""}`}>
            <span className="k">yaw</span>{deg(err?.yaw)}
          </span>
        </Stat>
      </div>
    </Panel>
  );
}
