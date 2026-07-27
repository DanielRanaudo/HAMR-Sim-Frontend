import { Panel } from "./Panel";
import { useStore } from "../store/useStore";
import { makeWaypoint } from "../waypointUtil";
import { DownloadIcon, TrashIcon, UploadIcon } from "./icons";
import type { RunRecord } from "../types";

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function exportRuns(runs: RunRecord[]) {
  const blob = new Blob([JSON.stringify(runs, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  a.href = url;
  a.download = `hamr_runs_${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function gainsTip(r: RunRecord): string {
  const parts = [
    `World: ${r.world}`,
    `Waypoints: ${r.waypointCount} · path ${r.pathLength.toFixed(2)} m`,
  ];
  if (r.gains) {
    const g = r.gains;
    const f = (n: number | null) => (n === null ? "—" : n);
    parts.push(`v_lin ${f(g.v_lin)} · w_yaw ${f(g.w_yaw)} · P_x ${f(g.P_x)} · P_yaw ${f(g.P_yaw)}`);
  }
  return parts.join("\n");
}

export function RunLog() {
  const runs = useStore((s) => s.runs);
  const clearRuns = useStore((s) => s.clearRuns);
  const setWaypoints = useStore((s) => s.setWaypoints);

  const loadPath = (r: RunRecord) =>
    setWaypoints(r.waypoints.map((w) => makeWaypoint(w.x, w.y, w.yaw)));

  const actions = (
    <>
      <button
        className="btn btn--ghost btn--sm"
        onClick={() => exportRuns(runs)}
        disabled={runs.length === 0}
        title="Export all runs as JSON"
      >
        <DownloadIcon size={14} /> Export
      </button>
      <button
        className="btn btn--ghost btn--sm"
        onClick={clearRuns}
        disabled={runs.length === 0}
        title="Clear the run log"
      >
        <TrashIcon size={14} />
      </button>
    </>
  );

  return (
    <Panel
      title={
        <>
          Run Log {runs.length > 0 && <span className="count">· {runs.length}</span>}
        </>
      }
      actions={actions}
    >
      <div className="table-scroll">
        <table className="wp-table run-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>RMSE</th>
              <th>Max</th>
              <th>Dur</th>
              <th></th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} title={gainsTip(r)}>
                <td className="num run-time">{time(r.timeMs)}</td>
                <td className="num">{r.rmse.toFixed(3)}</td>
                <td className="num">{r.maxError.toFixed(3)}</td>
                <td className="num">{r.durationSec.toFixed(1)}s</td>
                <td className="run-status">
                  {r.completed ? (
                    <span className="run-ok" title="Completed">✓</span>
                  ) : (
                    <span className="run-bad" title="Stopped early">■</span>
                  )}
                </td>
                <td className="row-actions">
                  <button
                    className="btn"
                    onClick={() => loadPath(r)}
                    title="Load this run's path into the editor"
                  >
                    <UploadIcon size={14} />
                  </button>
                </td>
              </tr>
            ))}
            {runs.length === 0 && (
              <tr>
                <td colSpan={6} className="empty-row">
                  No runs yet — press Go to record one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {runs.length > 0 && (
        <p className="hint-text" style={{ margin: "10px 0 0" }}>
          RMSE / Max = position tracking error (m). Hover a row for world &amp; gains; ↑ loads its path.
        </p>
      )}
    </Panel>
  );
}
