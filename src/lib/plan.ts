// Where the tables of a schema stand on the plan, and how the lines between them run.
// Tables stand in layers: what is pointed to comes first. A line that passes a layer gets a lane of its own there.

export interface PlanTable {
  /** Columns that are written on it. */
  lines: number;
}
export interface PlanLink {
  child: number;
  parent: number;
  /** The place of the key and of the column it points to among the lines of their tables. */
  childLine: number;
  parentLine: number;
}
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Line {
  path: string;
  /** Where it leaves the parent and where it reaches the child. */
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** The way it runs at both ends: to the right, or down. A key into its own table comes back from the right. */
  way: "right" | "down" | "back";
}
export interface Plan {
  boxes: Box[];
  lines: Line[];
  width: number;
  height: number;
}

export const HEAD = 56;
export const LINE = 27;
const FOOT = 10;
const LANE = 16;

interface Node {
  /** The table, or for a lane the link that passes. */
  table: number | null;
  link: number | null;
  across: number;
  /** Set once it has its place: the way along the layers, and across them. */
  at: number;
  middle: number;
}

/** Layers from left to right, or from top to bottom where there is little room. */
export function arrange(tables: readonly PlanTable[], links: readonly PlanLink[], down = false): Plan {
  const width = down ? 160 : 216;
  const between = down ? 62 : 104;
  const beside = down ? 18 : 26;
  const height = (table: PlanTable): number => HEAD + table.lines * LINE + FOOT;
  const outer = links.map((link, index) => ({ ...link, index })).filter((link) => link.child !== link.parent);

  // How many tables stand before each one.
  const depth = tables.map(() => -1);
  const depthOf = (table: number, way: number[] = []): number => {
    if (depth[table] >= 0) return depth[table];
    if (way.includes(table)) return 0;
    const before = outer.filter((link) => link.child === table).map((link) => depthOf(link.parent, [...way, table]) + 1);
    depth[table] = Math.max(0, ...before);
    return depth[table];
  };
  tables.forEach((_, table) => depthOf(table));
  // A table that needs nothing moves up to the ones that need it.
  tables.forEach((_, table) => {
    const after = outer.filter((link) => link.parent === table).map((link) => depth[link.child]);
    if (after.length && !outer.some((link) => link.child === table)) depth[table] = Math.min(...after) - 1;
  });

  const layers: Node[][] = Array.from({ length: Math.max(1, ...depth.map((one) => one + 1)) }, () => []);
  const nodeOf: Node[] = [];
  const alone: number[] = [];
  tables.forEach((table, index) => {
    const node: Node = { table: index, link: null, across: down ? width : height(table), at: 0, middle: 0 };
    nodeOf[index] = node;
    if (outer.some((link) => link.child === index || link.parent === index)) layers[depth[index]].push(node);
    else alone.push(index);
  });
  const lanes: Node[][] = links.map(() => []);
  for (const link of outer) {
    for (let layer = depth[link.parent] + 1; layer < depth[link.child]; layer++) {
      const lane: Node = { table: null, link: link.index, across: LANE, at: 0, middle: 0 };
      layers[layer].push(lane);
      lanes[link.index].push(lane);
    }
  }
  const lengthOf = (layer: readonly Node[]): number => layer.reduce((sum, node) => sum + node.across, 0) + Math.max(0, layer.length - 1) * beside;
  // Tables without links go where there is most room.
  for (const index of alone) {
    const shortest = layers.reduce((best, layer) => (lengthOf(layer) < lengthOf(best) ? layer : best));
    if (shortest.length && lengthOf(shortest) + nodeOf[index].across > (down ? 360 : 620) && layers.length < (down ? 6 : 4)) layers.push([nodeOf[index]]);
    else shortest.push(nodeOf[index]);
  }

  // Neighbours next to each other, so that few lines cross.
  const chains = outer.map((link) => [nodeOf[link.parent], ...lanes[link.index], nodeOf[link.child]]);
  const near = new Map<Node, Node[]>();
  for (const chain of chains) {
    chain.forEach((node, place) => {
      near.set(node, [...(near.get(node) ?? []), ...[chain[place - 1], chain[place + 1]].filter(Boolean)]);
    });
  }
  const placeAll = (): void => {
    const longest = Math.max(...layers.map(lengthOf));
    for (const layer of layers) {
      let start = (longest - lengthOf(layer)) / 2;
      for (const node of layer) {
        node.middle = start + node.across / 2;
        start += node.across + beside;
      }
    }
  };
  placeAll();
  for (let sweep = 0; sweep < 6; sweep++) {
    for (const layer of sweep % 2 ? [...layers].reverse() : layers) {
      const wish = new Map(layer.map((node) => {
        const others = near.get(node) ?? [];
        return [node, others.length ? others.reduce((sum, other) => sum + other.middle, 0) / others.length : node.middle];
      }));
      layer.sort((a, b) => (wish.get(a) ?? 0) - (wish.get(b) ?? 0));
      placeAll();
    }
  }
  let start = 0;
  const thick: number[] = [];
  layers.forEach((layer, index) => {
    thick[index] = down ? Math.max(0, ...layer.map((node) => (node.table === null ? 0 : height(tables[node.table])))) : width;
    for (const node of layer) node.at = start;
    start += thick[index] + between;
  });

  const boxes: Box[] = tables.map((table, index) => {
    const { at, middle } = nodeOf[index];
    const tall = height(table);
    return down ? { x: middle - width / 2, y: at, width, height: tall } : { x: at, y: middle - tall / 2, width, height: tall };
  });
  const lineAt = (box: Box, line: number): number => box.y + HEAD + (line + 0.5) * LINE;
  /** Where the lines leave or reach a box from above or below: spread over its width, in the order of where they go. */
  const spread = (table: number, link: number, side: "parent" | "child"): number => {
    const mine = outer.filter((one) => one[side] === table);
    const other = side === "parent" ? "child" : "parent";
    const order = [...mine].sort((a, b) => nodeOf[a[other]].middle - nodeOf[b[other]].middle || a.index - b.index);
    const box = boxes[table];
    return box.x + (box.width * (order.findIndex((one) => one.index === link) + 1)) / (mine.length + 1);
  };
  const lines: Line[] = links.map((link, index) => {
    const parent = boxes[link.parent];
    const child = boxes[link.child];
    if (link.child === link.parent) {
      const x = parent.x + parent.width;
      const from = { x, y: lineAt(parent, link.parentLine) };
      const to = { x, y: lineAt(parent, link.childLine) };
      return { path: `M${from.x} ${from.y}C${x + 58} ${from.y} ${x + 58} ${to.y} ${to.x} ${to.y}`, from, to, way: "back" };
    }
    const from = down ? { x: spread(link.parent, index, "parent"), y: parent.y + parent.height } : { x: parent.x + parent.width, y: lineAt(parent, link.parentLine) };
    const to = down ? { x: spread(link.child, index, "child"), y: child.y } : { x: child.x, y: lineAt(child, link.childLine) };
    let path = `M${from.x} ${from.y}`;
    let last = from;
    const curve = (next: { x: number; y: number }): void => {
      const half = down ? (last.y + next.y) / 2 : (last.x + next.x) / 2;
      path += down ? `C${last.x} ${half} ${next.x} ${half} ${next.x} ${next.y}` : `C${half} ${last.y} ${half} ${next.y} ${next.x} ${next.y}`;
      last = next;
    };
    lanes[index].forEach((lane, place) => {
      const layer = depth[link.parent] + 1 + place;
      const near_ = down ? { x: lane.middle, y: lane.at } : { x: lane.at, y: lane.middle };
      const far = down ? { x: lane.middle, y: lane.at + thick[layer] } : { x: lane.at + thick[layer], y: lane.middle };
      curve(near_);
      path += `L${far.x} ${far.y}`;
      last = far;
    });
    curve(to);
    return { path, from, to, way: down ? "down" : "right" };
  });
  const right = Math.max(0, ...boxes.map((box) => box.x + box.width)) + (links.some((link) => link.child === link.parent) ? 48 : 0);
  return { boxes, lines, width: right, height: Math.max(0, ...boxes.map((box) => box.y + box.height), ...layers.flat().map((node) => (down ? 0 : node.middle + node.across / 2))) };
}
