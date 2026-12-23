import Link from "next/link";
import { Plant } from "@/components/plants/plant";
import { formatCount } from "@/lib/format";
import { BEDS, GARDENS, type SchemaTemplate } from "@/lib/seedmill/templates";

/** A garden from above: every table is a bed, every column a plant in it. */
function Plan({ garden }: { garden: SchemaTemplate }) {
  return (
    <ul className="plan">
      {garden.build().map((table) => (
        <li key={table.name}>
          <p translate="no">
            <span>{table.name}</span> <span className="numbers">{formatCount(table.rows)}</span>
          </p>
          <span className="plot">
            {table.fields.map((field) => (
              <Plant key={field.name} type={field.type} />
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Schemas to start from. */
export function Gardens() {
  return (
    <section className="gardens" id="templates" aria-labelledby="gardens-title">
      <div className="gardens-head">
        <h2 id="gardens-title">Ready gardens</h2>
        <p>Every plot is a table, every plant a column, and the keys between the plots hold. Open one and change whatever you like.</p>
      </div>
      {GARDENS.map((garden) => (
        <article key={garden.id} className="garden">
          <div>
            <h3>{garden.name}</h3>
            <p>{garden.description}</p>
            <Link className="btn" href={`/generator/?template=${garden.id}`}>
              {`Open ${garden.name}`}
            </Link>
          </div>
          <Plan garden={garden} />
        </article>
      ))}
      <div className="single-beds">
        <h3>Single beds</h3>
        <ul>
          {BEDS.map((bed) => (
            <li key={bed.id}>
              <Link href={`/generator/?template=${bed.id}`}>{bed.name}</Link>
              <span>{bed.description}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
