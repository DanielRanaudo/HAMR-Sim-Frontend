import type { Waypoint } from "./types";

// Small factory kept in its own module so both the store and the save/load
// helpers can create waypoints without an import cycle.
let counter = 0;
export const newId = () => `wp_${Date.now()}_${counter++}`;

export function makeWaypoint(x: number, y: number, yaw = 0): Waypoint {
  return { id: newId(), x, y, yaw };
}
