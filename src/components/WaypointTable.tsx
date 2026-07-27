import { useRef } from "react";
import { useStore } from "../store/useStore";
import { exportWaypoints, parsePathFile } from "../paths";
import type { Waypoint } from "../types";
import { Panel } from "./Panel";
import { PlusIcon, DownloadIcon, UploadIcon, TrashIcon, ArrowUpIcon, ArrowDownIcon } from "./icons";

const toDeg = (rad: number) => (rad * 180) / Math.PI;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function WaypointTable() {
  const waypoints = useStore((s) => s.waypoints);
  const selectedId = useStore((s) => s.selectedId);
  const update = useStore((s) => s.updateWaypoint);
  const remove = useStore((s) => s.removeWaypoint);
  const move = useStore((s) => s.moveWaypoint);
  const select = useStore((s) => s.selectWaypoint);
  const add = useStore((s) => s.addWaypoint);
  const clear = useStore((s) => s.clearWaypoints);
  const setWaypoints = useStore((s) => s.setWaypoints);
  const fileRef = useRef<HTMLInputElement>(null);

  const onImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      file.text().then((text) => {
        try {
          setWaypoints(parsePathFile(text));
        } catch (err) {
          alert("Could not read path file: " + (err as Error).message);
        }
      });
    }
    e.target.value = ""; // allow re-importing the same file
  };

  const onNum = (id: string, key: "x" | "y" | "yaw") => (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = parseFloat(e.target.value);
    if (!Number.isFinite(raw)) return;
    const val = key === "yaw" ? toRad(raw) : raw;
    const patch: Partial<Omit<Waypoint, "id">> =
      key === "x" ? { x: val } : key === "y" ? { y: val } : { yaw: val };
    update(id, patch);
  };

  const actions = (
    <>
      <button className="btn btn--sm" onClick={() => add(0, 0)}>
        <PlusIcon size={14} /> Add
      </button>
      <button
        className="btn btn--icon"
        title="Export path (.json)"
        onClick={() => exportWaypoints(waypoints)}
        disabled={waypoints.length === 0}
      >
        <DownloadIcon size={15} />
      </button>
      <button className="btn btn--icon" title="Import path (.json)" onClick={() => fileRef.current?.click()}>
        <UploadIcon size={15} />
      </button>
      <button className="btn btn--icon" title="Clear all" onClick={clear} disabled={waypoints.length === 0}>
        <TrashIcon size={15} />
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        style={{ display: "none" }}
        onChange={onImportFile}
      />
    </>
  );

  return (
    <Panel
      title={
        <>
          Waypoints <span className="count">({waypoints.length})</span>
        </>
      }
      actions={actions}
    >
      <div className="table-scroll">
        <table className="wp-table">
          <thead>
            <tr>
              <th>#</th>
              <th>x (m)</th>
              <th>y (m)</th>
              <th>yaw (°)</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {waypoints.map((w, i) => (
              <tr
                key={w.id}
                className={w.id === selectedId ? "row-selected" : ""}
                onClick={() => select(w.id)}
              >
                <td className="wp-index">{i}</td>
                <td>
                  <input type="number" step="0.1" value={w.x} onChange={onNum(w.id, "x")} />
                </td>
                <td>
                  <input type="number" step="0.1" value={w.y} onChange={onNum(w.id, "y")} />
                </td>
                <td>
                  <input
                    type="number"
                    step="5"
                    value={Math.round(toDeg(w.yaw))}
                    onChange={onNum(w.id, "yaw")}
                  />
                </td>
                <td className="row-actions">
                  <button className="btn" title="Move up" onClick={(e) => (e.stopPropagation(), move(w.id, -1))}>
                    <ArrowUpIcon size={13} />
                  </button>
                  <button className="btn" title="Move down" onClick={(e) => (e.stopPropagation(), move(w.id, 1))}>
                    <ArrowDownIcon size={13} />
                  </button>
                  <button className="btn btn-del" title="Delete" onClick={(e) => (e.stopPropagation(), remove(w.id))}>
                    <TrashIcon size={13} />
                  </button>
                </td>
              </tr>
            ))}
            {waypoints.length === 0 && (
              <tr>
                <td colSpan={5} className="empty-row">
                  No waypoints — click the map or “+ Add”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
