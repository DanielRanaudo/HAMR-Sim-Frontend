# HAMR Console

A browser-based control console for the **HAMR / COMPA holonomic robot** — draw a waypoint
path on a live map, press **Go**, and watch the robot drive it in Gazebo (or on hardware),
with live telemetry, tracking-error metrics, and on-the-fly parameter tuning.

The console is a static React app. It never links against ROS: it talks to the robot
entirely over a WebSocket (`rosbridge`) through a small, fixed set of topics and services
— the **connection contract**. That keeps the website and the robot stack decoupled and
independently deployable.

```
┌──────────────────────┐      ws://<host>:9090      ┌──────────────────────────────────┐
│  hamr_console        │ ◀───────────────────────▶  │  hamr_control (ROS 2 Jazzy)      │
│  React + Vite        │        rosbridge JSON      │  rosbridge_server                │
│  roslibjs + zustand  │                            │  hamr_web_bridge/web_bridge_node │
│  (this repo)         │                            │  hamr_controller · Gazebo · SLAM │
└──────────────────────┘                            └──────────────────────────────────┘
```

| Repo | What it holds |
|---|---|
| [`hamr_console`](https://github.com/DanielRanaudo/HAMR-Sim-Frontend) (this repo) | the website |
| [`hamr_control`](https://github.com/kaifanyu/hamr_control) | ROS 2 workspace: robot description, controller, trajectory generator, Gazebo worlds, and the `hamr_web_bridge` package this site drives |

---

## Table of contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Running it](#running-it)
- [Using the console](#using-the-console)
- [Configuration](#configuration)
- [The connection contract](#the-connection-contract)
- [Live-tunable parameters](#live-tunable-parameters)
- [File formats](#file-formats)
- [Project layout](#project-layout)
- [Production build & LAN deployment](#production-build--lan-deployment)
- [Troubleshooting](#troubleshooting)
- [Limitations & notes](#limitations--notes)

---

## Features

- **Interactive map editor** — click to drop waypoints, drag to move them, scroll to zoom,
  drag the background to pan. Coordinates are in the robot's `odom` frame (meters, ROS
  convention: x right, y up).
- **Waypoint table** — exact numeric `x` / `y` / `yaw` entry, reordering, delete, and
  JSON import/export of paths.
- **Playback control** — Send / **Go** / **Stop** / **Pause–Resume** / **Reset**, with a
  live state chip and per-waypoint progress bar.
- **Live telemetry** — robot pose, the setpoint the controller is chasing, and
  position/yaw tracking error, streamed at ~20 Hz (throttled server-side by rosbridge).
- **Two heading arrows** — dim arrow = base heading, bright arrow = turret aim (read from
  the `base_link → turret_link` TF), so you can see the holonomic decoupling directly.
- **Live SLAM overlay** — the RTAB-Map occupancy grid is rasterized into the map,
  transformed through `map → odom` from `/tf` so it lines up with your path.
- **Obstacle validity checking** — waypoints sitting in an occupied cell, and path legs
  crossing one, are highlighted red and counted in a warning before you press Go.
- **Terrain preview** — ground-truth world geometry (maze heightmap, cones & cubes) drawn
  under the live scan so the map isn't blank before the robot has explored.
- **Run log** — every Go→finish cycle is recorded with RMSE, max error, duration,
  path length, completion flag, and a snapshot of the gains in effect. Exportable as JSON;
  any past run's path can be loaded back into the editor.
- **Live tuning** — sliders write `v_lin`, `w_yaw`, and PID gains straight into the running
  ROS nodes via their `set_parameters` services. No relaunch.
- **Autosave** — the edited path, terrain choice, and run log persist in `localStorage`
  across refreshes.
- **Auto-reconnect** — the WebSocket retries every 2 s; commands are disabled while down.

---

## Prerequisites

### A. Robot / simulation machine (runs the `hamr_control` workspace)

| Requirement | Notes |
|---|---|
| Ubuntu 24.04 | matches ROS 2 Jazzy |
| **ROS 2 Jazzy** | `ros-jazzy-desktop` |
| **Gazebo (gz sim) + ros_gz** | `ros_gz_sim`, `ros_gz_bridge` — ships with `ros-jazzy-desktop`, else install explicitly |
| **RTAB-Map ROS** | `rtabmap_odom`, `rtabmap_slam` — only needed for the VSLAM launch |
| **rosbridge suite** | `ros-jazzy-rosbridge-suite` — provides `rosbridge_server` (WebSocket) and `rosapi` |
| Built `hamr_control` workspace | including `hamr_interfaces`, `hamr_description`, `hamr_bringup`, `hamr_control`, `reference_trajectory`, **`hamr_web_bridge`** |

#### ⚠️ NVIDIA-laptop machines: one-time GPU fix (prevents a full-system crash)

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

### B. Machine that serves this website

| Requirement | Notes |
|---|---|
| **Node.js ≥ 18** | Ubuntu 24.04's `nodejs` package (18.19) is sufficient; Vite 5 also accepts ≥ 20 |
| **npm ≥ 9** | ships with the above |

The two can be the same machine (the usual case: everything on the sim box, browser on
`localhost`) or different machines on the same LAN.

---

## Installation

### 1. ROS side (once)

```bash
# rosbridge — the WebSocket the browser connects to
sudo apt update
sudo apt install ros-jazzy-rosbridge-suite

# RTAB-Map, if not already present (needed by the VSLAM launch)
sudo apt install ros-jazzy-rtabmap-ros

# build the workspace (or at minimum the web bridge + its deps)
cd ~/Documents/hamr_control
source /opt/ros/jazzy/setup.bash
colcon build --symlink-install
source install/setup.bash
```

Building just the bridge, if the rest of the workspace is already built:

```bash
colcon build --packages-select hamr_web_bridge
source install/setup.bash
```

> `hamr_web_bridge` imports `WaypointTraj` from the existing `reference_trajectory`
> package, so that package must be built and sourced too.

### 2. Web side (once)

```bash
# Node 18+ (skip if already installed — check with `node --version`)
sudo apt install nodejs npm
# or, for a newer Node: https://github.com/nvm-sh/nvm

git clone https://github.com/DanielRanaudo/HAMR-Sim-Frontend.git hamr_console
cd hamr_console
npm install
```

`npm install` pulls exactly four runtime deps — `react`, `react-dom`, `roslib`, `zustand` —
plus TypeScript/Vite tooling. Nothing is fetched at runtime, so the built site works
fully offline.

---

## Running it

### Terminal A — the ROS side

```bash
cd ~/Documents/hamr_control
source install/setup.bash
ros2 launch hamr_bringup hamr_web.launch.xml
```

This one launch file brings up **everything** the console needs:

- Gazebo with the `2.5D_maze_vslam.sdf` world (**headless by default** — the console is
  your viewport)
- `robot_state_publisher` + the `ros_gz` parameter bridge
- RTAB-Map `rgbd_odometry` (visual odometry) and `rtabmap` (SLAM / occupancy grid)
- `hamr_controller` (Jacobian PID) with `hamr_pid_params.yaml`
- **`web_bridge_node`** — the web-facing trajectory owner (replaces the auto-starting
  `waypoint_traj_simple` demo node)
- **`rosbridge_websocket`** on port **9090** (plus `rosapi`)

Launch arguments:

| Arg | Default | Meaning |
|---|---|---|
| `gui` | `false` | `true` also opens the Gazebo 3D window and RViz |
| `ws_port` | `9090` | rosbridge WebSocket port |
| `odom_topic` | `/hamr/odom` | pose source the bridge parks on for Stop/Pause |
| `use_sim_time` | `true` | sim clock |

```bash
# example: with the Gazebo window and RViz open too
ros2 launch hamr_bringup hamr_web.launch.xml gui:=true
```

<details>
<summary>Running the pieces manually (no bringup launch)</summary>

```bash
# rosbridge only
ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=9090

# web bridge only — against anything already publishing odom
ros2 run hamr_web_bridge web_bridge_node --ros-args -p odom_topic:=/hamr/odom
```
</details>

### Terminal B — the website

```bash
cd ~/Documents/hamr_console
npm run dev
```

Open **<http://localhost:5173>**. The status dot turns green and the live pose appears.

The dev server binds `0.0.0.0`, so from another machine on the LAN:

```
http://<sim-machine-ip>:5173/?ws=ws://<sim-machine-ip>:9090
```

### npm scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with HMR on `0.0.0.0:5173` |
| `npm run build` | type-checks (`tsc`) then builds a static bundle into `dist/` |
| `npm run preview` | serves the built `dist/` locally (port 4173) |

### 60-second smoke test

1. Launch the ROS side, `npm run dev`, open the page — connection dot **green**.
2. The default demo path is already loaded. Click empty map space to add a waypoint.
3. **Send waypoints to robot** → **▶ Go**. The robot drives; progress bar advances; a
   breadcrumb of the actual path trails behind it.
4. Drag the **Linear speed** slider mid-run — the trajectory rebuilds live.
5. **■ Stop** parks it. A row appears in the Run Log with RMSE and max error.

---

## Using the console

### Map

| Gesture | Result |
|---|---|
| Click empty space | append a waypoint there |
| Drag a waypoint | move it (updates the table live) |
| Scroll wheel | zoom (8–200 px/m) |
| Drag background | pan |
| Toolbar `+` / `−` | zoom |
| Toolbar target icon | recenter on the robot |
| Toolbar fit icon | reset zoom/pan to default |

Layers, bottom to top: terrain ground truth → live occupancy grid → meter grid → planned
path → actual driven path → waypoints → setpoint ring → base arrow → turret arrow.
The cursor's world coordinate is shown live in the bottom-right readout.

### Commands

| Button | Effect |
|---|---|
| **Send waypoints to robot** | publishes the path to `/web/waypoints` (latched); resets the bridge to `idle` |
| **Go** | starts streaming the reference trajectory. If there are unsent edits (orange dot), it sends them first, then starts 150 ms later |
| **Stop** | *soft* stop — freezes the setpoint at the robot's current pose so the PID settles it to a halt |
| **Pause / Resume** | freezes the clock; resume continues from the same point in the trajectory |
| **Reset** | back to `idle`, holds position, discards the in-progress run |

Bridge states: `idle → running → (paused) → stopped`. **Go** needs at least 2 waypoints.

### Run log

A run starts when the bridge reports `running` and ends at `stopped`. Recorded per run:
RMSE and max position error (from `/state_error`), duration, waypoint count, planned path
length, terrain, whether it completed (progress ≥ 99.9 %), and a snapshot of `v_lin`,
`w_yaw`, `P_x`, `P_yaw`. Hover a row for the details; the ↑ button loads that run's path
back into the editor. Up to 100 runs are kept in `localStorage`.

### Terrain preview

Selecting a world in the **Terrain Preview** panel draws its ground truth under the live
scan — `maze` renders the 60 × 60 m heightmap image, `cones_cubes` renders the obstacle
column from `cones_and_cubes_world.sdf`. This is a *display* setting only; it does not
change what Gazebo is running. Pick the world you actually launched.

---

## Configuration

Everything connection-related lives in one file: [`src/ros/config.ts`](src/ros/config.ts).
Two profiles ship by default.

| Profile | odom topic | map topic | Use for |
|---|---|---|---|
| `sim` (default) | `/hamr/odom` | `/rtabmap/map` | Gazebo |
| `hardware` | `HAMR_base/odom` | `/map` | real robot (Vicon-fed odom) |

Both can be overridden at runtime via URL query params — no rebuild needed:

| Goal | URL |
|---|---|
| Robot on another host | `http://localhost:5173/?ws=ws://192.168.1.50:9090` |
| Hardware topic profile | `http://localhost:5173/?profile=hardware` |
| Both | `http://localhost:5173/?profile=hardware&ws=ws://192.168.1.50:9090` |

With no `?ws=`, the console connects to `ws://<page-host>:9090` — so serving the built
site from the robot itself needs no configuration at all.

Other places worth editing:

| To change | Edit |
|---|---|
| topic names, TF frame names, param node names | `src/ros/config.ts` |
| which sliders appear in Live Tuning + their ranges | `PARAMS` in `src/components/ParamsPanel.tsx` |
| terrain previews / world geometry | `src/terrains.ts` (+ images in `public/terrain/`) |
| default path shown on first load | `defaultWaypoints` in `src/store/useStore.ts` |
| occupancy threshold for the "crosses an obstacle" check | `OCC_THRESHOLD` in `src/useValidity.ts` |

---

## The connection contract

The complete interface between this site and ROS. Declared in
[`src/ros/topics.ts`](src/ros/topics.ts) and mirrored by `hamr_web_bridge` on the ROS side.
Nothing else crosses the boundary.

### Topics

| Dir | Topic | Type | Notes |
|---|---|---|---|
| Web → ROS | `/web/waypoints` | `nav_msgs/Path` | edited path, `odom` frame, latched. A new path forces the bridge to `idle` |
| Web → ROS | `/web/command` | `std_msgs/String` | `go` \| `stop` \| `pause` \| `resume` \| `reset` |
| ROS → Web | `/web/status` | `std_msgs/String` (JSON) | `{state, current_waypoint, total_waypoints, progress}` @ 10 Hz |
| ROS → Web | `/hamr/odom` | `nav_msgs/Odometry` | robot pose (throttled to ~20 Hz) |
| ROS → Web | `/reference_trajectory` | `hamr_interfaces/ReferenceTraj` | the setpoint the controller chases |
| ROS → Web | `/state_error` | `hamr_interfaces/StateError` | tracking error (~10 Hz) |
| ROS → Web | `/rtabmap/map` | `nav_msgs/OccupancyGrid` | SLAM map (throttled to 1 Hz) |
| ROS → Web | `/tf`, `/tf_static` | `tf2_msgs/TFMessage` | for `map→odom` and `base_link→turret_link` |

The bridge also publishes `/waypoints_path` (latched `nav_msgs/Path`) and `/traj_viz`
(`visualization_msgs/MarkerArray`) for RViz/Foxglove — the console doesn't consume them.

### Services

| Service | Type | Used for |
|---|---|---|
| `<node>/get_parameters` | `rcl_interfaces/srv/GetParameters` | populating the tuning sliders |
| `<node>/set_parameters` | `rcl_interfaces/srv/SetParameters` | live tuning |

Standard per-node parameter services are used rather than `rosapi`, since their type names
are stable across ROS 2 releases.

---

## Live-tunable parameters

| Slider | Node | Param | Range | Effect |
|---|---|---|---|---|
| Linear speed | `/web_bridge_node` | `v_lin` | 0.05 – 1.0 m/s | rebuilds the trajectory immediately |
| Yaw rate | `/web_bridge_node` | `w_yaw` | 0.1 – 2.0 rad/s | rebuilds the trajectory immediately |
| PID · P_x | `/hamr_controller_node` | `P_x` | 0 – 10 | applied on the next control tick |
| PID · P_yaw | `/hamr_controller_node` | `P_yaw` | 0 – 20 | applied on the next control tick |

Both nodes register a post-set-parameters callback, so changes take effect without a
relaunch — including mid-run. Other bridge params (settable from the CLI, not the UI):
`dwell_time` (0.5 s), `reference_timer_hz` (100), `status_hz` (10), `frame_id` (`odom`),
`odom_topic` (`/hamr/odom`).

---

## File formats

**Path export/import** (`hamr_path_<timestamp>.json`) — `yaw` in radians:

```json
{
  "name": "path",
  "frame": "odom",
  "waypoints": [
    { "x": 0,    "y": 0, "yaw": 0 },
    { "x": 0,    "y": 3, "yaw": 1.5708 },
    { "x": 1.5,  "y": 3, "yaw": 0 }
  ]
}
```

A bare `[{x, y, yaw}, ...]` array is also accepted on import.

**Run log export** (`hamr_runs_<timestamp>.json`) — an array of run records with
`rmse`, `maxError`, `durationSec`, `pathLength`, `waypoints`, `gains`, `completed`.

**Browser storage keys:** `hamr_console.waypoints`, `hamr_console.runs`,
`hamr_console.terrain`. Clearing site data resets the console to the demo path.

---

## Project layout

```
src/
  ros/
    config.ts        # topic profiles (sim/hardware) + ws URL  ← the one file to edit
    connection.ts    # shared rosbridge connection + auto-reconnect
    topics.ts        # typed pub/sub + param services for the contract
    tf.ts            # lightweight /tf cache, polled at 10 Hz
    roslib.d.ts      # minimal roslib type shim
  store/useStore.ts  # zustand: waypoints, telemetry, trace, runs
  components/
    MapCanvas.tsx      # SVG map: editor, SLAM overlay, terrain, robot arrows
    WaypointTable.tsx  # numeric editing, reorder, import/export
    ControlPanel.tsx   # Send / Go / Stop / Pause / Reset + progress
    Telemetry.tsx      # pose, setpoint, tracking error
    RunLog.tsx         # recorded runs + metrics export
    TerrainPanel.tsx   # ground-truth world picker
    ParamsPanel.tsx    # live parameter sliders
    ConnectionStatus.tsx, Panel.tsx, StateChip.tsx, icons.tsx
  geometry.ts        # quaternion/yaw + 2D affine helpers (grid→map→odom→screen)
  useValidity.ts     # path vs. occupancy-grid collision check
  useRunRecorder.ts  # run lifecycle, breadcrumb capture, error metrics
  paths.ts           # path JSON import/export + localStorage
  terrains.ts        # ground-truth world definitions
  types.ts
public/terrain/      # terrain preview images
```

---

## Production build & LAN deployment

```bash
npm run build          # → dist/ (static, self-contained)
npm run preview        # quick local check on :4173
```

Serve `dist/` with any static server — e.g. from the robot itself so teammates just open
its IP:

```bash
python3 -m http.server 8080 --directory dist
# then browse to http://<robot-ip>:8080  (rosbridge is auto-derived as ws://<robot-ip>:9090)
```

**Security:** `rosbridge` is unauthenticated and accepts *any* topic/service call from *any*
client that can reach port 9090 — including commands that move the robot. Keep it on
`localhost` or a trusted LAN, never port-forward it, and prefer an SSH tunnel for remote
access:

```bash
ssh -L 9090:localhost:9090 -L 5173:localhost:5173 user@robot
```

Note that a page served over **HTTPS** cannot open a plain `ws://` socket (mixed content).
Serve the console over HTTP, or terminate TLS in front of rosbridge and use `?ws=wss://…`.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Status dot red, "Not connected" | rosbridge isn't up or is unreachable. Check `ros2 node list \| grep rosbridge`, then `ss -ltn \| grep 9090`. Remote host? add `?ws=ws://<ip>:9090` and open the port. |
| Connected, but no robot arrow | nothing on the odom topic. `ros2 topic hz /hamr/odom`. Wrong profile → use `?profile=hardware`. |
| No map overlay | RTAB-Map hasn't produced a grid yet (drive the robot a bit), or the topic differs — check `ros2 topic list \| grep map` and update `topics.map` in `config.ts`. |
| Map overlay offset from the path | `map→odom` TF missing; VO may have lost tracking. Check `ros2 run tf2_ros tf2_echo map odom`. |
| Turret arrow missing | no `base_link→turret_link` TF — `robot_state_publisher` isn't running or frame names differ (`frames` in `config.ts`). |
| Tuning sliders stuck on "—" | the target node isn't running or is renamed. `ros2 param list /web_bridge_node`. |
| **Go** does nothing | needs ≥ 2 waypoints, and `web_bridge_node` must be the trajectory owner. If `waypoint_traj_simple` is also running it will fight for `/reference_trajectory` — always launch via `hamr_web.launch.xml` (it sets `use_web:=true`). |
| Robot moves before you press Go | you launched `hamr_vslam.launch.xml` directly, which auto-starts the demo trajectory node. Use `hamr_web.launch.xml`. |
| Progress bar advances but the robot lags badly | `v_lin` too high for the terrain, or PID gains too low. Tune live and compare RMSE across runs in the Run Log. |
| Gazebo crashes on startup with a depth-camera error | ogre2 depth sensors crash on heightmap visuals — the launch already uses the mesh-terrain world (`2.5D_maze_vslam.sdf`); don't point it at a heightmap world. |
| **Whole computer freezes / crashes when you stop the sim** | NVIDIA dGPU **RTD3 power-management** bug on the hybrid-graphics laptops — not a console or ROS bug. Apply the one-time GPU fix under [Prerequisites → NVIDIA-laptop machines](#-nvidia-laptop-machines-one-time-gpu-fix-prevents-a-full-system-crash). |
| `vite: not found` / EBADENGINE | `npm install` wasn't run, or Node < 18. `node --version`. |
| Port 5173 already in use | `npm run dev -- --port 5174` |
| Waypoints reappear after clearing | they're autosaved in `localStorage` — use the trash button in the Waypoints panel, or clear site data. |

---

## Limitations & notes

- **Stop is a soft stop.** It freezes the setpoint at the robot's current pose and lets the
  PID settle it; there is no instant motor cutoff. A hard E-STOP would need an `enabled`
  flag on the controller and is intentionally deferred. **Do not rely on it as a safety
  device.**
- **No authentication.** Anyone who can reach the rosbridge port can drive the robot.
- **The bridge does not loop.** Unlike the `waypoint_traj_simple` demo node, a path runs
  once and ends in `stopped`.
- **Validity checking is advisory** — waypoints in obstacles produce a warning, not a
  block, and the planner drives straight legs between waypoints (no obstacle avoidance).
- **Terrain preview is cosmetic** and must be matched to the launched world by hand.
- Waypoints and poses are planar (`x`, `y`, `yaw`); z and the gimbal's roll/pitch are not
  exposed in the UI.
- The run log lives in the browser, not on the robot. Export it before clearing site data.
