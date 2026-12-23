import { at, dots, leaf, oval, type Paint, petals, type Shape } from "../components/plants/shapes";

const COLOURS: readonly (readonly [petal: Paint, inner: Paint])[] = [
  ["pink", "wine"],
  ["violet", "plum"],
  ["blue", "navy"],
  ["yellow", "rust"],
  ["orange", "wine"],
  ["red", "plum"],
  ["plum", "pink"],
];
const HEARTS: readonly Paint[] = ["yellow", "bark", "pale", "cream"];
const X = 48;
const Y = 34;

/**
 * A flower drawn from a checksum. The same data always gives the same flower, and other data
 * nearly always another one: there are about 390,000 of them.
 */
export function flowerOf(sum: number): Shape[] {
  let rest = sum;
  const take = (choices: number): number => {
    const chosen = rest % choices;
    rest = Math.floor(rest / choices);
    return chosen;
  };
  const count = 5 + take(8);
  const [petal, inner] = COLOURS[take(COLOURS.length)];
  const long = 21 + take(4) * 3;
  // Few petals are broad, many are slim.
  const wide = Math.min(11, (46 / count) * (0.75 + take(4) * 0.18));
  const ring = take(3);
  const heart = HEARTS[take(HEARTS.length)];
  const middle = 5 + take(3) * 2;
  const bend = (take(3) - 1) * 9;
  const leaves = take(4);
  const foot = X - bend;
  const half = X - bend / 2;
  return [
    ["deep", `M${X} ${Y}Q${X + bend} 66 ${foot} 95`, 3.4],
    ["leaf", (leaves !== 1 ? leaf(half + bend / 2, 80, half - 27, 62, 8) : "") + (leaves !== 0 ? leaf(half + bend / 2, leaves === 2 ? 74 : 82, half + 27, leaves === 2 ? 56 : 66, 8) : "")],
    ...(ring === 1 ? ([[inner, petals(X, Y, count, 6, long + 1, wide, 180 / count)]] as Shape[]) : []),
    [petal, petals(X, Y, count, 4, long + 5, wide)],
    ...(ring === 2 ? ([[inner, petals(X, Y, count, 5, long * 0.66, wide * 0.5)]] as Shape[]) : []),
    [heart, oval(X, Y, middle)],
    [heart === "bark" ? "yellow" : "rust", dots(Array.from({ length: 6 }, (_, i) => at(X, Y, middle * 0.55, i * 60)), 0.9)],
  ];
}
