import { useStore } from "../store/useStore";
import { TERRAINS } from "../terrains";
import { Panel } from "./Panel";

export function TerrainPanel() {
  const terrainId = useStore((s) => s.terrainId);
  const setTerrain = useStore((s) => s.setTerrain);

  return (
    <Panel title="Terrain Preview">
      <p className="hint-text">
        Shows the world's ground truth under the live scan — so you see the map before the robot
        scans it. Pick the world you launched.
      </p>
      <select
        className="select"
        value={terrainId}
        onChange={(e) => setTerrain(e.target.value)}
      >
        {TERRAINS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </Panel>
  );
}
