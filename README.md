# HAMR Control Console

A web front-end for driving the [HAMR robot](https://github.com/kaifanyu/hamr_control)'s
waypoint trajectories: edit paths on an interactive map, **Go / Stop / Pause**, tune
parameters live, and watch real-time telemetry — all over a WebSocket into ROS 2.

This is a **separate repo** from the robot code. It talks to ROS only through a small,
fixed set of topics (the "contract") via **rosbridge**, so the two stay decoupled.

```
 hamr_console (this repo)  ⇄  ws://<host>:9090  ⇄  hamr_control  (rosbridge + hamr_web_bridge)
 React + Vite + roslibjs        rosbridge            robot / Gazebo sim
```

---

## Prerequisites

**On the robot / sim machine (the `hamr_control` workspace):**

```bash
# one-time: install the ROS↔web bridge
sudo apt install ros-jazzy-rosbridge-suite

# build the new bridge package
cd ~/Documents/hamr_control
colcon build --packages-select hamr_web_bridge
source install/setup.bash
```

**On the machine that runs this website:**

```bash
# one-time: install Node.js 18+ (not currently installed on this box)
sudo apt install nodejs npm          # Ubuntu 24.04 ships Node 18, which is enough
# (or use nvm for a newer Node: https://github.com/nvm-sh/nvm)
```

---

## Run it (sim)

**Terminal A — ROS side (starts Gazebo + controller + rosbridge + web bridge):**
```bash
cd ~/Documents/hamr_control
source install/setup.bash
ros2 launch hamr_bringup hamr_web.launch.xml
```

**Terminal B — this website:**
```bash
cd ~/Documents/hamr_console
npm install      # first time only
npm run dev
```

Open **http://localhost:5173**. The connection dot turns green and the robot's live
pose appears on the map.

### Try it
1. Click empty map space to drop waypoints (or edit the table for exact x/y/yaw).
2. **Send waypoints to robot**, then **▶ Go** — the robot drives the path in Gazebo.
3. **■ Stop** parks it; the tracking-error readout updates live.
4. Drag the **v_lin** slider to change speed without restarting anything.

---

## Pointing at a different machine / the real robot

Everything configurable lives in [`src/ros/config.ts`](src/ros/config.ts). You can also
override at runtime with URL query params:

| Goal | How |
|---|---|
| Robot on another host | `http://localhost:5173/?ws=ws://192.168.1.50:9090` |
| Use hardware topic profile | `http://localhost:5173/?profile=hardware` |
| Both | `?profile=hardware&ws=ws://<pi-ip>:9090` |

The `sim` profile reads `/hamr/odom`; the `hardware` profile reads the Vicon
`HAMR_base/odom`. Add or edit profiles in `config.ts` — no other code changes needed.

---

## The connection contract

The only interface between this site and the robot. Defined once in
[`src/ros/topics.ts`](src/ros/topics.ts) and mirrored by `hamr_web_bridge` on the ROS side.

| Direction | Topic | Type |
|---|---|---|
| Web → ROS | `/web/waypoints` | `nav_msgs/Path` |
| Web → ROS | `/web/command` | `std_msgs/String` (`go`/`stop`/`pause`/`resume`/`reset`) |
| Web → ROS | *rosapi set_param* | live tuning (`v_lin`, `w_yaw`, PID gains) |
| ROS → Web | `/web/status` | `std_msgs/String` (JSON) |
| ROS → Web | `/hamr/odom` | `nav_msgs/Odometry` |
| ROS → Web | `/reference_trajectory` | `hamr_interfaces/ReferenceTraj` |
| ROS → Web | `/state_error` | `hamr_interfaces/StateError` |

---

## Project layout

```
src/
  ros/
    config.ts       # topic profiles (sim/hardware) + ws URL  ← the one place to edit
    connection.ts   # shared rosbridge connection + auto-reconnect
    topics.ts       # typed pub/sub wrappers for the contract
    roslib.d.ts      # minimal roslib type shim
  store/useStore.ts # Zustand: waypoints + live state
  components/
    MapCanvas.tsx     # click/drag waypoint editor + live pose overlay
    WaypointTable.tsx # precise x/y/yaw editing
    ControlPanel.tsx  # Send / Go / Stop / Pause / Reset
    Telemetry.tsx     # live pose, error, progress
    ParamsPanel.tsx   # live parameter sliders
    ConnectionStatus.tsx
  App.tsx           # wires subscriptions → store, lays out the UI
```

## Notes / limits
- **rosbridge is unauthenticated** — keep it on `localhost`/LAN; don't expose port 9090 publicly.
- **Stop is a *soft* stop** (holds the setpoint at the robot's current pose; the PID
  controller settles it to a halt). A hard/instant E-STOP is a planned follow-up.
