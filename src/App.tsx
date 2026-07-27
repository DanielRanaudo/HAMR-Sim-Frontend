import { useEffect } from "react";
import { connection } from "./ros/connection";
import {
  subscribeOccupancyGrid,
  subscribeOdom,
  subscribeReference,
  subscribeStateError,
  subscribeStatus,
} from "./ros/topics";
import { getTransform } from "./ros/tf";
import { activeProfile } from "./ros/config";
import { saveToLocalStorage } from "./paths";
import { useStore } from "./store/useStore";
import { ConnectionStatus } from "./components/ConnectionStatus";
import { MapCanvas } from "./components/MapCanvas";
import { WaypointTable } from "./components/WaypointTable";
import { ControlPanel } from "./components/ControlPanel";
import { Telemetry } from "./components/Telemetry";
import { ParamsPanel } from "./components/ParamsPanel";
import { TerrainPanel } from "./components/TerrainPanel";
import { RunLog } from "./components/RunLog";
import { useRunRecorder } from "./useRunRecorder";
import { BrandMark } from "./components/icons";

export default function App() {
  const setConnection = useStore((s) => s.setConnection);
  const setPose = useStore((s) => s.setPose);
  const setReference = useStore((s) => s.setReference);
  const setStateError = useStore((s) => s.setStateError);
  const setStatus = useStore((s) => s.setStatus);
  const setGrid = useStore((s) => s.setGrid);
  const setMapToOdom = useStore((s) => s.setMapToOdom);
  const setBaseToTurret = useStore((s) => s.setBaseToTurret);
  const waypoints = useStore((s) => s.waypoints);

  // Record each run: actual-path trace + tracking metrics → run log.
  useRunRecorder();

  // Autosave the edited path to the browser so it survives a refresh.
  useEffect(() => saveToLocalStorage(waypoints), [waypoints]);

  // Mirror the rosbridge connection state into the store.
  useEffect(() => connection.onConnectionChange(setConnection), [setConnection]);

  // Wire every contract subscription once on mount.
  useEffect(() => {
    const unsubs = [
      subscribeOdom(setPose),
      subscribeReference(setReference),
      subscribeStateError(setStateError),
      subscribeStatus(setStatus),
      subscribeOccupancyGrid(setGrid),
    ];
    return () => unsubs.forEach((u) => u());
  }, [setPose, setReference, setStateError, setStatus, setGrid]);

  // Poll the TF cache at 10 Hz (decoupled from ROS's high /tf rate).
  useEffect(() => {
    const f = activeProfile.frames;
    const id = setInterval(() => {
      setMapToOdom(getTransform(f.map, f.odom));
      setBaseToTurret(getTransform(f.turretParent, f.turretChild));
    }, 100);
    return () => clearInterval(id);
  }, [setMapToOdom, setBaseToTurret]);

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand__mark">
            <BrandMark size={20} />
          </span>
          <span className="brand__text">
            <span className="brand__title">
              <b>HAMR</b> Console
            </span>
            <span className="brand__subtitle">Control &amp; Navigation</span>
          </span>
        </div>
        <ConnectionStatus />
      </header>

      <main className="app-main">
        <section className="map-col">
          <MapCanvas />
        </section>

        <aside className="side-col">
          <ControlPanel />
          <Telemetry />
          <RunLog />
          <WaypointTable />
          <TerrainPanel />
          <ParamsPanel />
        </aside>
      </main>
    </div>
  );
}
