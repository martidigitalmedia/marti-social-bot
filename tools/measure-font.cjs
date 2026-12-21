// Measures Segoe UI Black character widths once (as sharp renders them), so reel3 can wrap and place words exactly.
const sharp = require("sharp"), fs = require("node:fs"), path = require("node:path");
const FONT = "Segoe UI Black, Segoe UI, Arial";
const chars = [..." !\"'(),-.:;?+&%/0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz₹“”‘’→·…"];
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
async function width(s) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="300"><rect width="3000" height="300" fill="#fff"/><text x="50" y="200" font-family="${FONT}" font-size="100" fill="#000" xml:space="preserve">${esc(s)}</text></svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 10 }).toBuffer({ resolveWithObject: true });
  return info.width;
}
(async () => {
  const base = await width("HH"), out = {};
  for (const c of chars) out[c] = +(((await width("H" + c + "H")) - base) / 100).toFixed(4);
  fs.writeFileSync(path.join(__dirname, "font-widths.json"), JSON.stringify(out));
  console.log("a", out.a, "A", out.A, "space", out[" "], "i", out.i, "W", out.W);
})();
