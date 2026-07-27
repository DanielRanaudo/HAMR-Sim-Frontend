// Shared front-end types.

/** A single waypoint the user edits, in the odom frame. */
export interface Waypoint {
  id: string;
  x: number;
  y: number;
  yaw: number; // radians
}

/** Robot pose derived from odometry, in the odom frame. */
export interface Pose2D {
  x: number;
  y: number;
  yaw: number;
}

/** Playback state reported by the ROS web bridge on /web/status. */
export type RunState = "idle" | "running" | "paused" | "stopped";

export interface WebStatus {
  state: RunState;
  current_waypoint: number;
  total_waypoints: number;
  progress: number; // 0..1
}

/** Commands the console can send on /web/command. */
export type WebCommand = "go" | "stop" | "pause" | "resume" | "reset";

export type ConnectionState = "disconnected" | "connecting" | "connected" | "error";

/** A planar transform: pose of a child frame expressed in its parent. */
export interface Transform2D {
  x: number;
  y: number;
  yaw: number;
}

/** Occupancy grid (nav_msgs/OccupancyGrid) reduced to what the map layer needs. */
export interface OccGrid {
  width: number;
  height: number;
  resolution: number; // metres/cell
  origin: Transform2D; // pose of cell (0,0) in the grid frame
  data: Int8Array; // row-major, -1 unknown, 0 free, 100 occupied
  frameId: string;
}

/** JSON shape for save/load of a path. */
export interface PathFile {
  name: string;
  frame: string;
  waypoints: { x: number; y: number; yaw: number }[];
}

/** A single ground-truth obstacle in a terrain preview (odom frame, metres). */
export interface TerrainObstacle {
  kind: "box" | "cylinder";
  x: number;
  y: number;
  w?: number; // box x-extent
  h?: number; // box y-extent
  r?: number; // cylinder radius
  yaw?: number;
}

/** A top-down terrain image placed in the odom frame. */
export interface TerrainImage {
  href: string;
  cx: number; // world centre x (m)
  cy: number; // world centre y (m)
  sizeX: number; // world extent x (m)
  sizeY: number; // world extent y (m)
}

/** A selectable ground-truth terrain layout, shown before/under the live scan. */
export interface TerrainDef {
  id: string;
  label: string;
  image?: TerrainImage;
  obstacles?: TerrainObstacle[];
}

/** Controller/trajectory gains captured at the start of a run (best-effort). */
export interface RunGains {
  v_lin: number | null;
  w_yaw: number | null;
  P_x: number | null;
  P_yaw: number | null;
}

/** One recorded trial: the path + conditions + tracking metrics, for the run log. */
export interface RunRecord {
  id: string;
  timeMs: number; // start wall-clock time
  world: string; // human label of the terrain/world
  terrainId: string;
  waypoints: { x: number; y: number; yaw: number }[];
  waypointCount: number;
  pathLength: number; // commanded path length (m)
  rmse: number; // RMS position tracking error (m)
  maxError: number; // peak position tracking error (m)
  durationSec: number;
  completed: boolean; // reached 100% vs stopped early
  gains: RunGains | null;
}
