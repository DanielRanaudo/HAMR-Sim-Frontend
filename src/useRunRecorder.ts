import { useEffect } from "react";
import { useStore } from "./store/useStore";
import { getParam } from "./ros/topics";
import { activeProfile } from "./ros/config";
import { terrainById } from "./terrains";
import type { RunGains, Waypoint } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Records each run: clears + captures the actual driven path (breadcrumb), and
// accumulates tracking-error metrics between the moment the bridge reports
// "running" and when it reports "stopped". On finish it writes a RunRecord.
//
// Runs off the store's own updates (useStore.subscribe) so ROS's high pose/error
// rate never forces React re-renders here.
// ─────────────────────────────────────────────────────────────────────────────

const TRACE_MIN_DIST = 0.03; // m between recorded breadcrumb points

function pathLength(wps: Waypoint[]): number {
  let d = 0;
  for (let i = 1; i < wps.length; i++) {
    d += Math.hypot(wps[i].x - wps[i - 1].x, wps[i].y - wps[i - 1].y);
  }
  return d;
}

interface Active {
  startMs: number;
  terrainId: string;
  waypoints: Waypoint[];
  errSumSq: number;
  errCount: number;
  errMax: number;
  gains: RunGains | null;
  lastPose: { x: number; y: number } | null;
}

export function useRunRecorder() {
  useEffect(() => {
    let active: Active | null = null;
    let prevState = useStore.getState().status?.state ?? "idle";
    // seed the change-detectors so we don't double-count the current samples
    let lastErr: unknown = useStore.getState().stateError;
    let lastPose: unknown = useStore.getState().pose;

    const begin = () => {
      const st = useStore.getState();
      active = {
        startMs: Date.now(),
        terrainId: st.terrainId,
        waypoints: st.waypoints.map((w) => ({ ...w })),
        errSumSq: 0,
        errCount: 0,
        errMax: 0,
        gains: null,
        lastPose: null,
      };
      st.clearTrace();
      // best-effort gains snapshot (async; attaches when it resolves)
      const P = activeProfile.paramNodes;
      Promise.all([
        getParam(P.trajectory, "v_lin"),
        getParam(P.trajectory, "w_yaw"),
        getParam(P.controller, "P_x"),
        getParam(P.controller, "P_yaw"),
      ])
        .then(([v_lin, w_yaw, P_x, P_yaw]) => {
          if (active) active.gains = { v_lin, w_yaw, P_x, P_yaw };
        })
        .catch(() => {
          /* params optional */
        });
    };

    const finalize = (completed: boolean) => {
      if (!active) return;
      const rmse = active.errCount ? Math.sqrt(active.errSumSq / active.errCount) : 0;
      useStore.getState().addRun({
        id: `run_${active.startMs}`,
        timeMs: active.startMs,
        world: terrainById(active.terrainId).label,
        terrainId: active.terrainId,
        waypoints: active.waypoints.map((w) => ({ x: w.x, y: w.y, yaw: w.yaw })),
        waypointCount: active.waypoints.length,
        pathLength: pathLength(active.waypoints),
        rmse,
        maxError: active.errMax,
        durationSec: (Date.now() - active.startMs) / 1000,
        completed,
        gains: active.gains,
      });
      active = null;
    };

    const unsub = useStore.subscribe((s) => {
      // ── accumulate while a run is active ──────────────────────────────────
      if (active) {
        if (s.stateError && s.stateError !== lastErr) {
          lastErr = s.stateError;
          const e = Math.hypot(s.stateError.x, s.stateError.y);
          active.errSumSq += e * e;
          active.errCount += 1;
          if (e > active.errMax) active.errMax = e;
        }
        if (s.pose && s.pose !== lastPose) {
          lastPose = s.pose;
          const p = { x: s.pose.x, y: s.pose.y };
          const last = active.lastPose;
          if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= TRACE_MIN_DIST) {
            active.lastPose = p;
            useStore.getState().pushTrace(p);
          }
        }
      }

      // ── run lifecycle on state transitions ────────────────────────────────
      const state = s.status?.state ?? "idle";
      if (state !== prevState) {
        if (state === "running" && !active) begin();
        else if (state === "stopped") finalize((s.status?.progress ?? 0) >= 0.999);
        else if (state === "idle" && active) active = null; // reset discards the run
        prevState = state;
      }
    });

    return unsub;
  }, []);
}
