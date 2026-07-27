import { useEffect, useState } from "react";
import { getParam, setParam } from "../ros/topics";
import { activeProfile } from "../ros/config";
import { useStore } from "../store/useStore";
import { Panel } from "./Panel";

// Live parameter tuning. Each row reads its current value on connect and
// writes back via rosapi/set_param when you adjust it.
interface ParamSpec {
  node: string;
  name: string;
  label: string;
  min: number;
  max: number;
  step: number;
}

const PARAMS: ParamSpec[] = [
  { node: activeProfile.paramNodes.trajectory, name: "v_lin", label: "Linear speed", min: 0.05, max: 1.0, step: 0.05 },
  { node: activeProfile.paramNodes.trajectory, name: "w_yaw", label: "Yaw rate", min: 0.1, max: 2.0, step: 0.1 },
  { node: activeProfile.paramNodes.controller, name: "P_x", label: "PID · P_x", min: 0, max: 10, step: 0.1 },
  { node: activeProfile.paramNodes.controller, name: "P_yaw", label: "PID · P_yaw", min: 0, max: 20, step: 0.1 },
];

export function ParamsPanel() {
  const connection = useStore((s) => s.connection);
  const connected = connection === "connected";

  return (
    <Panel title="Live Tuning" collapsible defaultOpen={false}>
      {!connected && <p className="hint-text">Connect to read and write parameters.</p>}
      {PARAMS.map((p) => (
        <ParamRow key={`${p.node}:${p.name}`} spec={p} enabled={connected} />
      ))}
    </Panel>
  );
}

function ParamRow({ spec, enabled }: { spec: ParamSpec; enabled: boolean }) {
  const [value, setValue] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    getParam(spec.node, spec.name).then((v) => v !== null && setValue(v));
  }, [enabled, spec.node, spec.name]);

  const commit = (v: number) => {
    setValue(v);
    setSaving(true);
    setParam(spec.node, spec.name, v)
      .catch(() => {/* leave value; rosapi may not know the node yet */})
      .finally(() => setSaving(false));
  };

  return (
    <div className="param-row">
      <div className="param-row__head">
        <span className="param-row__label">{spec.label}</span>
        <span className="param-row__value">
          {value === null ? "—" : value.toFixed(2)}
          {saving && <em>saving…</em>}
        </span>
      </div>
      <input
        type="range"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value ?? spec.min}
        disabled={!enabled}
        onChange={(e) => setValue(parseFloat(e.target.value))}
        onMouseUp={(e) => commit(parseFloat((e.target as HTMLInputElement).value))}
        onTouchEnd={(e) => commit(parseFloat((e.target as HTMLInputElement).value))}
      />
    </div>
  );
}
