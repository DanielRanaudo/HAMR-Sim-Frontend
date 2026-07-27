import ROSLIB from "roslib";
import { ros } from "./connection";
import { quatToYaw } from "../geometry";
import type { Transform2D } from "../types";

// ─────────────────────────────────────────────────────────────────────────────
// Lightweight TF cache. Subscribes /tf + /tf_static and keeps the latest planar
// transform for each "parent>child" pair. Updated on every message (cheap); the
// app polls get() at a low rate so ROS's high /tf rate never drives re-renders.
// ─────────────────────────────────────────────────────────────────────────────

const cache = new Map<string, Transform2D>();
const key = (parent: string, child: string) => `${parent}>${child}`;

function ingest(msg: any) {
  for (const tf of msg.transforms ?? []) {
    const parent = (tf.header?.frame_id ?? "").replace(/^\//, "");
    const child = (tf.child_frame_id ?? "").replace(/^\//, "");
    const t = tf.transform;
    if (!t) continue;
    cache.set(key(parent, child), {
      x: t.translation.x,
      y: t.translation.y,
      yaw: quatToYaw(t.rotation),
    });
  }
}

let started = false;
function ensureStarted() {
  if (started) return;
  started = true;
  new ROSLIB.Topic({ ros, name: "/tf", messageType: "tf2_msgs/msg/TFMessage", throttle_rate: 50 }).subscribe(ingest);
  new ROSLIB.Topic({
    ros,
    name: "/tf_static",
    messageType: "tf2_msgs/msg/TFMessage",
    // static transforms are latched; subscribe reliably-latched
    latch: true,
  }).subscribe(ingest);
}

/** Latest transform for parent→child (frame names may include a leading slash). */
export function getTransform(parent: string, child: string): Transform2D | null {
  ensureStarted();
  return cache.get(key(parent.replace(/^\//, ""), child.replace(/^\//, ""))) ?? null;
}
