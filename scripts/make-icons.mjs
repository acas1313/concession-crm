// Draws the app icon (a white ticket on blue) as PNGs for phones. Run: node scripts/make-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
};

function icon(size) {
  const blue = [11, 107, 194];
  const white = [255, 255, 255];
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const u = size / 64;
  const inTicket = (x, y) => {
    if (x < 11 * u || x > 53 * u || y < 20 * u || y > 44 * u) return false;
    // The two half-round notches on the short edges.
    if (Math.hypot(x - 11 * u, y - 32 * u) < 4 * u || Math.hypot(x - 53 * u, y - 32 * u) < 4 * u) return false;
    // The perforation between stub and body.
    if (Math.abs(x - 25 * u) < 1.2 * u && Math.floor((y - 20 * u) / (3 * u)) % 2 === 0) return false;
    return true;
  };
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = inTicket(x + 0.5, y + 0.5) ? white : blue;
      raw.set([r, g, b], row + 1 + x * 3);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

for (const [name, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
  writeFileSync(new URL(`../public/${name}`, import.meta.url), icon(size));
  console.log("wrote", name);
}
