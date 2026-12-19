// Generates the Open Graph image and favicon.ico from SVG drawn here.
// Run with: node scripts/make-assets.mjs
// Uses sharp, which is installed alongside Next.js.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const mark = (x, y, size) => {
  const s = size / 32;
  return `<g transform="translate(${x} ${y}) scale(${s})"><rect width="32" height="32" rx="8" fill="#4d7c0f"/><path d="M11.5 5.5c3.9 2.9 5.8 6.4 5.8 10.5s-1.9 7.6-5.8 10.5c-3.9-2.9-5.8-6.4-5.8-10.5s1.900-7.600 5.800-10.500z" fill="#fff"/><path d="M11.5 10.5v11" stroke="#4d7c0f" stroke-width="1.6" stroke-linecap="round"/><rect x="20" y="9" width="7" height="3.2" rx="1.6" fill="#fff"/><rect x="20" y="14.4" width="7" height="3.2" rx="1.6" fill="#fff" opacity=".8"/><rect x="20" y="19.8" width="7" height="3.2" rx="1.6" fill="#fff" opacity=".6"/></g>`;
};

// Open Graph image -------------------------------------------------------------------------
{
  const rows = [
    ["1", "Mia Holloway", "mia.holloway1@example.com", "pro"],
    ["2", "Jonah Reyes", "jreyes2@example.com", "free"],
    ["3", "Clara Whitaker", "cwhitaker3@example.com", "free"],
    ["4", "Theo Lindqvist", "theol4@example.com", "team"],
    ["5", "Naomi Okafor", "naomi.okafor5@example.com", "free"],
  ];
  const cols = [0, 70, 300, 690];
  let dots = "";
  for (let y = 24; y < 630; y += 28) for (let x = 24; x < 1200; x += 28) dots += `<circle cx="${x}" cy="${y}" r="1.3" fill="#1c2a14" opacity="${(0.16 * Math.max(0, 1 - y / 520)).toFixed(3)}"/>`;
  const table = rows
    .map((r, i) => {
      const y = 404 + i * 38;
      return `<line x1="560" x2="1150" y1="${y - 25}" y2="${y - 25}" stroke="#dfe6d6"/>` + r.map((v, c) => `<text x="${584 + cols[c] * 0.72}" y="${y}" font-family="monospace" font-size="18" fill="${c === 0 ? "#6b7a60" : "#1c2a14"}">${v}</text>`).join("");
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#fdfefb"/>
  ${dots}
  ${mark(72, 72, 72)}
  <text x="164" y="124" font-family="Arial, Helvetica, sans-serif" font-size="46" font-weight="700" fill="#1c2a14">Seed<tspan fill="#4d7c0f">Mill</tspan></text>
  <text x="72" y="262" font-family="Arial, Helvetica, sans-serif" font-size="68" font-weight="700" fill="#1c2a14">Mock data, milled</text>
  <text x="72" y="340" font-family="Arial, Helvetica, sans-serif" font-size="68" font-weight="700" fill="#4d7c0f">from a seed</text>
  <text x="72" y="420" font-family="Arial, Helvetica, sans-serif" font-size="27" fill="#55624b">Free mock data generator</text>
  <text x="72" y="458" font-family="Arial, Helvetica, sans-serif" font-size="27" fill="#55624b">for developers and testers.</text>
  <g font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" fill="#2f4a12">
    ${["CSV", "JSON", "SQL", "XML", "Excel"].map((f, i) => `<rect x="${72 + i * 92}" y="506" width="80" height="40" rx="20" fill="#e9f4d6"/><text x="${112 + i * 92}" y="533" text-anchor="middle">${f}</text>`).join("")}
  </g>
  <rect x="560" y="292" width="590" height="286" rx="18" fill="#ffffff" stroke="#dfe6d6" stroke-width="2"/>
  <path d="M560 310a18 18 0 0 1 18-18h554a18 18 0 0 1 18 18v32H560z" fill="#f2f6ec"/>
  <text x="584" y="324" font-family="monospace" font-size="17" fill="#4d7c0f">seed: barley-2048</text>
  <text x="800" y="324" font-family="monospace" font-size="17" fill="#6b7a60">1,000,000 rows</text>
  <g font-family="monospace" font-size="16" fill="#6b7a60"><text x="584" y="366">id</text><text x="634" y="366">name</text><text x="800" y="366">email</text><text x="1081" y="366">plan</text></g>
  ${table}
</svg>`;
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(path.join(root, "public", "og.png"));
}

// favicon.ico: a 32 px PNG inside an ICO container -------------------------------------------
{
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${mark(0, 0, 32)}</svg>`)).png().toBuffer();
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // one image
  header.writeUInt8(32, 6); // width
  header.writeUInt8(32, 7); // height
  header.writeUInt8(0, 8); // palette
  header.writeUInt8(0, 9); // reserved
  header.writeUInt16LE(1, 10); // colour planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18); // offset of the image data
  await writeFile(path.join(root, "public", "favicon.ico"), Buffer.concat([header, png]));
}

console.log("Wrote public/og.png and public/favicon.ico");
