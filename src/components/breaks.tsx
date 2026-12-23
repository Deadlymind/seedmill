import { Fragment } from "react";

/** A long code such as an address or a key breaks after its colons, strokes and dots before it breaks just anywhere. */
export function Breaks({ text }: { text: string }) {
  if (!/\S{20}/.test(text)) return text;
  return (text.match(/[^:/._@&=-]*[:/._@&=-]*/g) ?? []).filter(Boolean).map((part, i) => (
    <Fragment key={i}>
      {i ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}
