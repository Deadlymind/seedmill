import type { SchemaTemplate } from "@/lib/seedmill/templates";
import { Count } from "./count";
import { Plant } from "./plant";

/** A garden from above: every table is a bed, every column a plant in it. */
export function Plots({ garden }: { garden: SchemaTemplate }) {
  return (
    <span className="plots">
      {garden.build().map((table) => (
        <span key={table.name} className="plot">
          <span className="plot-name" translate="no">
            <span>{table.name}</span> <span className="numbers">
              <Count of={table.rows} />
            </span>
          </span>
          <span className="plot-bed">
            {table.fields.map((field) => (
              <Plant key={field.name} type={field.type} />
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}
