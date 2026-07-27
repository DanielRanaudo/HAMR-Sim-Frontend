// ─────────────────────────────────────────────────────────────────────────────
// Connection + topic configuration.
//
// This file is the ONE place that knows about topic names and the rosbridge URL.
// Switching between the Gazebo sim and the real robot is a matter of changing
// ACTIVE_PROFILE (or the ?profile=hardware URL query param) — no other code
// changes. This is exactly how "hardware plugs in later" from the plan.
// ─────────────────────────────────────────────────────────────────────────────

export interface TopicProfile {
  /** Human label shown in the UI. */
  label: string;
  /** rosbridge websocket URL. */
  rosbridgeUrl: string;
  topics: {
    /** Robot pose (nav_msgs/Odometry). */
    odom: string;
    /** Live setpoint the controller chases (hamr_interfaces/ReferenceTraj). */
    referenceTrajectory: string;
    /** Tracking error (hamr_interfaces/StateError). */
    stateError: string;
    /** Latched path published by the bridge (nav_msgs/Path). */
    waypointsPath: string;
    /** Web → ROS: edited path (nav_msgs/Path). */
    webWaypoints: string;
    /** Web → ROS: go/stop/pause/... (std_msgs/String). */
    webCommand: string;
    /** ROS → Web: playback status JSON (std_msgs/String). */
    webStatus: string;
    /** Optional occupancy grid for the map background (nav_msgs/OccupancyGrid). */
    map: string;
  };
  /** The frame all waypoints/poses live in. */
  frameId: string;
  /** TF frame names used by the map overlay + turret arrow. */
  frames: {
    map: string; // occupancy grid frame (parent of odom in SLAM)
    odom: string;
    turretParent: string; // e.g. base_link
    turretChild: string; // e.g. turret_link
  };
  /** ROS parameter node names used by the live-tuning panel. */
  paramNodes: {
    trajectory: string; // holds v_lin, w_yaw
    controller: string; // holds PID gains
  };
}

// Default rosbridge URL: same host that serves the page, port 9090.
// Override with ?ws=ws://192.168.1.50:9090 in the URL when the robot is remote.
const defaultWsUrl = (): string => {
  const host = typeof window !== "undefined" ? window.location.hostname : "localhost";
  return `ws://${host || "localhost"}:9090`;
};

const PROFILES: Record<string, TopicProfile> = {
  sim: {
    label: "Simulation (Gazebo)",
    rosbridgeUrl: defaultWsUrl(),
    topics: {
      odom: "/hamr/odom",
      referenceTrajectory: "/reference_trajectory",
      stateError: "/state_error",
      waypointsPath: "/waypoints_path",
      webWaypoints: "/web/waypoints",
      webCommand: "/web/command",
      webStatus: "/web/status",
      map: "/rtabmap/map",
    },
    frameId: "odom",
    frames: { map: "map", odom: "odom", turretParent: "base_link", turretChild: "turret_link" },
    paramNodes: {
      trajectory: "/web_bridge_node",
      controller: "/hamr_controller_node",
    },
  },

  // Real robot: Vicon-fed odom, foxglove/rosbridge on the Pi. Point ?ws= at the Pi.
  hardware: {
    label: "Hardware (HAMR)",
    rosbridgeUrl: defaultWsUrl(),
    topics: {
      odom: "HAMR_base/odom",
      referenceTrajectory: "/reference_trajectory",
      stateError: "/state_error",
      waypointsPath: "/waypoints_path",
      webWaypoints: "/web/waypoints",
      webCommand: "/web/command",
      webStatus: "/web/status",
      map: "/map",
    },
    frameId: "odom",
    frames: { map: "map", odom: "odom", turretParent: "base_link", turretChild: "turret_link" },
    paramNodes: {
      trajectory: "/web_bridge_node",
      controller: "/hamr_controller_node",
    },
  },
};

function readQuery(key: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(key);
}

/** Active profile, chosen by ?profile= (default "sim"). */
export const activeProfile: TopicProfile = (() => {
  const name = readQuery("profile") ?? "sim";
  const profile = PROFILES[name] ?? PROFILES.sim;
  // Allow ?ws= to override the websocket URL without touching this file.
  const wsOverride = readQuery("ws");
  return wsOverride ? { ...profile, rosbridgeUrl: wsOverride } : profile;
})();

export const profileNames = Object.keys(PROFILES);
