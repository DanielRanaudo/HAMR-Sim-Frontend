import type { PathFile, Waypoint } from "./types";
import { makeWaypoint } from "./waypointUtil";

const LS_KEY = "hamr_console.waypoints";

export function toPathFile(waypoints: Waypoint[], name = "path"): PathFile {
  return { name, frame: "odom", waypoints: waypoints.map(({ x, y, yaw }) => ({ x, y, yaw })) };
}

/** Trigger a browser download of the current path as JSON. */
export function exportWaypoints(waypoints: Waypoint[]): void {
  const blob = new Blob([JSON.stringify(toPathFile(waypoints), null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  a.href = url;
  a.download = `hamr_path_${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Parse a path JSON (either {waypoints:[...]} or a bare array) into fresh waypoints. */
export function parsePathFile(text: string): Waypoint[] {
  const obj = JSON.parse(text);
  const arr = Array.isArray(obj) ? obj : obj?.waypoints;
  if (!Array.isArray(arr)) throw new Error("No waypoints array found in file");
  return arr.map((p: any) =>
    makeWaypoint(Number(p.x) || 0, Number(p.y) || 0, Number(p.yaw) || 0),
  );
}

export function saveToLocalStorage(waypoints: Waypoint[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(toPathFile(waypoints)));
  } catch {
    /* storage may be unavailable (private mode) — ignore */
  }
}

export function loadFromLocalStorage(): Waypoint[] | null {
  try {
    const text = localStorage.getItem(LS_KEY);
    if (!text) return null;
    const wps = parsePathFile(text);
    return wps.length ? wps : null;
  } catch {
    return null;
  }
}
