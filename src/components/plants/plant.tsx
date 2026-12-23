import { PLANTS } from "./shapes";

/** The drawing of a kind of field. It only decorates: the name always stands next to it. */
export function Plant({ type, className }: { type: string; className?: string }) {
  const plant = PLANTS[type] ?? PLANTS.integer;
  return (
    <svg className={className ? `plant ${className}` : "plant"} viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      {plant.shapes.map(([paint, path, line], index) => (line ? <path key={index} d={path} fill="none" stroke={`var(--p-${paint})`} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" /> : <path key={index} d={path} fill={`var(--p-${paint})`} />))}
    </svg>
  );
}
