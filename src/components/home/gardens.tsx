import Link from "next/link";
import { Plots } from "@/components/plants/plots";
import { BEDS, GARDENS } from "@/lib/seedmill/templates";

/** Whole sentences, because not every language puts the name of the garden where English does. */
const OPEN: Record<string, string> = { shop: "Open the shop", school: "Open the school", clinic: "Open the clinic", stations: "Open the weather stations" };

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
              {OPEN[garden.id]}
            </Link>
          </div>
          <Plots garden={garden} />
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
