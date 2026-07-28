# HAMR Console

A browser-based control console for the **HAMR / COMPA holonomic robot** — draw a waypoint
path on a live map, press **Go**, and watch the robot drive it in Gazebo (or on hardware),
with live telemetry and on-the-fly parameter tuning.

The console is a static React app. It talks to the robot entirely over a WebSocket
(`rosbridge`), so the website and the ROS stack stay decoupled.

```
┌──────────────────────┐      ws://<host>:9090      ┌──────────────────────────────────┐
│  hamr_console        │ ◀───────────────────────▶  │  hamr_control (ROS 2 Jazzy)      │
│  React + Vite        │        rosbridge JSON      │  rosbridge_server                │
│  roslibjs + zustand  │                            │  hamr_web_bridge/web_bridge_node │
│  (this repo)         │                            │  hamr_controller · Gazebo · SLAM │
└──────────────────────┘                            └──────────────────────────────────┘
```

The ROS side lives in [`hamr_control`](https://github.com/kaifanyu/hamr_control) — robot
description, PID controller, Gazebo worlds, and the `hamr_web_bridge` package this site
drives.

---

## Features

- **Map editor** — click to add waypoints, drag to move, scroll to zoom, drag to pan
  (`odom` frame, meters).
- **Waypoint table** — exact `x` / `y` / `yaw` entry, reordering, JSON import/export.
- **Playback** — Send / Go / Stop / Pause / Reset with live state and progress.
- **Telemetry** — pose, the setpoint the controller chases, and tracking error. Two arrows
  show base heading vs. turret aim, so the holonomic decoupling is visible.
- **Live SLAM overlay** — the RTAB-Map occupancy grid drawn under your path; waypoints and
  legs that cross an obstacle turn red.
- **Terrain preview** — ground-truth world geometry shown before the robot has mapped it.
- **Run log** — every run recorded with RMSE, max error, duration, and the gains in effect.
  Exportable as JSON.
- **Live tuning** — sliders write `v_lin`, `w_yaw`, and PID gains into the running nodes.
  No relaunch.

Paths, run log, and terrain choice persist in `localStorage`; the WebSocket auto-reconnects.

---

## Prerequisites

**Robot / sim machine** (runs the `hamr_control` workspace):

| Requirement | Notes |
|---|---|
| Ubuntu 24.04 + **ROS 2 Jazzy** | `ros-jazzy-desktop` |
| **Gazebo (gz sim) + ros_gz** | ships with `ros-jazzy-desktop` |
| **RTAB-Map ROS** | `ros-jazzy-rtabmap-ros` — for the VSLAM launch |
| **rosbridge suite** | `ros-jazzy-rosbridge-suite` — the WebSocket the browser connects to |
| Built `hamr_control` workspace | including `hamr_interfaces`, `reference_trajectory`, `hamr_bringup`, and **`hamr_web_bridge`** |

**Machine serving this website:** Node.js ≥ 18 and npm (Ubuntu 24.04's `nodejs` package is
new enough). Usually the same machine as above.

### ⚠️ NVIDIA-laptop machines: one-time GPU fix (prevents a full-system crash)

On the hybrid-graphics laptops (AMD iGPU + NVIDIA dGPU — e.g. the Razer Blade),
**the whole desktop crashes when you stop the sim.** This is a driver/power-management
bug, not a bug in the console or the ROS stack, so it lives here as a machine prerequisite.

Running the VSLAM sim loads the discrete NVIDIA GPU hard (Gazebo + RTAB-Map + the RGB-D
depth camera). When the sim **stops** and the GPU goes idle, the driver attempts an
**RTD3 runtime-suspend** that fails on the 595.x module, hanging the display engine:

```
NVRM: _kperfSendPostPowerStateCallback: Error getting Aux Power State:0x62
NVRM: RmCheckForGcxSupportOnCurrentState: Failed to get GCx pre-requisite
nvidia-modeset: ERROR: GPU:0: Error while waiting for GPU progress ...   ← display hangs
```

The fix is to stop the dGPU from ever attempting that suspend. Run **once per machine**:

```bash
# 1. Immediate (takes effect now, no reboot) — stop the dGPU runtime-suspending.
GPU=$(lspci -D | awk '/NVIDIA/ && (/VGA/ || /3D/) {print $1; exit}')
echo on | sudo tee "/sys/bus/pci/devices/$GPU/power/control"

# 2. Permanent — disable RTD3 dynamic power management at the driver level.
echo 'options nvidia NVreg_DynamicPowerManagement=0x00' \
  | sudo tee /etc/modprobe.d/nvidia-power-fix.conf
sudo update-initramfs -u        # then reboot when convenient
```

Verify: `cat /sys/bus/pci/devices/$GPU/power/control` prints `on`; after a reboot,
`cat /sys/module/nvidia/parameters/DynamicPowerManagement` prints `0`.

Tradeoff: the dGPU no longer auto-suspends when idle, so idle power/heat is slightly
higher — the right trade on a plugged-in dev machine. To undo:
`sudo rm /etc/modprobe.d/nvidia-power-fix.conf && sudo update-initramfs -u` (then reboot).

---

## Installation

**ROS side** (once):

```bash
sudo apt update
sudo apt install ros-jazzy-rosbridge-suite ros-jazzy-rtabmap-ros

cd ~/Documents/hamr_control
source /opt/ros/jazzy/setup.bash
colcon build --symlink-install
source install/setup.bash
```

`hamr_web_bridge` imports `WaypointTraj` from `reference_trajectory`, so build the whole
workspace (or at least those two packages).

**Web side** (once):

```bash
sudo apt install nodejs npm       # skip if `node --version` already prints ≥ 18

git clone https://github.com/DanielRanaudo/HAMR-Sim-Frontend.git hamr_console
cd hamr_console
npm install
```

---

## Running it

**Terminal A — ROS:**

```bash
cd ~/Documents/hamr_control
source install/setup.bash
ros2 launch hamr_bringup hamr_web.launch.xml
```

That one launch file starts Gazebo (headless — the console is your viewport), RTAB-Map
visual odometry + SLAM, the PID controller, `web_bridge_node`, and rosbridge on port 9090.

| Arg | Default | Meaning |
|---|---|---|
| `gui` | `false` | `true` also opens the Gazebo window and RViz |
| `ws_port` | `9090` | rosbridge WebSocket port |
| `odom_topic` | `/hamr/odom` | pose source the bridge parks on for Stop/Pause |

**Terminal B — website:**

```bash
cd ~/Documents/hamr_console
npm run dev
```

Open **<http://localhost:5173>**. The status dot turns green and the robot appears.

### Try it

1. Click empty map space to add waypoints (or type exact values in the table).
2. **Send waypoints to robot** → **▶ Go**. The robot drives; a breadcrumb trails behind it.
3. Drag the **Linear speed** slider mid-run — the trajectory rebuilds live.
4. **■ Stop** parks it, and a row lands in the Run Log with RMSE and max error.

### npm scripts

| Command | What it does |
|---|---|
| `npm run dev` | dev server on `0.0.0.0:5173` |
| `npm run build` | type-check + static bundle into `dist/` |
| `npm run preview` | serve the built `dist/` on :4173 |

---

## Commands

| Button | Effect |
|---|---|
| **Send waypoints to robot** | publishes the path to `/web/waypoints`; resets the bridge to `idle` |
| **Go** | starts the trajectory (sends any unsent edits first). Needs ≥ 2 waypoints |
| **Stop** | *soft* stop — freezes the setpoint at the current pose so the PID settles it |
| **Pause / Resume** | freezes the trajectory clock and continues from the same point |
| **Reset** | back to `idle`, holds position, discards the in-progress run |

Bridge states: `idle → running → (paused) → stopped`.

---

## Configuration

Connection settings live in one file: [`src/ros/config.ts`](src/ros/config.ts).

| Profile | odom topic | map topic | Use for |
|---|---|---|---|
| `sim` (default) | `/hamr/odom` | `/rtabmap/map` | Gazebo |
| `hardware` | `HAMR_base/odom` | `/map` | real robot (Vicon odom) |

Override at runtime with URL query params — no rebuild:

```
?ws=ws://192.168.1.50:9090          # robot on another host
?profile=hardware                    # hardware topic profile
?profile=hardware&ws=ws://<ip>:9090  # both
```

With no `?ws=`, the console connects to `ws://<page-host>:9090`, so serving the site from
the robot itself needs no configuration.

---

## The connection contract

The complete interface between this site and ROS — declared in
[`src/ros/topics.ts`](src/ros/topics.ts), mirrored by `hamr_web_bridge`.

| Dir | Topic | Type |
|---|---|---|
| Web → ROS | `/web/waypoints` | `nav_msgs/Path` (latched, `odom` frame) |
| Web → ROS | `/web/command` | `std_msgs/String` — `go` \| `stop` \| `pause` \| `resume` \| `reset` |
| ROS → Web | `/web/status` | `std_msgs/String` JSON — `{state, current_waypoint, total_waypoints, progress}` |
| ROS → Web | `/hamr/odom` | `nav_msgs/Odometry` |
| ROS → Web | `/reference_trajectory` | `hamr_interfaces/ReferenceTraj` |
| ROS → Web | `/state_error` | `hamr_interfaces/StateError` |
| ROS → Web | `/rtabmap/map` | `nav_msgs/OccupancyGrid` |
| ROS → Web | `/tf`, `/tf_static` | `tf2_msgs/TFMessage` |

Live tuning uses each node's standard `get_parameters` / `set_parameters` services:

| Slider | Node | Param | Range |
|---|---|---|---|
| Linear speed | `/web_bridge_node` | `v_lin` | 0.05 – 1.0 m/s |
| Yaw rate | `/web_bridge_node` | `w_yaw` | 0.1 – 2.0 rad/s |
| PID · P_x | `/hamr_controller_node` | `P_x` | 0 – 10 |
| PID · P_yaw | `/hamr_controller_node` | `P_yaw` | 0 – 20 |

Both nodes apply parameter changes without a relaunch, including mid-run.

---

## Path files

Exported/imported as JSON (`yaw` in radians); a bare `[{x, y, yaw}, ...]` array also imports.

```json
{
  "name": "path",
  "frame": "odom",
  "waypoints": [
    { "x": 0,   "y": 0, "yaw": 0 },
    { "x": 0,   "y": 3, "yaw": 1.5708 },
    { "x": 1.5, "y": 3, "yaw": 0 }
  ]
}
```

---

## Deploying the built site

```bash
npm run build
python3 -m http.server 8080 --directory dist
# browse to http://<robot-ip>:8080 — rosbridge is auto-derived as ws://<robot-ip>:9090
```

**Security:** rosbridge is unauthenticated — anyone who can reach port 9090 can drive the
robot. Keep it on localhost or a trusted LAN, don't port-forward it, and use an SSH tunnel
for remote access (`ssh -L 9090:localhost:9090 -L 5173:localhost:5173 user@robot`). A page
served over HTTPS can't open a plain `ws://` socket, so serve the console over HTTP.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Status dot red | rosbridge isn't up or isn't reachable. `ros2 node list \| grep rosbridge`, then `ss -ltn \| grep 9090`. Remote host → add `?ws=ws://<ip>:9090`. |
| Connected, no robot | nothing on the odom topic. `ros2 topic hz /hamr/odom`. On hardware, use `?profile=hardware`. |
| No map overlay | RTAB-Map hasn't built a grid yet — drive a bit. Otherwise check the topic name against `config.ts`. |
| Map offset from the path | `map→odom` TF missing; visual odometry lost tracking. `ros2 run tf2_ros tf2_echo map odom`. |
| Tuning sliders stuck on "—" | target node not running. `ros2 param list /web_bridge_node`. |
| Robot moves before you press Go | you launched `hamr_vslam.launch.xml` directly, which auto-starts the demo trajectory node and fights the bridge for `/reference_trajectory`. Use `hamr_web.launch.xml`. |
| **Whole computer freezes when you stop the sim** | NVIDIA dGPU RTD3 bug — apply the [one-time GPU fix](#️-nvidia-laptop-machines-one-time-gpu-fix-prevents-a-full-system-crash). |
| Gazebo crashes with a depth-camera error | depth sensors crash on heightmap visuals; use the mesh-terrain world (`2.5D_maze_vslam.sdf`, already the default). |
| `vite: not found` | `npm install` wasn't run, or Node < 18. |
| Waypoints reappear after clearing | they're autosaved in `localStorage` — use the trash button in the Waypoints panel. |

---

## Limitations

- **Stop is a soft stop** — it freezes the setpoint and lets the PID settle the robot.
  There is no instant motor cutoff; don't rely on it as a safety device.
- **No authentication** — see the security note above.
- **No obstacle avoidance** — legs run straight between waypoints; the red highlighting is
  a warning, not a block.
- Terrain preview is cosmetic and must be matched to the launched world by hand.
- Waypoints are planar (`x`, `y`, `yaw`); the run log lives in the browser, so export it
  before clearing site data.
