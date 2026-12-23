"use client";
import { Plant } from "@/components/plants/plant";
import { PLANTS } from "@/components/plants/shapes";
import { t } from "@/i18n";
import { rowCount } from "@/lib/format";
import { FIELD_TYPES } from "@/lib/seedmill/fields";
import type { ReadResult, Said } from "@/lib/seedmill/read";
import { useLocale } from "@/use-locale";

const labels = new Map(FIELD_TYPES.map((type) => [type.id, type.label]));
export const said = ({ text, values }: Said): string => t(text, values);

/** What was read, as an order: a packet for every column, and why it is that one. */
export function Order({ read }: { read: ReadResult }) {
  useLocale();
  const tables = read.tables.length ? read.tables : (read.schema?.tables.map((table) => ({ name: table.name, rows: table.rows, columns: table.fields.map((field) => ({ name: field.name, type: field.type, why: null })) })) ?? []);
  return (
    <div className="order">
      {read.notes.length ? (
        <ul className="order-notes">
          {read.notes.map((note, index) => (
            <li key={index}>{said(note)}</li>
          ))}
        </ul>
      ) : null}
      {tables.map((table, index) => (
        <section key={index}>
          <h3>
            <span data-user-content="">{table.name}</span> <small>{rowCount(table.rows)}</small>
          </h3>
          <ul>
            {table.columns.map((column, place) => (
              <li key={place}>
                <span className="order-picture" data-ground={PLANTS[column.type]?.ground}>
                  <Plant type={column.type} />
                </span>
                <span className="order-column" data-user-content="">
                  {column.name}
                </span>
                <span className="order-type">{labels.get(column.type) ?? column.type}</span>
                {column.why ? <span className="order-why">{said(column.why)}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
