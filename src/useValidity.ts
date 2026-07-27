import { useMemo } from "react";
import { useStore } from "./store/useStore";
import { gridToMap, invert, occupancyAt, odomToMap } from "./geometry";

const OCC_THRESHOLD = 50; // occupancy value at/above which a cell is a wall

export interface Validity {
  invalidIds: Set<string>; // waypoints sitting in an occupied cell
  invalidSegments: Set<number>; // segment i = leg from waypoint i-1 to i crosses a wall
  waypointCount: number;
  segmentCount: number;
  hasGrid: boolean;
}

/** Live check of the current path against the occupancy grid. */
export function useValidity(): Validity {
  const waypoints = useStore((s) => s.waypoints);
  const grid = useStore((s) => s.grid);
  const mapToOdomTf = useStore((s) => s.mapToOdom);

  return useMemo(() => {
    const invalidIds = new Set<string>();
    const invalidSegments = new Set<number>();
    if (!grid) {
      return { invalidIds, invalidSegments, waypointCount: 0, segmentCount: 0, hasGrid: false };
    }

    const o2m = odomToMap(mapToOdomTf ?? { x: 0, y: 0, yaw: 0 });
    const invG2M = invert(gridToMap(grid));
    const step = grid.resolution || 0.05;
    const occupied = (x: number, y: number) => occupancyAt(grid, o2m, invG2M, x, y) >= OCC_THRESHOLD;

    waypoints.forEach((w, i) => {
      if (occupied(w.x, w.y)) invalidIds.add(w.id);
      if (i > 0) {
        const a = waypoints[i - 1];
        const dist = Math.hypot(w.x - a.x, w.y - a.y);
        const steps = Math.max(1, Math.ceil(dist / step));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          if (occupied(a.x + (w.x - a.x) * t, a.y + (w.y - a.y) * t)) {
            invalidSegments.add(i);
            break;
          }
        }
      }
    });

    return {
      invalidIds,
      invalidSegments,
      waypointCount: invalidIds.size,
      segmentCount: invalidSegments.size,
      hasGrid: true,
    };
  }, [waypoints, grid, mapToOdomTf]);
}
