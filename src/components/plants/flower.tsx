import { flowerOf } from "@/lib/flower";

/** The flower that stands for a garden. */
export function Flower({ sum, className }: { sum: number; className?: string }) {
  return (
    <svg className={className ? `plant ${className}` : "plant"} viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      {flowerOf(sum).map(([paint, path, line], index) => (line ? <path key={index} d={path} fill="none" stroke={`var(--p-${paint})`} strokeWidth={line} strokeLinecap="round" /> : <path key={index} d={path} fill={`var(--p-${paint})`} />))}
    </svg>
  );
}
