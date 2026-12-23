"use client";
import { CircleAlert, FolderOpen, MoreHorizontal, Plus, Redo2, ScanText, Settings2, Share2, Undo2 } from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { READ_FILES } from "@/components/read/reader";
import type { Source } from "@/components/read/use-reader";
import { closeFlyout, Flyout } from "@/components/site/flyout";
import { plural, t } from "@/i18n";
import { isWriting, toast, useCommands, useIntake } from "@/kit";
import { diagnostic } from "@/lib/diagnostic";
import { formatCount, isolate } from "@/lib/format";
import { useMedia, useMounted, useSay } from "@/lib/hooks";
import { MAX_FIELDS, MAX_TABLES } from "@/lib/seedmill/compile";
import { addField, addTable, addTables, changeType, duplicateField, duplicateTable, moveField, removeField, removeTable } from "@/lib/seedmill/edit";
import { type ExportOptions, type FormatId, FORMATS } from "@/lib/seedmill/formats/options";
import { type LinkKind, linkTables } from "@/lib/seedmill/links";
import { randomSeed } from "@/lib/seedmill/rng";
import type { SchemaSpec, TableSpec } from "@/lib/seedmill/types";
import { Act } from "./act";
import { CellStrip } from "./cell-strip";
import { type Cell, Crop } from "./crop";
import { FileSettings, FileView } from "./file-view";
import { HarvestBar } from "./harvest-bar";
import { Modal } from "./modal";
import { OpenDialog } from "./open-dialog";
import { PacketBack } from "./packet-back";
import { ReadDialog } from "./read-dialog";
import { RelationsPanel, RelationsView } from "./relations-view";
import { ShareDialog } from "./share-dialog";
import { SeedSettings, TableSettings } from "./table-settings";
import { TypeRack } from "./type-rack";
import { type HarvestPlan, useFormats, useHarvest } from "./use-harvest";
import { planted, useWork, type View } from "./use-work";
import { WeedsPanel } from "./weeds-panel";

/** The window in front of the page. */
type Front = { is: "open" } | { is: "share" } | { is: "read"; first: Source; number: number } | { is: "types"; change?: string } | { is: "table" } | { is: "packet" };

const VIEWS: { id: View; label: string }[] = [
  { id: "table", label: "Table" },
  { id: "relations", label: "Relations" },
  { id: "weeds", label: "Weeds" },
  { id: "file", label: "File" },
];
/** A schema is never longer than this, and of a sheet the beginning says enough. */
const READ_BYTES = 2_000_000;

/** The generator: tables as beds, columns as packets, and everything that can be done with them. */
export function Workspace() {
  const say = useSay();
  const mounted = useMounted();
  const wide = useMedia("(min-width: 1180px)");
  const bench = useWork();
  const { schema, grown, index, table, field, view, options, keeps, garden, set, setOptions, show, setView, open, untouched } = bench;
  const [front, setFront] = useState<Front | null>(null);
  const [toDisk, setToDisk] = useState(false);
  const [picked, setPicked] = useState<{ table: string; cell: Cell } | null>(null);
  const [link, setLink] = useState<{ table: string; field: string } | null>(null);
  /** The field that was just added. */
  const [fresh, setFresh] = useState<string | null>(null);

  const plant = grown.tables[index];
  // Next to the table there is always a packet turned round, so that one can see what is on its back.
  const turned = field ?? table.fields[1] ?? table.fields[0] ?? null;
  const cell = picked?.table === table.id ? picked.cell : null;
  const plan = useHarvest(schema, grown, index, options, toDisk);
  // A window that closes may already have made room for the next one.
  const close = (is: Front["is"]) => () => setFront((now) => (now?.is === is ? null : now));
  /** Every time that something is to be read, the window for it begins anew. */
  const readings = useRef(0);
  const askToRead = useCallback((first: Source) => {
    readings.current += 1;
    setFront({ is: "read", first, number: readings.current });
  }, []);

  const pickCell = useCallback((next: Cell) => setPicked({ table: table.id, cell: next }), [table.id]);
  const follow = useCallback(
    (to: number, next: Cell) => {
      const other = schema.tables[to];
      show(other.id);
      setPicked({ table: other.id, cell: next });
    },
    [schema.tables, show],
  );
  const choose = (tableId: string, fieldId: string | null = null) => {
    show(tableId, fieldId);
    setFresh(null);
  };

  /** After a button is gone, the keys go on in the table. */
  const toCrop = () => requestAnimationFrame(() => document.querySelector<HTMLElement>(".crop")?.focus({ preventScroll: true }));
  const undoable = (message: string) => toast(message, { action: { label: t("Undo"), onClick: garden.undo } });

  const add = (type: string) => {
    const done = addField(schema, table.id, type);
    if (!done) return;
    set(done.schema);
    show(table.id, done.field);
    setFresh(done.field);
    setView("table");
    if (!wide) setFront({ is: "packet" });
  };
  const change = (type: string, id: string) => {
    set(changeType(schema, table.id, id, type));
    show(table.id, id);
    if (!wide) setFront({ is: "packet" });
  };
  const duplicate = () => {
    const done = turned && duplicateField(schema, table.id, turned.id);
    if (!done) return;
    set(done.schema);
    choose(table.id, done.field);
  };
  const move = (id: string, to: number) => {
    set(moveField(schema, table.id, id, to));
    // The packet that lies turned round stays the same one. As long as nobody has picked any, it is the second of the table, and that is another one now.
    if (turned) show(table.id, turned.id);
  };
  const remove = (id: string) => {
    const at = table.fields.findIndex((one) => one.id === id);
    const next = removeField(schema, table.id, id);
    if (!next) {
      toast(t("A table needs at least one field."));
      return;
    }
    const name = table.fields[at].name.trim();
    set(next);
    const near = table.fields[at + 1] ?? table.fields[at - 1];
    show(table.id, near.id);
    setFront(null);
    undoable(name ? t("Deleted {name}", { name: isolate(name) }) : t("Deleted the field"));
    toCrop();
  };
  const newTable = () => {
    const done = addTable(schema);
    if (!done) {
      toast(t("A schema can have at most 12 tables."));
      return;
    }
    set(done.schema);
    choose(done.table);
  };
  const copyTable = () => {
    const done = duplicateTable(schema, table.id);
    if (!done) return;
    set(done.schema);
    choose(done.table);
  };
  const dropTable = () => {
    const next = removeTable(schema, table.id);
    if (!next) return;
    set(next);
    choose(next.tables[Math.max(0, index - 1)].id);
    setFront(null);
    undoable(table.name.trim() ? t("Deleted the {name} table", { name: isolate(table.name) }) : t("Deleted the unnamed table"));
  };
  const linkUp = (child: string, parent: string, kind: LinkKind) => {
    const done = linkTables(schema, child, parent, kind);
    if (!done) return;
    set(done.schema);
    setLink({ table: done.table, field: done.field });
    const made = done.schema.tables.find((one) => one.id === done.table);
    if (kind === "both" && made) undoable(t("Added the table {name}", { name: isolate(made.name) }));
  };
  const unlink = (tableId: string, fieldId: string) => {
    const name = schema.tables.find((one) => one.id === tableId)?.fields.find((one) => one.id === fieldId)?.name ?? "";
    const next = removeField(schema, tableId, fieldId);
    if (!next) return;
    set(next);
    setLink(null);
    undoable(t("Deleted {name}", { name: isolate(name) }));
  };
  const grow = (tables: TableSpec[], from: SchemaSpec | undefined) => open(from ?? { version: 1, seed: schema.seed, locale: schema.locale, tables }, plural(tables.length, "Sown: {number} table", "Sown: {number} tables", { number: formatCount(tables.length) }));
  const join = (tables: TableSpec[]) => {
    const next = addTables(schema, tables);
    set(next);
    choose(next.tables[schema.tables.length]?.id ?? table.id);
    undoable(plural(tables.length, "Added {number} table", "Added {number} tables", { number: formatCount(tables.length) }));
  };
  const toProblem = () => {
    const at = grown.tables.findIndex((one) => one.errors.length || one.tableErrors.length);
    const wrong = grown.tables[at];
    if (!wrong) return;
    setView("table");
    // The table first: without a name of its own nothing can refer to it.
    choose(schema.tables[at].id, wrong.tableErrors.length ? null : wrong.errors[0].fieldId);
    if (!wide) setFront({ is: wrong.tableErrors.length ? "table" : "packet" });
    // The cursor waits in the field that has to change.
    requestAnimationFrame(() => {
      const marked = [...document.querySelectorAll<HTMLElement>('.work [aria-invalid="true"], .sheet [aria-invalid="true"]')].find((one) => one.getClientRects().length);
      // Of a group of choices it is the chosen one. (":checked" alone would also find the option inside a select.)
      (marked?.querySelector<HTMLElement>("input:checked") ?? marked ?? document.querySelector<HTMLElement>(".back-head .btn"))?.focus();
    });
  };

  // Files and pasted texts from anywhere on the page.
  const read = useCallback(
    async (first: Source) => {
      const { readSchema } = await import("@/lib/seedmill/read");
      try {
        const { schema: whole } = readSchema(first.text, first.file?.replace(/\.[^.]+$/, "") || undefined);
        // A schema of SeedMill itself leaves nothing to choose.
        if (whole) {
          setFront(null);
          open(whole, first.file ? t("Opened {name}", { name: isolate(first.file) }) : t("Opened pasted JSON"));
          return;
        }
      } catch {
        // The window says what is wrong with it.
      }
      askToRead(first);
    },
    [open, askToRead],
  );
  const intake = useIntake({
    accept: READ_FILES,
    dropText: say("Drop a schema or a sample to read its columns"),
    onFiles: ([file]) => {
      if (/json$/i.test(file.name) && file.size > READ_BYTES * 10) {
        toast.error(t("That file is too large to be a schema."));
        return;
      }
      const part = /json$/i.test(file.name) || file.size <= READ_BYTES ? file : file.slice(0, READ_BYTES);
      void part.text().then((text) => read({ text: part === file ? text : text.slice(0, text.lastIndexOf("\n") + 1), file: file.name }));
    },
  });
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || event.clipboardData?.files.length || isWriting(event.target) || document.querySelector("dialog[open]")) return;
      const text = event.clipboardData?.getData("text/plain").trim();
      if (!text) return;
      event.preventDefault();
      const packed = /^https?:\/\/\S+#(s=\S+)$/.exec(text)?.[1];
      if (packed) window.location.hash = packed;
      else void read({ text });
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [read]);

  const [edit, file, look] = [say("Edit"), say("File"), say("View")];
  useCommands([
    { id: "undo", title: say("Undo"), group: edit, keys: "mod+z", run: garden.undo, when: garden.canUndo },
    { id: "redo", title: say("Redo"), group: edit, keys: ["mod+shift+z", "mod+y"], run: garden.redo, when: garden.canRedo },
    { id: "field", title: say("Add a field"), group: edit, keys: "a", run: () => setFront({ is: "types" }), when: table.fields.length < MAX_FIELDS },
    { id: "add-table", title: say("Add table"), group: edit, keys: "t", run: newTable },
    { id: "seed", title: say("New seed"), group: edit, keys: "s", run: () => set({ ...schema, seed: randomSeed() }) },
    { id: "download", title: say(`Download ${plan.format.label}`), group: file, keys: "mod+s", run: plan.download, when: plan.problems === 0, also: "export save" },
    { id: "copy", title: say("Copy the rows"), group: file, keys: "mod+shift+c", run: plan.copyAll },
    { id: "open", title: say("Open a garden"), group: file, keys: "mod+o", run: () => setFront({ is: "open" }), also: "template saved schema" },
    { id: "read", title: say("Read a schema"), group: file, run: () => askToRead({ text: "" }), also: "import paste sql prisma typescript csv" },
    { id: "share", title: say("Save or share"), group: file, run: () => setFront({ is: "share" }), also: "link json" },
    ...VIEWS.map((one, place) => ({ id: `view-${one.id}`, title: say(one.label), group: look, keys: `alt+${place + 1}`, run: () => setView(one.id) })),
  ]);

  const tableErrors = plant.tableErrors;
  const windows = { onOpen: () => setFront({ is: "open" }), onRead: () => askToRead({ text: "" }), onShare: () => setFront({ is: "share" }) };
  const openPacket = (tableId: string, fieldId: string) => {
    choose(tableId, fieldId);
    setView("table");
    if (!wide) setFront({ is: "packet" });
  };
  const openTable = (id: string) => {
    choose(id);
    setView("table");
  };
  const back = turned ? (
    <PacketBack
      key={turned.id}
      schema={schema}
      table={table}
      field={turned}
      grown={plant}
      set={set}
      fresh={wide && fresh === turned.id}
      onType={() => setFront({ is: "types", change: turned.id })}
      onDuplicate={duplicate}
      onDelete={() => remove(turned.id)}
      onMove={(to) => move(turned.id, to)}
    />
  ) : null;

  return (
    <div className="work" data-view={view}>
      {intake.field}
      <div className="work-top">
        <div className="work-title">
          <h1>Mock data generator</h1>
          <p className="work-state">{KEEPS[keeps]}</p>
        </div>
        <SeedSettings schema={schema} grown={grown} set={set} />
        <div className="work-steps">
          <button type="button" className="icon-button" aria-label="Undo" title="Undo" disabled={!garden.canUndo} onClick={garden.undo}>
            <Undo2 size={21} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" aria-label="Redo" title="Redo" disabled={!garden.canRedo} onClick={garden.redo}>
            <Redo2 size={21} aria-hidden="true" />
          </button>
        </div>
        <div className="work-files">
          <Files look="btn small plain" {...windows} />
        </div>
        <Flyout className="icon-button work-more" label="Open, read or save" title="Open, read or save" button={<MoreHorizontal size={22} aria-hidden="true" />} sheetClass="work-menu">
          <Files look="choice" {...windows} />
        </Flyout>
      </div>

      <div className="work-tabs">
        <div className="tables" role="group" aria-label="Tables">
          {schema.tables.map((one, place) => {
            const wrong = grown.tables[place].errors.length + grown.tables[place].tableErrors.length > 0;
            return (
              <button key={one.id} type="button" aria-pressed={place === index} onClick={() => choose(one.id)}>
                {wrong ? <CircleAlert size={16} aria-label={t("needs a look")} /> : null}
                <span data-user-content="">{one.name.trim() || t("unnamed")}</span>
                <small className="numbers" translate="no">
                  {formatCount(grown.tables[place].rows)}
                </small>
              </button>
            );
          })}
          <Act className="tables-add" reason={schema.tables.length >= MAX_TABLES && "A schema can have at most 12 tables."} onClick={newTable}>
            <Plus size={18} aria-hidden="true" />
            Add table
          </Act>
        </div>
        <fieldset className="choices views">
          <legend className="unseen">View</legend>
          {VIEWS.map((one) => (
            <label key={one.id}>
              <input type="radio" className="unseen" name="view" checked={view === one.id} onChange={() => setView(one.id)} />
              <span>{one.label}</span>
            </label>
          ))}
        </fieldset>
      </div>

      {view === "table" ? (
        <div className="work-table">
          <TableSettings schema={schema} table={table} errors={tableErrors} set={set} onDuplicate={copyTable} onDelete={dropTable} />
          <button type="button" className="btn small work-set" onClick={() => setFront({ is: "table" })}>
            <Settings2 size={18} aria-hidden="true" />
            Table and seed
          </button>
          <Act className="btn small" reason={table.fields.length >= MAX_FIELDS && "A table can have at most 200 fields."} onClick={() => setFront({ is: "types" })}>
            <Plus size={18} aria-hidden="true" />
            Add a field
          </Act>
          <TableProblems errors={tableErrors} />
        </div>
      ) : null}

      <div className="work-main">
        {view === "relations" ? (
          <RelationsView schema={schema} tables={grown.tables} selected={link?.field ?? null} onLink={(tableId, fieldId) => setLink({ table: tableId, field: fieldId })} onAddTable={newTable} onTable={openTable} />
        ) : view === "file" ? (
          <FileView plan={plan} options={options} />
        ) : (
          <>
            <Crop
              key={table.id}
              spec={table}
              table={plant}
              selected={view === "table" && (wide || front?.is === "packet") ? (turned?.id ?? null) : null}
              cell={cell}
              onCell={pickCell}
              onField={(id) => openPacket(table.id, id)}
              onMove={move}
              onAdd={() => setFront({ is: "types" })}
            />
            <CellStrip spec={table} tables={grown.tables} index={index} cell={cell} onCell={pickCell} onFollow={follow} />
          </>
        )}
      </div>

      <aside className="work-side" aria-label="Settings">
        {view === "table" ? (
          !mounted || wide ? (
            back
          ) : null
        ) : view === "relations" ? (
          <RelationsPanel schema={schema} tables={grown.tables} index={index} selected={link} set={set} onLink={linkUp} onUnlink={unlink} onShow={openPacket} />
        ) : view === "weeds" ? (
          <WeedsPanel key={table.id} schema={schema} table={table} index={index} grown={plant} set={set} onCell={pickCell} />
        ) : (
          <FileSide plan={plan} options={options} many={schema.tables.length} toDisk={toDisk} onOptions={setOptions} onToDisk={setToDisk} />
        )}
      </aside>

      <HarvestBar plan={plan} options={options} many={schema.tables.length} toDisk={toDisk} onOptions={setOptions} onProblem={toProblem} />

      {front?.is === "open" ? <OpenDialog onClose={close("open")} onPick={intake.pick} onTemplate={(template) => open(planted(template, schema), t("Opened {name}", { name: isolate(t(template.name)) }))} onSaved={(next, name) => open(next, t("Opened “{name}”", { name: isolate(name) }))} /> : null}
      {front?.is === "share" ? <ShareDialog schema={schema} onClose={close("share")} /> : null}
      {front?.is === "read" ? <ReadDialog key={front.number} first={front.first} tables={schema.tables.length} untouched={untouched} onPick={intake.pick} onGrow={grow} onAdd={join} onClose={close("read")} /> : null}
      {front?.is === "types" ? <TypeRack title={front.change ? "Change field type" : "Add a field"} current={front.change ? table.fields.find((one) => one.id === front.change)?.type : undefined} onClose={close("types")} onPick={(type) => (front.change ? change(type, front.change) : add(type))} /> : null}
      {front?.is === "table" ? (
        <Modal title="Table and seed" className="sheet" onClose={close("table")}>
          <TableProblems errors={tableErrors} />
          <TableSettings schema={schema} table={table} errors={tableErrors} set={set} onDuplicate={copyTable} onDelete={dropTable} />
          <SeedSettings schema={schema} grown={grown} set={set} />
        </Modal>
      ) : null}
      {front?.is === "packet" && !wide ? (
        <Modal title="Back of the packet" className="sheet" onClose={close("packet")}>
          {back}
        </Modal>
      ) : null}
    </div>
  );
}

/** What is wrong with the open table itself: its name or how many rows it has. */
function TableProblems({ errors }: { errors: readonly string[] }) {
  return errors.map((error) => (
    <p key={error} className="problem" role="alert">
      <CircleAlert size={19} aria-hidden="true" />
      <span translate="no">{diagnostic(error)}</span>
    </p>
  ));
}

type FilesProps = { look: string; onOpen: () => void; onRead: () => void; onShare: () => void };

/** The ways in and out for a whole schema: as buttons in a row, or in a sheet on a phone. */
function Files({ look, onOpen, onRead, onShare }: FilesProps) {
  const run = (act: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
    closeFlyout(event.currentTarget);
    act();
  };
  return (
    <>
      <button type="button" className={look} onClick={run(onOpen)}>
        <FolderOpen size={19} aria-hidden="true" />
        Open
      </button>
      <button type="button" className={look} onClick={run(onRead)}>
        <ScanText size={19} aria-hidden="true" />
        Read a schema
      </button>
      <button type="button" className={look} onClick={run(onShare)}>
        <Share2 size={19} aria-hidden="true" />
        Save or share
      </button>
    </>
  );
}

/** Whether the work is kept. */
const KEEPS = {
  refused: "This browser keeps nothing. Save the schema as a file.",
  nothing: "An example to change as you like",
  saving: "Saving",
  saved: "Saved on this device",
};

type FileSideProps = { plan: HarvestPlan; options: ExportOptions; many: number; toDisk: boolean; onOptions: (next: ExportOptions) => void; onToDisk: (next: boolean) => void };

/** The settings of the file, with the size it would have in every format. */
function FileSide({ plan, ...props }: FileSideProps) {
  const formats = useFormats();
  const { tables, problems } = plan;
  const { options } = props;
  const [sizes, setSizes] = useState<Partial<Record<FormatId, number>>>({});
  const [exact, setExact] = useState(true);
  useEffect(() => {
    if (!formats || problems) return;
    let active = true;
    const wait = setTimeout(async () => {
      const next: Partial<Record<FormatId, number>> = {};
      let counted = true;
      for (const { id } of FORMATS) {
        // One format at a time, so that the page can answer in between.
        await new Promise((go) => setTimeout(go));
        if (!active) return;
        const size = formats.estimateSize([...tables], { ...options, format: id });
        next[id] = size.bytes;
        counted &&= size.exact;
      }
      setSizes(next);
      setExact(counted);
    }, 250);
    return () => {
      active = false;
      clearTimeout(wait);
    };
  }, [formats, tables, problems, options]);
  return <FileSettings {...props} sizes={problems ? {} : sizes} exact={exact} table={tables[0]} />;
}
