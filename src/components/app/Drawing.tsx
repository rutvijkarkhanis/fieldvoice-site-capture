import { memo, useId, useMemo } from "react";
import { site, towers, type Scene } from "@/lib/drawing";

const Sheet = memo(function Sheet({ scene, className, label, reflect, pad = 0.06, align = "xMidYMax" }: { scene: Scene; className?: string; label: string; reflect?: boolean; pad?: number; align?: string }) {
  const id = useId().replace(/:/g, ""), [x, y, w, h] = scene.box, px = w * pad, below = reflect ? h * 0.26 : h * 0.03, base = y + h;
  return (
    <svg role="img" aria-label={label} className={className} viewBox={`${x - px} ${y - h * 0.05} ${w + px * 2} ${h * 1.05 + below}`} preserveAspectRatio={`${align} meet`} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#46535f" /><stop offset=".5" stopColor="#28313a" /><stop offset="1" stopColor="#1b2127" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#222a31" /><stop offset="1" stopColor="#12161a" /></linearGradient>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".34" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <radialGradient id={`${id}g`}><stop offset="0" stopColor="#ffb347" stopOpacity=".3" /><stop offset="1" stopColor="#ffb347" stopOpacity="0" /></radialGradient>
        <mask id={`${id}k`} maskUnits="userSpaceOnUse" x={x - w} y={base} width={w * 3} height={below}><rect x={x - w} y={base} width={w * 3} height={below} fill={`url(#${id}m)`} /></mask>
        <g id={`${id}b`}>
          {scene.faces.map((f, i) => (
            <g key={i} opacity={f.faint ? 0.2 : 1}>
              {f.glass && <path d={f.glass} fill={f.faint ? "#1a2026" : `url(#${id}${f.side ? "s" : "f"})`} />}
              <path d={f.lit} fill="#ffc46b" opacity={f.side ? 0.72 : 1} /><path d={f.warm} fill="#e8892b" opacity={f.side ? 0.6 : 0.85} />
              <path d={f.lines} stroke="#9fb3c3" strokeWidth=".45" opacity={f.side ? 0.3 : 0.5} fill="none" vectorEffect="non-scaling-stroke" />
              <path d={f.edge} stroke="#dbe6ee" strokeWidth="1" opacity={f.side ? 0.55 : 0.9} fill="none" vectorEffect="non-scaling-stroke" />
              {f.plan && <path d={f.plan} stroke="#a9bccb" strokeWidth=".8" strokeDasharray="4 3" opacity=".55" fill="none" vectorEffect="non-scaling-stroke" />}
            </g>))}
        </g>
      </defs>
      {reflect && <ellipse cx={x + w / 2} cy={base - h * 0.08} rx={w * 0.95} ry={h * 0.3} fill={`url(#${id}g)`} opacity={scene.faces.some((f) => f.lit) ? 1 : 0} />}
      <use href={`#${id}b`} />
      {reflect && <g mask={`url(#${id}k)`}><use href={`#${id}b`} transform={`translate(0 ${2 * base}) scale(1 -1)`} /></g>}
      <path d={`M${x - w * 1.5} ${base}H${x + w * 2.5}`} stroke="#8fa3b2" strokeWidth=".8" opacity=".5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
});

export function DayDrawing({ done, total, className }: { done: number; total: number; className?: string }) {
  const lit = total ? done / total : 0, scene = useMemo(() => towers(lit), [lit]);
  return <Sheet scene={scene} className={className} reflect label={`Two towers, lit for ${done} of ${total} people reached today`} />;
}
export function SiteDrawing({ stage, floors, className, small }: { stage?: string | null; floors?: number | null; className?: string; small?: boolean }) {
  const scene = useMemo(() => site(stage, floors), [stage, floors]);
  return <Sheet scene={scene} className={className} reflect={!small} pad={small ? 0.02 : 0.1} label={stage ? `Building at ${stage}` : "Building, stage not known yet"} />;
}
