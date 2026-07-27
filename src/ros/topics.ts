import ROSLIB from "roslib";
import { ros } from "./connection";
import { activeProfile } from "./config";
import { quatToYaw, yawToQuat } from "../geometry";
import type { OccGrid, Pose2D, Waypoint, WebCommand, WebStatus } from "../types";

// ─────────────────────────────────────────────────────────────────────────────
// Typed wrappers around the connection contract (see the plan's contract table).
// Nothing else in the app constructs ROSLIB.Topic directly.
// ─────────────────────────────────────────────────────────────────────────────

const T = activeProfile.topics;

// ── helpers ──────────────────────────────────────────────────────────────────
function nowStamp() {
  const ms = Date.now();
  return { sec: Math.floor(ms / 1000), nanosec: Math.floor((ms % 1000) * 1e6) };
}

// ── ROS → Web subscriptions ─────────────────────────────────────────────────

/** Robot pose from odometry (nav_msgs/Odometry). */
export function subscribeOdom(cb: (p: Pose2D) => void): () => void {
  const topic = new ROSLIB.Topic({
    ros,
    name: T.odom,
    messageType: "nav_msgs/msg/Odometry",
    throttle_rate: 50, // ~20 Hz to the browser
    queue_size: 1,
  });
  topic.subscribe((msg: any) => {
    const p = msg.pose.pose;
    cb({ x: p.position.x, y: p.position.y, yaw: quatToYaw(p.orientation) });
  });
  return () => topic.unsubscribe();
}

/** Live setpoint the controller chases (hamr_interfaces/ReferenceTraj). */
export function subscribeReference(cb: (p: Pose2D) => void): () => void {
  const topic = new ROSLIB.Topic({
    ros,
    name: T.referenceTrajectory,
    messageType: "hamr_interfaces/msg/ReferenceTraj",
    throttle_rate: 50,
    queue_size: 1,
  });
  topic.subscribe((msg: any) => cb({ x: msg.x, y: msg.y, yaw: msg.yaw }));
  return () => topic.unsubscribe();
}

/** Tracking error (hamr_interfaces/StateError). */
export function subscribeStateError(cb: (e: { x: number; y: number; yaw: number }) => void): () => void {
  const topic = new ROSLIB.Topic({
    ros,
    name: T.stateError,
    messageType: "hamr_interfaces/msg/StateError",
    throttle_rate: 100,
    queue_size: 1,
  });
  topic.subscribe((msg: any) => cb({ x: msg.err_x, y: msg.err_y, yaw: msg.err_yaw }));
  return () => topic.unsubscribe();
}

/** Playback status JSON published by the web bridge (std_msgs/String). */
export function subscribeStatus(cb: (s: WebStatus) => void): () => void {
  const topic = new ROSLIB.Topic({
    ros,
    name: T.webStatus,
    messageType: "std_msgs/msg/String",
    queue_size: 1,
  });
  topic.subscribe((msg: any) => {
    try {
      cb(JSON.parse(msg.data) as WebStatus);
    } catch {
      /* ignore malformed status */
    }
  });
  return () => topic.unsubscribe();
}

/** Decode an OccupancyGrid `data` field, which rosbridge may deliver either as a
 *  plain number array or as a base64 string. Returns signed int8 values. */
function decodeGridData(data: unknown): Int8Array {
  if (typeof data === "string") {
    const bin = atob(data);
    const out = new Int8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      const v = bin.charCodeAt(i);
      out[i] = v > 127 ? v - 256 : v;
    }
    return out;
  }
  return Int8Array.from((data as number[]) ?? []);
}

/** Occupancy grid for the obstacle map layer (nav_msgs/OccupancyGrid). */
export function subscribeOccupancyGrid(cb: (g: OccGrid) => void): () => void {
  const topic = new ROSLIB.Topic({
    ros,
    name: T.map,
    messageType: "nav_msgs/msg/OccupancyGrid",
    throttle_rate: 1000, // SLAM map updates slowly; 1 Hz is plenty
    queue_size: 1,
  });
  topic.subscribe((msg: any) => {
    const info = msg.info;
    const o = info.origin;
    cb({
      width: info.width,
      height: info.height,
      resolution: info.resolution,
      origin: { x: o.position.x, y: o.position.y, yaw: quatToYaw(o.orientation) },
      data: decodeGridData(msg.data),
      frameId: (msg.header?.frame_id ?? "map").replace(/^\//, ""),
    });
  });
  return () => topic.unsubscribe();
}

// ── Web → ROS publications ───────────────────────────────────────────────────

const waypointsPub = new ROSLIB.Topic({
  ros,
  name: T.webWaypoints,
  messageType: "nav_msgs/msg/Path",
  latch: true,
});

const commandPub = new ROSLIB.Topic({
  ros,
  name: T.webCommand,
  messageType: "std_msgs/msg/String",
});

/** Send the edited waypoint list to the bridge as a nav_msgs/Path. */
export function publishWaypoints(waypoints: Waypoint[]): void {
  const stamp = nowStamp();
  const header = { stamp, frame_id: activeProfile.frameId };
  const message = new ROSLIB.Message({
    header,
    poses: waypoints.map((w) => ({
      header,
      pose: {
        position: { x: w.x, y: w.y, z: 0 },
        orientation: yawToQuat(w.yaw),
      },
    })),
  });
  waypointsPub.publish(message);
}

/** Send a playback command (go/stop/pause/resume/reset). */
export function publishCommand(command: WebCommand): void {
  commandPub.publish(new ROSLIB.Message({ data: command }));
}

// ── Live parameter tuning ─────────────────────────────────────────────────────
// Uses each node's built-in parameter services (rcl_interfaces), which every ROS 2
// node exposes with stable type names — more robust than rosapi across versions.

const PARAMETER_DOUBLE = 3; // rcl_interfaces/ParameterType
const PARAMETER_INTEGER = 2;

/** Set a numeric ROS parameter on a node, e.g. v_lin on the bridge. */
export function setParam(nodeName: string, paramName: string, value: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const service = new ROSLIB.Service({
      ros,
      name: `${nodeName}/set_parameters`,
      serviceType: "rcl_interfaces/srv/SetParameters",
    });
    const req = new ROSLIB.ServiceRequest({
      parameters: [
        {
          name: paramName,
          value: {
            type: PARAMETER_DOUBLE,
            bool_value: false,
            integer_value: 0,
            double_value: value,
            string_value: "",
            byte_array_value: [],
            bool_array_value: [],
            integer_array_value: [],
            double_array_value: [],
            string_array_value: [],
          },
        },
      ],
    });
    service.callService(
      req,
      (res: any) => {
        const r = res?.results?.[0];
        if (!r || r.successful !== false) resolve();
        else reject(new Error(r.reason || "set_parameters rejected"));
      },
      (err: string) => reject(new Error(err)),
    );
  });
}

/** Read a numeric ROS parameter back (used to populate the tuning panel). */
export function getParam(nodeName: string, paramName: string): Promise<number | null> {
  return new Promise((resolve) => {
    const service = new ROSLIB.Service({
      ros,
      name: `${nodeName}/get_parameters`,
      serviceType: "rcl_interfaces/srv/GetParameters",
    });
    const req = new ROSLIB.ServiceRequest({ names: [paramName] });
    service.callService(
      req,
      (res: any) => {
        const v = res?.values?.[0];
        if (v?.type === PARAMETER_DOUBLE) resolve(v.double_value);
        else if (v?.type === PARAMETER_INTEGER) resolve(v.integer_value);
        else resolve(null);
      },
      () => resolve(null),
    );
  });
}
