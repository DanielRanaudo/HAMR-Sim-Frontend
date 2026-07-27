import { create } from "zustand";
import type {
  ConnectionState,
  OccGrid,
  Pose2D,
  RunRecord,
  Transform2D,
  Waypoint,
  WebStatus,
} from "../types";
import { makeWaypoint } from "../waypointUtil";
import { loadFromLocalStorage } from "../paths";

const TRACE_MAX = 5000; // cap on recorded actual-path points
const RUNS_KEY = "hamr_console.runs";

function loadRuns(): RunRecord[] {
  try {
    const t = localStorage.getItem(RUNS_KEY);
    return t ? (JSON.parse(t) as RunRecord[]) : [];
  } catch {
    return [];
  }
}
function saveRuns(runs: RunRecord[]) {
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(runs));
  } catch {
    /* ignore */
  }
}

// A sensible starting path (mirrors the demo path in waypoint_traj_simple.py)
// so the map isn't empty on first load.
const defaultWaypoints: Waypoint[] = [
  makeWaypoint(0, 0),
  makeWaypoint(0, 3),
  makeWaypoint(1.5, 3),
  makeWaypoint(1.5, 5),
  makeWaypoint(-1.5, 5),
  makeWaypoint(-1.5, 3),
  makeWaypoint(0, 3),
  makeWaypoint(0, 0),
];

// Restore the last-edited path from the browser, falling back to the demo path.
const initialWaypoints: Waypoint[] = loadFromLocalStorage() ?? defaultWaypoints;

const TERRAIN_KEY = "hamr_console.terrain";
const initialTerrain = (() => {
  try {
    return localStorage.getItem(TERRAIN_KEY) ?? "maze";
  } catch {
    return "maze";
  }
})();

interface AppState {
  // connection + live telemetry
  connection: ConnectionState;
  pose: Pose2D | null;
  reference: Pose2D | null;
  stateError: { x: number; y: number; yaw: number } | null;
  status: WebStatus | null;

  // map / frames
  grid: OccGrid | null;
  mapToOdom: Transform2D | null; // pose of odom in map (from /tf)
  baseToTurret: Transform2D | null; // pose of turret_link in base_link (from /tf)

  // terrain preview (ground-truth layout shown under the live scan)
  terrainId: string;
  setTerrain: (id: string) => void;

  // actual driven path (breadcrumb) + recorded runs
  trace: { x: number; y: number }[];
  pushTrace: (pt: { x: number; y: number }) => void;
  clearTrace: () => void;
  runs: RunRecord[];
  addRun: (r: RunRecord) => void;
  clearRuns: () => void;

  // editing
  waypoints: Waypoint[];
  selectedId: string | null;
  dirty: boolean; // true when local edits haven't been sent to ROS

  // setters used by the ROS subscription glue
  setConnection: (c: ConnectionState) => void;
  setPose: (p: Pose2D) => void;
  setReference: (p: Pose2D) => void;
  setStateError: (e: { x: number; y: number; yaw: number }) => void;
  setStatus: (s: WebStatus) => void;
  setGrid: (g: OccGrid) => void;
  setMapToOdom: (t: Transform2D | null) => void;
  setBaseToTurret: (t: Transform2D | null) => void;

  // waypoint editing actions (map + table share these)
  addWaypoint: (x: number, y: number) => void;
  updateWaypoint: (id: string, patch: Partial<Omit<Waypoint, "id">>) => void;
  removeWaypoint: (id: string) => void;
  moveWaypoint: (id: string, dir: -1 | 1) => void;
  selectWaypoint: (id: string | null) => void;
  clearWaypoints: () => void;
  setWaypoints: (wps: Waypoint[]) => void;
  markSent: () => void;
}

export const useStore = create<AppState>((set) => ({
  connection: "disconnected",
  pose: null,
  reference: null,
  stateError: null,
  status: null,

  grid: null,
  mapToOdom: null,
  baseToTurret: null,

  terrainId: initialTerrain,
  setTerrain: (id) => {
    try {
      localStorage.setItem(TERRAIN_KEY, id);
    } catch {
      /* ignore */
    }
    set({ terrainId: id });
  },

  trace: [],
  pushTrace: (pt) =>
    set((s) => {
      const trace =
        s.trace.length >= TRACE_MAX ? [...s.trace.slice(s.trace.length - TRACE_MAX + 1), pt] : [...s.trace, pt];
      return { trace };
    }),
  clearTrace: () => set({ trace: [] }),

  runs: loadRuns(),
  addRun: (r) =>
    set((s) => {
      const runs = [r, ...s.runs].slice(0, 100);
      saveRuns(runs);
      return { runs };
    }),
  clearRuns: () => {
    saveRuns([]);
    set({ runs: [] });
  },

  waypoints: initialWaypoints,
  selectedId: null,
  dirty: true,

  setConnection: (c) => set({ connection: c }),
  setPose: (p) => set({ pose: p }),
  setReference: (p) => set({ reference: p }),
  setStateError: (e) => set({ stateError: e }),
  setStatus: (s) => set({ status: s }),
  setGrid: (g) => set({ grid: g }),
  setMapToOdom: (t) => set({ mapToOdom: t }),
  setBaseToTurret: (t) => set({ baseToTurret: t }),

  addWaypoint: (x, y) =>
    set((s) => {
      const wp = makeWaypoint(x, y);
      return { waypoints: [...s.waypoints, wp], selectedId: wp.id, dirty: true };
    }),

  updateWaypoint: (id, patch) =>
    set((s) => ({
      waypoints: s.waypoints.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      dirty: true,
    })),

  removeWaypoint: (id) =>
    set((s) => ({
      waypoints: s.waypoints.filter((w) => w.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
      dirty: true,
    })),

  moveWaypoint: (id, dir) =>
    set((s) => {
      const i = s.waypoints.findIndex((w) => w.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.waypoints.length) return s;
      const next = s.waypoints.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return { waypoints: next, dirty: true };
    }),

  selectWaypoint: (id) => set({ selectedId: id }),

  clearWaypoints: () => set({ waypoints: [], selectedId: null, dirty: true }),

  setWaypoints: (wps) => set({ waypoints: wps, selectedId: null, dirty: true }),

  markSent: () => set({ dirty: false }),
}));
