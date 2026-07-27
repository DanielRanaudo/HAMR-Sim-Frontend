import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store/useStore";
import { useValidity } from "../useValidity";
import { terrainById } from "../terrains";
import {
  gridToMap,
  imageRectToWorld,
  mapToOdom,
  mul,
  odomToScreen,
  toMatrixString,
} from "../geometry";
import type { OccGrid } from "../types";
import { PlusIcon, MinusIcon, FitIcon, TargetIcon } from "./icons";

const DEFAULT_SCALE = 45; // px per meter
const DEFAULT_PAN = { x: 0, y: 2.5 }; // world coord at view center
const MIN_SCALE = 8;
const MAX_SCALE = 200;

// Rasterize an occupancy grid to a 1px-per-cell PNG data URL.
// occupied → red, free → faint, unknown → transparent.
function gridToDataURL(grid: OccGrid): string | null {
  const { width: w, height: h, data } = grid;
  if (!w || !h) return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = data[i];
    const o = i * 4;
    if (v < 0) {
      img.data[o + 3] = 0; // unknown → transparent
    } else if (v >= 50) {
      img.data[o] = 231;
      img.data[o + 1] = 76;
      img.data[o + 2] = 60;
      img.data[o + 3] = 210; // obstacle
    } else {
      img.data[o] = 120;
      img.data[o + 1] = 140;
      img.data[o + 2] = 160;
      img.data[o + 3] = 40; // known-free, faint
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

// SVG interactive map in the odom frame (meters). ROS convention: x right, y up.
// SVG y grows downward, so we flip y in the transforms below.

const MOVE_THRESHOLD_PX = 4; // below this, a pointer-up counts as a click

export function MapCanvas() {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [scale, setScale] = useState(DEFAULT_SCALE); // px per meter
  const [pan, setPan] = useState(DEFAULT_PAN); // world coord at view center

  const waypoints = useStore((s) => s.waypoints);
  const selectedId = useStore((s) => s.selectedId);
  const pose = useStore((s) => s.pose);
  const reference = useStore((s) => s.reference);
  const grid = useStore((s) => s.grid);
  const mapToOdomTf = useStore((s) => s.mapToOdom);
  const baseToTurret = useStore((s) => s.baseToTurret);
  const trace = useStore((s) => s.trace);
  const terrainId = useStore((s) => s.terrainId);
  const terrain = terrainById(terrainId);
  const addWaypoint = useStore((s) => s.addWaypoint);
  const updateWaypoint = useStore((s) => s.updateWaypoint);
  const selectWaypoint = useStore((s) => s.selectWaypoint);
  const { invalidIds, invalidSegments } = useValidity();

  // gesture state kept in refs so we don't re-render on every mouse move
  const drag = useRef<
    | { kind: "pan"; startClient: { x: number; y: number }; startPan: { x: number; y: number }; moved: boolean }
    | { kind: "waypoint"; id: string; moved: boolean }
    | null
  >(null);

  const cx = size.w / 2;
  const cy = size.h / 2;

  // Occupancy-grid layer: rasterize once per grid update, then place it with a
  // composed grid→map→odom→screen affine so it lines up with the odom-frame path.
  const gridUrl = useMemo(() => (grid ? gridToDataURL(grid) : null), [grid]);
  const gridMatrix = useMemo(() => {
    if (!grid) return null;
    const g2m = gridToMap(grid);
    const m2o = mapToOdom(mapToOdomTf ?? { x: 0, y: 0, yaw: 0 });
    const o2s = odomToScreen(scale, pan.x, pan.y, cx, cy);
    return toMatrixString(mul(o2s, mul(m2o, g2m)));
  }, [grid, mapToOdomTf, scale, pan.x, pan.y, cx, cy]);

  // Actual-path breadcrumb → screen points (rebuilt only when trace/view change,
  // not on every pose tick).
  const tracePoints = useMemo(
    () => trace.map((p) => `${cx + (p.x - pan.x) * scale},${cy - (p.y - pan.y) * scale}`).join(" "),
    [trace, scale, pan.x, pan.y, cx, cy],
  );

  // Terrain-preview image transform (ground truth, world/odom frame).
  const terrainImgMatrix = useMemo(() => {
    const img = terrain.image;
    if (!img) return null;
    const i2w = imageRectToWorld(img.cx, img.cy, img.sizeX, img.sizeY);
    const o2s = odomToScreen(scale, pan.x, pan.y, cx, cy);
    return toMatrixString(mul(o2s, i2w));
  }, [terrain, scale, pan.x, pan.y, cx, cy]);

  const toScreen = (x: number, y: number) => ({
    sx: cx + (x - pan.x) * scale,
    sy: cy - (y - pan.y) * scale,
  });

  const toWorld = (clientX: number, clientY: number) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return { x: (px - cx) / scale + pan.x, y: -(py - cy) / scale + pan.y };
  };

  // keep the SVG pixel size in sync with its container (initial + on resize)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setSize({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ── background gestures: click = add waypoint, drag = pan ────────────────────
  const onBackgroundPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = {
      kind: "pan",
      startClient: { x: e.clientX, y: e.clientY },
      startPan: { ...pan },
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    // Live cursor coordinate HUD — updated imperatively so hovering the map
    // doesn't trigger a React re-render of the whole SVG on every move.
    if (readoutRef.current) {
      const w = toWorld(e.clientX, e.clientY);
      readoutRef.current.textContent = `${w.x.toFixed(2)}, ${w.y.toFixed(2)}`;
    }

    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") {
      const dx = e.clientX - d.startClient.x;
      const dy = e.clientY - d.startClient.y;
      if (Math.hypot(dx, dy) > MOVE_THRESHOLD_PX) d.moved = true;
      setPan({ x: d.startPan.x - dx / scale, y: d.startPan.y + dy / scale });
    } else if (d.kind === "waypoint") {
      d.moved = true;
      const w = toWorld(e.clientX, e.clientY);
      updateWaypoint(d.id, { x: round(w.x), y: round(w.y) });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "pan" && !d.moved) {
      // treated as a click on empty map → add a waypoint here
      const w = toWorld(e.clientX, e.clientY);
      addWaypoint(round(w.x), round(w.y));
    }
  };

  const onPointerLeave = () => {
    if (readoutRef.current) readoutRef.current.textContent = "—, —";
  };

  const onWheel = (e: React.WheelEvent) => {
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    setScale((s) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s * factor)));
  };

  // ── floating toolbar actions ─────────────────────────────────────────────
  const zoomBy = (factor: number) =>
    setScale((s) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s * factor)));
  const resetView = () => {
    setScale(DEFAULT_SCALE);
    setPan(DEFAULT_PAN);
  };
  const recenter = () => {
    if (pose) setPan({ x: pose.x, y: pose.y });
  };

  const startWaypointDrag = (id: string) => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    selectWaypoint(id);
    drag.current = { kind: "waypoint", id, moved: false };
  };

  // ── grid ─────────────────────────────────────────────────────────────────
  const gridLines: React.ReactNode[] = [];
  const halfW = size.w / scale / 2;
  const halfH = size.h / scale / 2;
  const minX = Math.floor(pan.x - halfW);
  const maxX = Math.ceil(pan.x + halfW);
  const minY = Math.floor(pan.y - halfH);
  const maxY = Math.ceil(pan.y + halfH);
  for (let gx = minX; gx <= maxX; gx++) {
    const { sx } = toScreen(gx, 0);
    gridLines.push(
      <line key={`vx${gx}`} x1={sx} y1={0} x2={sx} y2={size.h} className={gx === 0 ? "axis" : "grid"} />,
    );
  }
  for (let gy = minY; gy <= maxY; gy++) {
    const { sy } = toScreen(0, gy);
    gridLines.push(
      <line key={`hy${gy}`} x1={0} y1={sy} x2={size.w} y2={sy} className={gy === 0 ? "axis" : "grid"} />,
    );
  }

  return (
    <div className="map-wrap">
      <svg
        ref={svgRef}
        className="map-svg"
        onPointerDown={onBackgroundPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onWheel={onWheel}
      >
        {/* terrain preview — ground truth, bottom-most layer */}
        {terrain.image && terrainImgMatrix && (
          <image
            href={terrain.image.href}
            x={0}
            y={0}
            width={terrain.image.sizeX}
            height={terrain.image.sizeY}
            transform={terrainImgMatrix}
            preserveAspectRatio="none"
            className="terrain-img"
          />
        )}
        {terrain.obstacles?.map((o, i) => {
          const c = toScreen(o.x, o.y);
          if (o.kind === "cylinder") {
            return <circle key={`ter-${i}`} cx={c.sx} cy={c.sy} r={(o.r ?? 0.5) * scale} className="terrain-shape" />;
          }
          const w = (o.w ?? 1) * scale;
          const h = (o.h ?? 1) * scale;
          return (
            <rect
              key={`ter-${i}`}
              x={c.sx - w / 2}
              y={c.sy - h / 2}
              width={w}
              height={h}
              transform={`rotate(${(-(o.yaw ?? 0) * 180) / Math.PI} ${c.sx} ${c.sy})`}
              className="terrain-shape"
            />
          );
        })}

        {/* obstacle / occupancy-grid layer (live SLAM scan, over the terrain) */}
        {grid && gridUrl && gridMatrix && (
          <image
            href={gridUrl}
            x={0}
            y={0}
            width={grid.width}
            height={grid.height}
            transform={gridMatrix}
            preserveAspectRatio="none"
            style={{ imageRendering: "pixelated" }}
          />
        )}

        {gridLines}

        {/* path segments (red where a leg crosses an obstacle) */}
        {waypoints.slice(1).map((w, idx) => {
          const i = idx + 1;
          const a = toScreen(waypoints[i - 1].x, waypoints[i - 1].y);
          const b = toScreen(w.x, w.y);
          return (
            <line
              key={`seg-${w.id}`}
              x1={a.sx}
              y1={a.sy}
              x2={b.sx}
              y2={b.sy}
              className={invalidSegments.has(i) ? "path-line path-invalid" : "path-line"}
            />
          );
        })}

        {/* actual driven path (breadcrumb) */}
        {trace.length > 1 && <polyline className="trace-line" points={tracePoints} />}

        {/* waypoints */}
        {waypoints.map((w, i) => {
          const { sx, sy } = toScreen(w.x, w.y);
          const selected = w.id === selectedId;
          const invalid = invalidIds.has(w.id);
          const cls = `wp${selected ? " wp-selected" : ""}${invalid ? " wp-invalid" : ""}`;
          return (
            <g key={w.id} onPointerDown={startWaypointDrag(w.id)} className="wp-group">
              {invalid && <circle cx={sx} cy={sy} r={14} className="wp-invalid-ring" />}
              <circle cx={sx} cy={sy} r={selected ? 11 : 8} className={cls} />
              <text x={sx} y={sy - 14} className="wp-label">
                {i}
              </text>
            </g>
          );
        })}

        {/* live reference setpoint (hollow ring) */}
        {reference && <RingMarker {...toScreen(reference.x, reference.y)} />}

        {/* base heading (dim) — swings freely on this holonomic robot */}
        {pose && <RobotArrow {...toScreen(pose.x, pose.y)} yaw={pose.yaw} variant="base" />}

        {/* turret / payload heading (bright) — the true "aim" that tracks waypoint yaw */}
        {pose && baseToTurret && (
          <RobotArrow {...toScreen(pose.x, pose.y)} yaw={pose.yaw + baseToTurret.yaw} variant="turret" />
        )}
      </svg>

      <div className="map-overlay map-toolbar">
        <button title="Zoom in" onClick={() => zoomBy(1.3)}>
          <PlusIcon size={17} />
        </button>
        <button title="Zoom out" onClick={() => zoomBy(1 / 1.3)}>
          <MinusIcon size={17} />
        </button>
        <div className="divider" />
        <button title="Recenter on robot" onClick={recenter} disabled={!pose}>
          <TargetIcon size={17} />
        </button>
        <button title="Reset view" onClick={resetView}>
          <FitIcon size={17} />
        </button>
      </div>

      <div className="map-overlay map-legend">
        <span className="legend-title">Legend</span>
        <span><i className="sw turret" /> Turret aim</span>
        <span><i className="sw base" /> Base heading</span>
        <span><i className="sw ref" /> Setpoint</span>
        <span><i className="sw trace" /> Actual path</span>
        <span><i className="sw obst" /> Obstacle</span>
      </div>

      <div className="map-footbar">
        <div className="map-hint">
          Click to add · drag a point to move · scroll to zoom · drag to pan
        </div>
        <div className="map-readout">
          <b>x, y</b>&nbsp;&nbsp;<span ref={readoutRef}>—, —</span>
        </div>
      </div>
    </div>
  );
}

function RingMarker({ sx, sy }: { sx: number; sy: number }) {
  return <circle cx={sx} cy={sy} r={7} className="ref-marker" />;
}

function RobotArrow({
  sx,
  sy,
  yaw,
  variant,
}: {
  sx: number;
  sy: number;
  yaw: number;
  variant: "base" | "turret";
}) {
  // yaw is in world frame (ccw+, x forward). Screen y is flipped, so negate.
  const len = variant === "turret" ? 24 : 16;
  const back = variant === "turret" ? 12 : 9;
  const tipX = sx + Math.cos(yaw) * len;
  const tipY = sy - Math.sin(yaw) * len;
  const leftX = sx + Math.cos(yaw + 2.4) * back;
  const leftY = sy - Math.sin(yaw + 2.4) * back;
  const rightX = sx + Math.cos(yaw - 2.4) * back;
  const rightY = sy - Math.sin(yaw - 2.4) * back;
  return (
    <polygon
      points={`${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`}
      className={variant === "turret" ? "turret-arrow" : "base-arrow"}
    />
  );
}

const round = (n: number) => Math.round(n * 100) / 100;
