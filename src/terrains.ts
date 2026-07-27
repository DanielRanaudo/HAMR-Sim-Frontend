import type { TerrainDef } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Ground-truth terrain layouts, drawn in the odom frame under the live SLAM scan
// so you can see the world before the robot has mapped it. Values come straight
// from the Gazebo world files (see hamr_bringup/worlds/*.sdf).
//
// Frames: the robot spawns at the world origin, so world coords == odom coords.
// When the world picker lands (next step), selecting a world will also set this.
// ─────────────────────────────────────────────────────────────────────────────

// Obstacle column from cones_and_cubes_world.sdf (boxes 1×1, cones r=0.5).
const conesAndCubes = [
  { kind: "cylinder" as const, x: 9.505, y: 9.351, r: 0.5 },
  { kind: "box" as const, x: 9.548, y: 7.158, w: 1, h: 1 },
  { kind: "cylinder" as const, x: 9.682, y: 4.755, r: 0.5 },
  { kind: "box" as const, x: 9.773, y: 2.232, w: 1, h: 1 },
  { kind: "cylinder" as const, x: 9.682, y: -0.569, r: 0.5 },
  { kind: "box" as const, x: 9.819, y: -3.416, w: 1, h: 1 },
  { kind: "cylinder" as const, x: 9.864, y: -6.339, r: 0.5 },
  { kind: "box" as const, x: 9.593, y: -8.979, w: 1, h: 1 },
];

export const TERRAINS: TerrainDef[] = [
  { id: "off", label: "None" },
  {
    id: "maze",
    label: "Rough terrain (maze world)",
    // terrain1_1025.png heightmap, 60×60 m centred at the origin (z-scale 1.5 m).
    image: { href: "/terrain/maze.png", cx: 0, cy: 0, sizeX: 60, sizeY: 60 },
  },
  {
    id: "cones_cubes",
    label: "Flat + obstacles (cones & cubes)",
    obstacles: conesAndCubes,
  },
  { id: "flat", label: "Flat ground (no obstacles)" },
];

export function terrainById(id: string): TerrainDef {
  return TERRAINS.find((t) => t.id === id) ?? TERRAINS[0];
}
