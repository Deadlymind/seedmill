import { describe, expect, it } from "vitest";
import { arrange, type Box, type PlanLink } from "./plan";
import { relationsOf } from "./seedmill/relations";
import { TEMPLATES } from "./seedmill/templates";
import { growGarden } from "./seedmill/weeds";

const link = (child: number, parent: number): PlanLink => ({ child, parent, childLine: 1, parentLine: 0 });
const apart = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const separate = (boxes: Box[]) => boxes.every((a, i) => boxes.every((b, j) => i === j || apart(a, b)));

describe("arrange", () => {
  it("puts what is pointed to first", () => {
    // customers, orders, products, items: items point to orders and products, orders to customers.
    const tables = [{ lines: 1 }, { lines: 2 }, { lines: 1 }, { lines: 3 }];
    const links = [link(1, 0), link(3, 1), link(3, 2)];
    const wide = arrange(tables, links);
    expect(wide.boxes.map((box) => box.x)).toEqual([0, 320, 320, 640]);
    expect(separate(wide.boxes)).toBe(true);
    const tall = arrange(tables, links, true);
    const tops = tall.boxes.map((box) => box.y);
    expect(tops[0]).toBeLessThan(tops[1]);
    expect(tops[1]).toBe(tops[2]);
    expect(tops[2]).toBeLessThan(tops[3]);
    expect(separate(tall.boxes)).toBe(true);
  });

  it("lets every line begin at the parent and end at the child", () => {
    for (const template of TEMPLATES) {
      const { tables } = growGarden({ version: 1, seed: "plan", locale: "en-US", tables: template.build() });
      const links = relationsOf(tables).map(({ child, parent }, index) => ({ child, parent, childLine: 1 + (index % 2), parentLine: 0 }));
      for (const down of [false, true]) {
        const plan = arrange(tables.map(() => ({ lines: 3 })), links, down);
        expect(separate(plan.boxes), template.id).toBe(true);
        plan.lines.forEach((line, index) => {
          const parent = plan.boxes[links[index].parent];
          const child = plan.boxes[links[index].child];
          if (down && links[index].child !== links[index].parent) {
            expect(line.from.y).toBe(parent.y + parent.height);
            expect(line.to.y).toBe(child.y);
            expect(line.to.y).toBeGreaterThan(line.from.y);
          } else {
            expect(line.from.x).toBe(parent.x + parent.width);
            expect(line.to.x).toBe(links[index].child === links[index].parent ? child.x + child.width : child.x);
          }
          expect(line.path).not.toContain("NaN");
        });
        for (const box of plan.boxes) {
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(plan.width);
          expect(box.y + box.height).toBeLessThanOrEqual(plan.height);
        }
      }
    }
  });

  it("leads a long line past the tables in between", () => {
    // 0 <- 1 <- 2, and 2 also points to 0.
    const plan = arrange([{ lines: 2 }, { lines: 2 }, { lines: 3 }], [link(1, 0), link(2, 1), link(2, 0)]);
    const middle = plan.boxes[1];
    const straight = /L([\d.]+) ([\d.]+)/.exec(plan.lines[2].path);
    expect(straight).not.toBeNull();
    const y = Number(straight?.[2]);
    expect(y < middle.y || y > middle.y + middle.height).toBe(true);
  });

  it("holds tables without links, one that points to itself, and none at all", () => {
    const plan = arrange([{ lines: 1 }, { lines: 2 }, { lines: 1 }], [link(1, 1)]);
    expect(separate(plan.boxes)).toBe(true);
    expect(plan.lines[0].way).toBe("back");
    expect(plan.lines[0].from.x).toBeLessThan(plan.width);
    expect(arrange([], [])).toEqual({ boxes: [], lines: [], width: 0, height: 0 });
    const many = arrange(Array.from({ length: 12 }, () => ({ lines: 1 })), []);
    expect(separate(many.boxes)).toBe(true);
  });
});
