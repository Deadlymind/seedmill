/**
 * One plant for each kind of field, drawn as flat paper shapes on a square of 96 units.
 * A shape is a colour, a path and, for lines, a width. The colours are CSS variables, so the dark theme has its own.
 */
export type Paint = "leaf" | "deep" | "pale" | "red" | "wine" | "orange" | "rust" | "yellow" | "gold" | "violet" | "plum" | "blue" | "navy" | "pink" | "white" | "cream" | "brown" | "bark";
export type Shape = readonly [paint: Paint, path: string, line?: number];

export interface Plant {
  /** What it is, for people who cannot see it. */
  name: string;
  /** The colour of the paper behind it. */
  ground: "butter" | "blush" | "sky" | "mint" | "lilac" | "peach";
  shapes: readonly Shape[];
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** An ellipse, turned by some degrees. */
export const oval = (x: number, y: number, rx: number, ry = rx, turn = 0): string => {
  const dx = r1(rx * Math.cos(rad(turn)));
  const dy = r1(rx * Math.sin(rad(turn)));
  return `M${r1(x - dx)} ${r1(y - dy)}A${rx} ${ry} ${turn} 1 0 ${r1(x + dx)} ${r1(y + dy)}A${rx} ${ry} ${turn} 1 0 ${r1(x - dx)} ${r1(y - dy)}Z`;
};
export const dots = (points: readonly (readonly [number, number])[], r: number): string => points.map(([x, y]) => oval(x, y, r)).join("");

/** A leaf from one point to another. `bend` moves it to one side, `wide` makes it wider. */
export const leaf = (x1: number, y1: number, x2: number, y2: number, wide: number, bend = 0): string => {
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = -(y2 - y1) / length;
  const ny = (x2 - x1) / length;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const side = (by: number): string => `${r1(mx + nx * by)} ${r1(my + ny * by)}`;
  return `M${x1} ${y1}Q${side(bend + wide)} ${x2} ${y2}Q${side(bend - wide)} ${x1} ${y1}Z`;
};

/** A point at a distance from the middle, 0 degrees is up. */
export const at = (x: number, y: number, distance: number, degrees: number): [number, number] => [r1(x + distance * Math.sin(rad(degrees))), r1(y - distance * Math.cos(rad(degrees)))];

/** Petals around a middle. */
export const petals = (x: number, y: number, count: number, from: number, to: number, wide: number, start = 0): string =>
  Array.from({ length: count }, (_, i) => {
    const turn = start + (i * 360) / count;
    const [cx, cy] = at(x, y, (from + to) / 2, turn);
    return oval(cx, cy, r1((to - from) / 2), wide, r1(turn - 90));
  }).join("");

const stem = (path: string, width = 3.5): Shape => ["deep", path, width];

/** A spear of asparagus that ends at `top`. */
const spear = (x: number, top: number): Shape[] => [
  ["leaf", `M${x - 6} 90V${top + 14}Q${x - 6} ${top + 4} ${x} ${top - 4}Q${x + 6} ${top + 4} ${x + 6} ${top + 14}V90Z`],
  ["violet", `M${x - 5.6} ${top + 11}Q${x - 5} ${top + 3} ${x} ${top - 4}Q${x + 5} ${top + 3} ${x + 5.6} ${top + 11}Q${x} ${top + 6} ${x - 5.6} ${top + 11}Z`],
  ["deep", Array.from({ length: Math.floor((76 - top) / 14) }, (_, i) => `M${x - 3.5} ${top + 28 + i * 14}l3.5 -7l3.5 7z`).join("")],
];

const bell = (x: number, y: number, s: number): Shape[] => [
  ["violet", `M${x} ${y}C${r1(x - 9 * s)} ${y} ${r1(x - 7 * s)} ${r1(y + 14 * s)} ${r1(x - 12 * s)} ${r1(y + 21 * s)}L${r1(x - 6 * s)} ${r1(y + 18.5 * s)}L${x} ${r1(y + 24 * s)}L${r1(x + 6 * s)} ${r1(y + 18.5 * s)}L${r1(x + 12 * s)} ${r1(y + 21 * s)}C${r1(x + 7 * s)} ${r1(y + 14 * s)} ${r1(x + 9 * s)} ${y} ${x} ${y}Z`],
  ["plum", `M${x} ${r1(y + 4 * s)}V${r1(y + 17 * s)}`, r1(1.8 * s)],
  ["leaf", `M${r1(x - 6 * s)} ${r1(y + 3 * s)}Q${x} ${r1(y - 7 * s)} ${r1(x + 6 * s)} ${r1(y + 3 * s)}Q${x} ${r1(y - 1 * s)} ${r1(x - 6 * s)} ${r1(y + 3 * s)}Z`],
];

/** The scales of an artichoke, one row in front of the other. */
const scales = (row: number, xs: readonly number[], w: number, h: number): string => xs.map((x) => `M${x - w} ${row}Q${x - w - 1} ${row - h * 0.7} ${x} ${row - h}Q${x + w + 1} ${row - h * 0.7} ${x + w} ${row}Q${x} ${row + 9} ${x - w} ${row}Z`).join("");

export const PLANTS: Record<string, Plant> = {
  row_number: {
    name: "Peas in a pod",
    ground: "butter",
    shapes: [
      ["deep", "M7 46Q14 24 48 26Q80 26 90 34Q72 62 40 62Q16 62 7 46Z"],
      ["pale", dots([[21, 48], [76, 40]], 8)],
      ["pale", dots([[35, 50], [49, 49.5], [63, 46.5]], 9.5)],
      ["white", dots([[32.5, 46], [46.5, 45], [60.5, 42]], 2)],
      ["leaf", "M7 46Q30 60 54 57Q76 54 90 34Q86 74 46 77Q14 78 7 46Z"],
      ["pale", "M18 60Q40 72 66 64", 2.2],
      stem("M90 34Q94 24 86 17", 4),
      ["deep", "M86 17Q76 8 72 18Q71 25 77 24", 2.4],
    ],
  },
  auto_increment: {
    name: "Asparagus, each spear longer than the last",
    ground: "lilac",
    shapes: [...spear(19, 54), ...spear(38, 40), ...spear(57, 25), ...spear(76, 10), ["cream", "M9 72H87V80H9Z"], ["gold", "M9 76H87", 1.6], ["cream", "M46 76Q36 62 32 71Q32 79 46 76Q58 90 62 81Q60 72 46 76Z"]],
  },
  uuid_v4: {
    name: "Pomegranate",
    ground: "mint",
    shapes: [
      ["wine", "M37 27L32 9L42 17L48 6L54 17L64 9L59 27Z"],
      ["red", oval(48, 55, 34)],
      ["wine", "M66 26A34 34 0 0 1 50 88.9A40 40 0 0 0 66 26Z"],
      ["cream", "M24 54Q28 34 48 36Q68 38 68 56Q66 76 46 76Q26 74 24 54Z"],
      ["pink", dots([[36, 46], [48, 44], [59, 49], [31, 57], [42, 56], [53, 58], [62, 61], [38, 67], [50, 69]], 4.9)],
      ["red", dots([[37, 47], [49, 45], [60, 50], [32, 58], [43, 57], [54, 59], [63, 62], [39, 68], [51, 70]], 2.3)],
    ],
  },
  uuid_v7: {
    name: "Artichoke",
    ground: "peach",
    shapes: [
      ["deep", "M42 74H54V93H42Z"],
      ["violet", scales(30, [48], 11, 24)],
      ["deep", scales(38, [34, 62], 11, 25)],
      ["leaf", scales(44, [48], 13, 26)],
      ["deep", scales(54, [25, 71], 11, 26)],
      ["leaf", scales(58, [36, 60], 12, 25)],
      ["pale", scales(67, [48], 13, 25)],
      ["leaf", scales(73, [28, 68], 12, 23)],
      ["pale", scales(79, [40, 57], 11, 20)],
      ["violet", "M46 45l2 -6l2 6zM34.5 39.500l1.5 -5l1.5 5zM58.5 39.500l1.5 -5l1.5 5zM46 48.500l2 -5l2 5z"],
    ],
  },
  foreign_key: {
    name: "Two cherries on one stem",
    ground: "sky",
    shapes: [
      ["leaf", leaf(56, 13, 91, 23, 15)],
      ["deep", "M60 15Q76 17 87 22", 1.8],
      stem("M56 12Q40 26 31 54"),
      stem("M56 12Q68 34 69 56"),
      ["red", oval(30, 68, 19)],
      ["red", oval(69, 71, 18)],
      ["wine", "M40 52.200A19 19 0 0 1 31 86.900A24 24 0 0 0 40 52.200ZM78.5 55.700A18 18 0 0 1 70 88.900A23 23 0 0 0 78.5 55.700Z"],
      ["pink", "M18 65Q20 57 26 55M58 68Q60 61 66 59", 3],
    ],
  },
  first_name: {
    name: "Daisy",
    ground: "sky",
    shapes: [
      stem("M48 40Q50 66 47 93"),
      ["leaf", leaf(48, 86, 19, 66, 8)],
      ["leaf", leaf(48, 80, 78, 60, 8)],
      ["white", petals(48, 35, 13, 8, 31, 6)],
      ["yellow", oval(48, 35, 11)],
      ["gold", dots([[45, 39], [50, 40], [53, 36], [49, 35]], 1.5)],
    ],
  },
  last_name: {
    name: "Tulip",
    ground: "butter",
    shapes: [
      stem("M48 50V93", 4),
      ["leaf", "M47 93Q18 80 22 42Q42 58 47 93Z"],
      ["deep", "M49 93Q80 82 76 48Q54 62 49 93Z"],
      ["pink", "M26 17Q34 26 40 22L56 22Q62 26 70 17Q78 56 48 58Q18 56 26 17Z"],
      ["red", "M48 9Q66 28 58 52Q48 62 38 52Q30 28 48 9Z"],
      ["pink", "M48 19Q51 34 48 48", 2.2],
    ],
  },
  full_name: {
    name: "Cornflower",
    ground: "butter",
    shapes: [
      stem("M48 50Q46 72 49 93"),
      ["leaf", leaf(48, 88, 24, 58, 5)],
      ["leaf", leaf(48, 82, 71, 56, 5)],
      ["blue", Array.from({ length: 9 }, (_, i) => {
        const turn = i * 40;
        const p = (d: number, by: number): string => at(48, 32, d, turn + by).join(" ");
        return `M${p(5, 0)}L${p(27, -19)}L${p(22, -10)}L${p(30, -5)}L${p(24, 0)}L${p(30, 6)}L${p(22, 11)}L${p(27, 19)}Z`;
      }).join("")],
      ["navy", petals(48, 32, 9, 5, 14, 2.4, 20)],
      ["violet", oval(48, 32, 7)],
      ["leaf", "M41 52Q48 44 55 52L52 62H44Z"],
    ],
  },
  username: {
    name: "Poppy",
    ground: "mint",
    shapes: [
      stem("M48 52Q54 72 46 93"),
      ["leaf", "M48 92Q30 90 20 74L30 76L25 65L36 72L35 62Q46 74 48 92Z"],
      ["wine", oval(29, 34, 20, 19)],
      ["wine", oval(67, 34, 20, 19)],
      ["red", oval(48, 21, 23, 17)],
      ["red", oval(48, 46, 25, 17)],
      ["bark", oval(48, 34, 8)],
      ["bark", petals(48, 34, 10, 9, 15, 1.3)],
      ["pale", oval(48, 34, 4)],
    ],
  },
  email: {
    name: "Dandelion that sends its seeds",
    ground: "sky",
    shapes: [
      stem("M40 44Q44 70 38 93", 3),
      ["leaf", "M38 93Q22 92 9 78L18 79L14 70L24 75L24 67Q36 78 38 93Z"],
      ["white", Array.from({ length: 14 }, (_, i) => `M38 40L${at(38, 40, 24, i * 25.7).join(" ")}`).join(""), 1.8],
      ["white", petals(38, 40, 14, 21, 28, 3.4)],
      ["bark", dots(Array.from({ length: 10 }, (_, i) => at(38, 40, 7, i * 36)), 1.5)],
      ["pale", oval(38, 40, 5.5)],
      ["white", "M74 30L68 40M86 14L79 22M88 45L81 52", 1.8],
      ["white", petals(74, 30, 5, 0, 8, 1.6, -60) + petals(86, 14, 5, 0, 7, 1.5, -60) + petals(88, 45, 5, 0, 7, 1.5, -60)],
      ["bark", dots([[67.5, 41], [78.5, 22.5], [80.5, 52.5]], 1.7)],
    ],
  },
  phone: {
    name: "Bellflower",
    ground: "peach",
    shapes: [stem("M20 93Q14 34 44 13Q66 4 82 22", 3.5), ["leaf", leaf(17, 62, 42, 74, 7)], ["leaf", leaf(17, 76, 2, 58, 6)], stem("M36 18V30M59 9V18", 2.6), ...bell(82, 24, 1), ...bell(59, 20, 1.250), ...bell(36, 32, 1.1)],
  },
  company: {
    name: "Wheat",
    ground: "sky",
    shapes: [
      ["gold", "M48 93Q50 60 48 30", 3],
      ["gold", "M48 24V4M40 28L32 8M56 28L64 8M36 42L22 20M60 42L74 20M34 56L16 36M62 56L80 36", 1.6],
      ["yellow", leaf(48, 34, 48, 12, 9)],
      ["yellow", leaf(47, 44, 34, 24, 8) + leaf(47, 58, 30, 38, 8) + leaf(47, 71, 29, 52, 8)],
      ["gold", leaf(49, 44, 62, 24, 8) + leaf(49, 58, 66, 38, 8) + leaf(49, 71, 67, 52, 8)],
    ],
  },
  job_title: {
    name: "Bell pepper",
    ground: "lilac",
    shapes: [
      ["orange", "M20 46Q18 25 36 27Q44 24 48 30Q52 24 60 27Q78 25 76 46Q75 72 63 84Q56 91 48 85Q40 91 33 84Q21 72 20 46Z"],
      ["yellow", "M48 30Q60 34 60 58Q58 78 48 85Q38 78 36 58Q36 34 48 30Z"],
      ["white", "M28 42Q26 52 30 62", 3],
      ["deep", "M36 27Q42 36 48 31Q54 36 60 27Q52 21 48 23Q44 21 36 27Z"],
      ["deep", "M48 26Q46 14 56 8", 5],
    ],
  },
  street_address: {
    name: "Leek",
    ground: "blush",
    shapes: [
      ["cream", "M42 84Q36 92 38 95M46 85V95M50 85V95M54 84Q60 92 58 95", 1.8],
      ["deep", "M42 50Q30 36 8 34Q12 20 30 24Q44 30 48 50Z"],
      ["deep", "M54 50Q66 36 88 34Q84 20 66 24Q52 30 48 50Z"],
      ["leaf", "M42 50Q34 26 24 8Q42 6 48 30L54 50Z"],
      ["pale", "M54 50Q62 26 74 6Q54 6 48 30L42 50Z"],
      ["white", "M40 56Q41 46 48 40Q55 46 56 56L57 80Q48 90 39 80Z"],
      ["pale", "M40 56Q41 46 48 40Q55 46 56 56Q48 66 40 56Z"],
      ["pale", "M45 64V82M51 64V82", 1.5],
    ],
  },
  city: {
    name: "Broccoli",
    ground: "peach",
    shapes: [
      ["pale", "M38 92Q42 70 26 56L36 50L46 58L50 58L60 50L70 56Q54 70 58 92Z"],
      ["leaf", "M46 90Q48 74 40 62M52 90Q52 74 58 62", 2],
      ["deep", dots([[22, 44], [74, 44], [34, 26], [62, 26]], 15)],
      ["leaf", dots([[48, 20], [28, 36], [68, 36]], 14) + oval(48, 42, 17)],
      ["pale", dots([[44, 15], [24, 32], [64, 32], [44, 37], [54, 44], [35, 24], [58, 22]], 2.6)],
    ],
  },
  region: {
    name: "Grapes",
    ground: "butter",
    shapes: [
      ["bark", "M50 26Q48 14 56 6", 4],
      ["leaf", "M50 20Q40 4 22 8Q26 14 16 20Q26 24 24 34Q36 36 50 20Z"],
      ["deep", "M48 20Q36 17 26 18", 1.8],
      ["plum", dots([[34, 40], [62, 40], [41, 53], [69, 53], [48, 66], [55, 79]], 10)],
      ["violet", dots([[48, 38], [27, 52], [55, 52], [34, 65], [62, 65], [41, 79], [48, 90 - 1]], 9.5)],
      ["white", dots([[45, 34], [52, 48], [31, 61], [59, 61], [38, 75], [24, 48]], 2)],
    ],
  },
  postal_code: {
    name: "Corn on the cob",
    ground: "sky",
    shapes: [
      ["yellow", "M34 58Q32 10 48 5Q64 10 62 58L58 80H38Z"],
      ["gold", [16, 25, 34, 43, 52, 61].map((y) => `M${y < 20 ? 39 : 34} ${y}H${y < 20 ? 57 : 62}`).join("") + "M41 10V70M48 5V74M55 10V70", 1.8],
      ["leaf", "M48 93Q18 84 20 38Q38 52 48 93Z"],
      ["deep", "M48 93Q78 84 76 38Q58 52 48 93Z"],
      ["pale", "M27 52Q34 68 44 86", 1.8],
    ],
  },
  country: {
    name: "Apple",
    ground: "mint",
    shapes: [
      ["red", "M48 30Q36 20 24 28Q10 40 18 64Q26 88 40 88Q46 88 48 85Q50 88 56 88Q70 88 78 64Q86 40 72 28Q60 20 48 30Z"],
      ["wine", "M72 28Q86 40 78 64Q70 88 56 88Q52 88 50 86.500Q74 72 72 28Z"],
      ["pink", "M25 42Q22 52 27 62", 3.6],
      ["bark", "M48 34Q46 20 52 10", 4],
      ["leaf", leaf(52, 18, 78, 8, 10)],
    ],
  },
  latitude: {
    name: "Cucumber, lying down",
    ground: "blush",
    shapes: [
      ["leaf", "M10 40Q8 24 26 26Q50 30 74 24Q90 22 90 36Q90 50 72 52Q48 56 26 54Q12 52 10 40Z"],
      ["pale", "M18 34Q50 40 82 31M20 44Q50 49 80 42", 2.6],
      ["deep", "M10 38Q2 36 3 28", 4],
      ["deep", oval(28, 74, 15)],
      ["pale", oval(28, 74, 12.5)],
      ["deep", oval(62, 76, 15)],
      ["pale", oval(62, 76, 12.5)],
      ["cream", petals(28, 74, 6, 3, 9, 1.9) + petals(62, 76, 6, 3, 9, 1.9, 20)],
    ],
  },
  longitude: {
    name: "Chilli, standing upright",
    ground: "sky",
    shapes: [
      ["red", "M36 24Q46 18 60 24Q68 50 56 74Q50 88 38 93Q44 74 40 56Q36 40 36 24Z"],
      ["wine", "M60 24Q68 50 56 74Q50 88 38 93Q54 74 54 52Q55 36 52 21Q57 21 60 24Z"],
      ["pink", "M43 32Q43 44 46 54", 3],
      ["leaf", "M32 26Q34 14 48 14Q62 14 64 26Q56 32 48 27Q40 32 32 26Z"],
      ["deep", "M48 15Q46 6 54 3", 4.5],
    ],
  },
  date: {
    name: "Strawberry",
    ground: "mint",
    shapes: [
      ["red", "M48 26Q72 18 80 36Q84 56 62 78Q52 90 48 92Q44 90 34 78Q12 56 16 36Q24 18 48 26Z"],
      ["wine", "M80 36Q84 56 62 78Q52 90 48 92Q70 64 70 26Q77 28 80 36Z"],
      ["yellow", dots([[28, 42], [42, 40], [56, 42], [70, 40], [35, 54], [49, 54], [63, 54], [42, 67], [56, 67], [49, 79]], 1.9)],
      ["leaf", "M48 24L30 36L28 24L14 22L30 14L48 18L66 14L82 22L68 24L66 36Z"],
      ["deep", "M48 20Q46 10 54 4", 4],
    ],
  },
  datetime: {
    name: "Morning glory",
    ground: "peach",
    shapes: [
      ["deep", "M14 92Q6 70 22 58Q40 48 34 30", 2.8],
      ["leaf", "M22 92Q2 82 8 64Q18 62 22 70Q28 62 38 66Q42 84 22 92Z"],
      ["blue", oval(56, 40, 32)],
      ["navy", "M78 17A32 32 0 0 1 60 71.800A38 38 0 0 0 78 17Z"],
      ["white", Array.from({ length: 5 }, (_, i) => leaf(56, 40, ...at(56, 40, 29, i * 72), 6)).join("")],
      ["pink", oval(56, 40, 8)],
      ["cream", oval(56, 40, 4)],
    ],
  },
  time: {
    name: "Sunflower with twelve petals",
    ground: "sky",
    shapes: [
      stem("M48 52Q50 74 46 94", 4.5),
      ["leaf", leaf(48, 86, 20, 70, 9)],
      ["leaf", leaf(48, 80, 78, 66, 9)],
      ["gold", petals(48, 36, 12, 12, 34, 6.5, 15)],
      ["yellow", petals(48, 36, 12, 12, 33, 6)],
      ["bark", oval(48, 36, 15)],
      ["rust", dots([...Array.from({ length: 8 }, (_, i) => at(48, 36, 9.5, i * 45)), ...Array.from({ length: 4 }, (_, i) => at(48, 36, 4, i * 90 + 20))], 1.7)],
    ],
  },
  boolean: {
    name: "A whole tomato and a halved one",
    ground: "butter",
    shapes: [
      ["red", oval(35, 45, 27, 25)],
      ["wine", "M52 25.500A27 25 0 0 1 34 70A36 34 0 0 0 52 25.500Z"],
      ["leaf", petals(35, 24, 5, 0, 15, 3.2, 36)],
      ["deep", "M35 24Q33 14 39 9", 4],
      ["wine", oval(65, 68, 24, 22)],
      ["red", oval(64, 67, 22.5, 20.5)],
      ["pink", oval(54, 61, 7, 6, -20) + oval(74, 61, 7, 6, 20) + oval(64, 78, 7.5, 5.5)],
      ["yellow", dots([[52, 60], [56, 63], [72, 60], [76, 62], [61, 78], [67, 78]], 1.7)],
    ],
  },
  integer: {
    name: "Radish",
    ground: "sky",
    shapes: [
      ["leaf", "M46 40Q22 34 24 6Q36 8 41 16Q46 24 46 40Z"],
      ["pale", "M48 40Q40 18 50 3Q60 14 56 28Q54 36 50 40Z"],
      ["deep", "M50 40Q54 18 78 10Q80 26 70 32Q62 38 50 40Z"],
      ["pink", "M48 36Q74 36 74 56Q74 72 54 80Q50 82 48 95Q46 82 42 80Q22 72 22 56Q22 36 48 36Z"],
      ["red", "M58 37.500Q74 41 74 56Q74 72 54 80Q52 81 51 84Q66 62 58 37.500Z"],
      ["white", "M37 77.500Q48 71 59 77.500Q56 79.5 54 80Q50 82 48 95Q46 82 42 80Q39.5 79.5 37 77.500Z"],
      ["white", "M30 52Q32 45 38 43", 3],
    ],
  },
  decimal: {
    name: "Carrot",
    ground: "mint",
    shapes: [
      ["leaf", leaf(48, 34, 26, 6, 7) + leaf(48, 34, 72, 8, 7)],
      ["deep", leaf(48, 34, 38, 2, 6) + leaf(48, 34, 60, 2, 6)],
      ["orange", "M30 38Q30 28 48 30Q66 28 66 38Q64 66 48 95Q32 66 30 38Z"],
      ["rust", "M58 30Q66 32 66 38Q64 66 48 95Q58 64 58 30Z"],
      ["rust", "M31 45H42M52 54H62M35 62H45M50 71H57", 2.4],
    ],
  },
  currency: {
    name: "Honesty, whose pods look like silver coins",
    ground: "lilac",
    shapes: [
      ["bark", "M46 94Q50 60 46 18M48 66Q62 58 70 44M47 52Q36 48 26 36M47 78Q34 76 24 66", 2.6],
      ["cream", oval(46, 16, 12, 13) + oval(72, 36, 12, 13, 20) + oval(24, 30, 12, 13, -20) + oval(21, 62, 11, 12, -10) + oval(70, 66, 11, 12, 15)],
      ["white", oval(46, 16, 9, 10) + oval(72, 36, 9, 10, 20) + oval(24, 30, 9, 10, -20) + oval(21, 62, 8, 9, -10) + oval(70, 66, 8, 9, 15)],
      ["brown", dots([[44, 13], [49, 18], [70, 33], [75, 38], [22, 27], [26, 33], [19, 60], [23, 65], [68, 63], [72, 69]], 1.9)],
      ["bark", "M61 58L70 66", 2.4],
    ],
  },
  percentage: {
    name: "Orange with one slice taken out",
    ground: "sky",
    shapes: [
      ["orange", "M46 50L46 14A36 36 0 1 0 82 50Z"],
      ["cream", "M46 50L46 18.500A31.5 31.5 0 1 0 77.5 50Z"],
      ["orange", Array.from({ length: 6 }, (_, i) => {
        const p = (d: number, by: number): string => at(46, 50, d, 90 + i * 45 + by).join(" ");
        return `M${p(5, 22)}L${p(26, 5)}Q${p(31, 22.5)} ${p(26, 40)}Z`;
      }).join("")],
      ["orange", "M54 42L54 6A36 36 0 0 1 90 42Z"],
      ["cream", "M54 42L54 10.500A31.5 31.5 0 0 1 85.5 42Z"],
      ["yellow", "M58.5 37L58.5 15.500Q71 17 79.5 30Z"],
      ["yellow", "M61 39L81.5 39L80.5 33Z"],
    ],
  },
  custom_list: {
    name: "Berries of every kind",
    ground: "mint",
    shapes: [
      ["bark", "M50 50Q54 26 48 6M52 34Q66 30 74 34M51 40Q36 32 26 34M50 48Q38 56 34 62M50 48Q62 54 68 64", 2.6],
      ["leaf", leaf(48, 14, 18, 8, 8) + leaf(50, 18, 80, 12, 8)],
      ["red", oval(24, 40, 13)],
      ["blue", oval(76, 42, 13)],
      ["gold", oval(50, 56, 12)],
      ["violet", oval(30, 74, 14)],
      ["pink", oval(68, 76, 14)],
      ["navy", petals(76, 40, 5, 0, 5, 1.5)],
      ["white", dots([[19, 36], [71, 37], [45, 52], [25, 69], [63, 71]], 2.4)],
      ["wine", oval(24, 46, 2.2) + oval(50, 62, 2)],
    ],
  },
  lorem_words: {
    name: "Lettuce",
    ground: "blush",
    shapes: [
      ["leaf", "M48 90Q28 94 20 80Q6 78 10 62Q2 48 16 40Q14 24 30 24Q36 10 48 18Q60 10 66 24Q82 24 80 40Q94 48 86 62Q90 78 76 80Q68 94 48 90Z"],
      ["pale", "M48 84Q34 86 28 74Q18 70 22 58Q18 46 30 42Q34 30 48 34Q62 30 66 42Q78 46 74 58Q78 70 68 74Q62 86 48 84Z"],
      ["leaf", "M48 78Q38 78 36 68Q30 62 36 54Q40 46 48 50Q56 46 60 54Q66 62 60 68Q58 78 48 78Z"],
      ["pale", "M48 74Q42 72 42 64Q44 56 50 58Q56 62 54 68Q52 73 48 74Z"],
      ["white", "M48 88V80M30 78L36 70M66 78L60 70M22 56L32 58M74 56L64 58", 2],
    ],
  },
  lorem_sentence: {
    name: "Ivy",
    ground: "butter",
    shapes: [
      ["bark", "M8 90Q22 58 40 58Q62 58 60 36Q60 16 88 8", 3],
      ["leaf", "M22 66L8 60L10 48L2 38L16 38L22 28L30 40L42 42L34 52L34 64Z"],
      ["deep", "M46 58L34 70L36 82L50 78L58 90L64 78L78 74L68 66L66 54L56 60Z"],
      ["leaf", "M60 34L46 30L46 20L36 12L50 12L56 2L64 14L76 14L68 26L70 36Z"],
      ["deep", "M76 14L74 28L82 32L84 44L90 34L95 22L88 14Z"],
      ["pale", "M22 64L22 38M60 58L56 80M60 32L56 12", 1.8],
    ],
  },
  lorem_paragraph: {
    name: "Cabbage",
    ground: "lilac",
    shapes: [
      ["deep", "M48 92Q14 94 8 62Q2 34 22 22Q18 50 48 92Z"],
      ["deep", "M48 92Q82 94 88 62Q94 34 74 22Q78 50 48 92Z"],
      ["leaf", oval(48, 48, 34, 38)],
      ["pale", "M48 86Q26 78 24 48Q24 22 48 12Q72 22 72 48Q70 78 48 86Z"],
      ["white", "M48 88V20M48 74Q36 68 32 54M48 74Q60 68 64 54M48 56Q40 52 36 40M48 56Q56 52 60 40", 2.4],
      ["leaf", "M28 34Q34 18 48 12Q40 26 28 34ZM68 34Q62 18 48 12Q56 26 68 34Z"],
    ],
  },
  product_name: {
    name: "Pumpkin",
    ground: "mint",
    shapes: [
      ["rust", oval(20, 57, 15, 24) + oval(76, 57, 15, 24)],
      ["orange", oval(32, 56, 16, 29) + oval(64, 56, 16, 29)],
      ["gold", oval(48, 56, 14, 31)],
      ["deep", "M43 28Q44 16 38 8L49 5Q53 16 54 28Q48 32 43 28Z"],
      ["leaf", "M54 22Q66 6 78 14Q88 22 80 28Q74 30 75 23", 2.6],
      ["cream", "M41 42Q39 54 41 66", 2.4],
    ],
  },
  color: {
    name: "Pansy",
    ground: "peach",
    shapes: [
      stem("M50 60Q46 78 50 94"),
      ["leaf", leaf(49, 88, 76, 74, 8)],
      ["plum", oval(34, 24, 18, 17) + oval(62, 24, 18, 17)],
      ["violet", oval(24, 44, 18, 15, 15) + oval(72, 44, 18, 15, -15)],
      ["yellow", "M48 36Q74 42 70 60Q62 76 48 71Q34 76 26 60Q22 42 48 36Z"],
      ["plum", "M48 42L36 58L42 56L43 64L48 58L53 64L54 56L60 58ZM42 40L26 40L34 45L28 50ZM54 40L70 40L62 45L68 50Z"],
      ["white", oval(48, 41, 4)],
    ],
  },
  regex: {
    name: "Cactus",
    ground: "blush",
    shapes: [
      ["leaf", "M36 72V26Q36 10 48 10Q60 10 60 26V72Z"],
      ["leaf", "M36 54H26Q14 54 14 42V36Q14 29 20 29Q26 29 26 36V41Q26 43 28 43H36ZM60 48H68Q70 48 70 46V32Q70 25 76 25Q82 25 82 32V46Q82 59 70 59H60Z"],
      ["deep", "M52 11Q60 14 60 26V72H52Z"],
      ["white", "M42 22l0 6M39.5 25h5M54 32l0 6M51.5 35h5M42 42l0 6M39.5 45h5M54 52l0 6M51.5 55h5M20 36v5M76 34v5", 1.7],
      ["pink", petals(48, 9, 5, 0, 8, 2.6)],
      ["rust", "M28 70H68L63 94H33Z"],
      ["orange", "M25 66H71V75H25Z"],
    ],
  },
  url: {
    name: "Runner beans",
    ground: "sky",
    shapes: [
      ["deep", "M16 94Q6 62 30 48Q58 34 50 4", 3],
      ["leaf", "M28 50Q14 46 6 26Q26 22 32 34Q34 42 28 50Z"],
      ["leaf", "M46 34Q60 38 74 24Q70 10 54 14Q46 20 46 34Z"],
      ["deep", "M42 42Q46 48 45 54M30 48Q32 56 28 62", 2.4],
      ["pale", "M45 54Q56 60 58 76Q59 88 66 94Q50 92 46 76Q42 62 45 54Z"],
      ["leaf", "M28 62Q34 70 32 82Q30 90 34 95Q20 92 20 78Q20 68 28 62Z"],
      ["leaf", dots([[50, 66], [52.5, 76], [57, 85]], 2.6)],
      ["red", oval(66, 44, 8, 6, 30) + oval(76, 52, 7, 5, 60) + oval(64, 54, 6, 4.5, 80)],
      ["deep", "M50 28Q60 34 66 44", 2],
    ],
  },
  ipv4: {
    name: "Garlic with four cloves",
    ground: "peach",
    shapes: [
      ["cream", "M40 86Q36 92 32 93M46 88V95M52 88V95M57 86Q62 92 66 93", 1.8],
      ["cream", "M46 8Q50 26 38 36Q14 46 14 66Q16 86 36 88H60Q80 86 82 66Q82 46 58 36Q50 28 54 8Z"],
      ["white", "M46 8Q50 28 44 40Q32 52 32 68Q33 84 40 88H36Q16 86 14 66Q14 46 38 36Q50 26 46 8Z"],
      ["white", "M50 38Q60 52 62 66Q62 82 54 88H48Q46 70 48 40Z"],
      ["violet", "M22 58Q19 68 25 78M38 56Q35 70 41 82M56 54Q59 70 54 82M74 58Q77 68 71 78", 2],
      ["pale", "M45 6H55L54 20H48Z"],
    ],
  },
  ipv6: {
    name: "Star anise with eight points",
    ground: "butter",
    shapes: [
      ["brown", Array.from({ length: 8 }, (_, i) => leaf(48, 48, ...at(48, 48, 43, i * 45), 13)).join("")],
      ["bark", Array.from({ length: 8 }, (_, i) => leaf(...at(48, 48, 13, i * 45), ...at(48, 48, 37, i * 45), 6)).join("")],
      ["gold", Array.from({ length: 8 }, (_, i) => oval(...at(48, 48, 24, i * 45), 5, 3, i * 45 - 90)).join("")],
      ["brown", oval(48, 48, 8)],
      ["bark", oval(48, 48, 3)],
    ],
  },
  mac: {
    name: "Raspberry",
    ground: "sky",
    shapes: [
      ["wine", "M48 90Q24 80 18 48Q18 28 48 28Q78 28 78 48Q72 80 48 90Z"],
      ["pink", dots([[28, 40], [42, 37], [56, 37], [69, 40], [24, 52], [36, 51], [49, 51], [61, 51], [72, 52], [30, 64], [43, 65], [55, 65], [66, 64], [37, 76], [49, 78], [60, 76], [48, 87]], 7.2)],
      ["white", dots([[26, 38], [40, 35], [54, 35], [22, 50], [34, 49], [47, 49], [59, 49], [28, 62], [41, 63], [53, 63], [35, 74], [47, 76]], 1.5)],
      ["leaf", "M48 30L30 38L30 26L16 22L32 16L48 20L64 16L80 22L66 26L66 38Z"],
      ["deep", "M48 24Q46 12 54 5", 4],
    ],
  },
  user_agent: {
    name: "Aubergine",
    ground: "mint",
    shapes: [
      ["plum", "M52 20Q72 26 80 52Q86 82 60 91Q30 96 24 72Q22 56 34 44Q42 36 40 24Z"],
      ["violet", "M41 30Q42 40 34 48Q25 58 28 74Q22 56 34 44Q40 38 41 30Z"],
      ["white", "M33 58Q28 68 34 78", 3.6],
      ["leaf", "M34 28Q34 14 46 12Q60 12 62 28L56 24L54 36L47 27L41 37L40 25Z"],
      ["deep", "M46 14Q44 5 36 3", 5],
    ],
  },
  file_name: {
    name: "Potatoes",
    ground: "sky",
    shapes: [
      ["bark", oval(60, 40, 28, 21, 20)],
      ["brown", oval(58, 38, 27, 20, 20)],
      ["gold", oval(36, 66, 30, 22, -12)],
      ["yellow", oval(35, 64.5, 27, 18, -12)],
      ["brown", dots([[24, 62], [38, 56], [46, 68], [30, 74]], 1.9)],
      ["bark", "M50 30Q53 33 56 31M68 40Q71 43 74 41M72 52Q74 54 77 52", 2],
      ["pale", "M36 48Q30 36 34 28", 3],
      ["leaf", leaf(34, 30, 22, 20, 5) + leaf(34, 30, 42, 17, 5)],
    ],
  },
  hex: {
    name: "Snake's head fritillary, with its chequered bell",
    ground: "butter",
    shapes: [
      stem("M22 94Q22 20 52 14Q60 13 60 26", 3.2),
      ["leaf", leaf(22, 72, 2, 40, 5)],
      ["leaf", leaf(22, 80, 44, 46, 5)],
      ["plum", "M60 24Q82 26 86 52Q88 68 84 80Q78 72 72 82Q66 72 60 84Q54 72 48 82Q42 72 36 80Q32 68 34 52Q38 26 60 24Z"],
      ["pink", [[54, 32], [66, 32], [48, 40], [60, 40], [72, 40], [42, 48], [54, 48], [66, 48], [78, 48], [48, 56], [60, 56], [72, 56], [42, 64], [54, 64], [66, 64], [78, 64]].map(([x, y]) => `M${x - 3.2} ${y - 3.2}h6.400v6.400h-6.400z`).join("")],
    ],
  },
  template: {
    name: "Pear",
    ground: "lilac",
    shapes: [
      ["gold", "M48 14Q60 14 60 30Q60 40 68 48Q80 60 74 76Q68 92 48 92Q28 92 22 76Q16 60 28 48Q36 40 36 30Q36 14 48 14Z"],
      ["yellow", "M44 15Q36 18 36 30Q36 40 28 48Q16 60 22 76Q28 90 44 92Q62 84 58 60Q50 40 52 26Q52 16 44 15Z"],
      ["rust", dots([[34, 64], [42, 74], [30, 76], [66, 68], [60, 80], [44, 56]], 1.5)],
      ["bark", "M48 18Q46 8 52 2", 4],
      ["leaf", leaf(50, 10, 78, 14, 9)],
    ],
  },
  formula: {
    name: "Turnip",
    ground: "peach",
    shapes: [
      ["leaf", "M46 36Q22 32 20 8Q34 6 40 14Q46 22 46 36Z"],
      ["pale", "M48 36Q40 16 48 2Q58 12 55 26Q53 32 50 36Z"],
      ["deep", "M50 36Q54 14 76 8Q80 22 70 28Q62 34 50 36Z"],
      ["white", "M48 34Q82 34 82 56Q80 74 58 80Q51 82 48 95Q45 82 38 80Q16 74 14 56Q14 34 48 34Z"],
      ["violet", "M48 34Q82 34 82 56Q72 50 62 55Q54 49 46 55Q38 49 30 55Q22 50 14 56Q14 34 48 34Z"],
      ["pink", "M24 47Q28 41 36 40", 3],
      ["cream", "M36 70H52M46 76H58", 2],
    ],
  },
  lookup: {
    name: "A twig grafted onto another one",
    ground: "blush",
    shapes: [
      ["bark", "M8 90Q30 78 46 58", 8],
      ["brown", "M46 58Q60 42 66 14", 5.5],
      ["cream", "M30 60L42 74L58 58L48 44Z"],
      ["gold", "M35 62L45 72M40 57L50 67M45 51L55 62", 2.2],
      ["leaf", leaf(60, 38, 88, 44, 9)],
      ["pale", leaf(20, 84, 18, 58, 7)],
      ["pink", petals(66, 14, 5, 2, 14, 5.5)],
      ["red", oval(66, 14, 4)],
      ["leaf", leaf(61, 34, 40, 22, 7)],
    ],
  },
};
