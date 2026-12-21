// Renders the 3 pinned Instagram posts (1080x1350 portrait, navy + gold classic style) and a preview of
// how they sit at the top of the profile grid. Facts only from martidigitalmedia.com (site/src/lib/site.ts).
// Usage: node tools/pinned.cjs   -> media/pinned/pin-1-start.jpg, pin-2-audit.jpg, pin-3-pricing.jpg, preview.jpg
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const OUT = path.join(__dirname, "..", "media", "pinned");
const W = 1080, H = 1350;
const C = { gold: "#f1b544", goldL: "#f6d58e", goldD: "#d99b2b", on: "#ffffff", muted: "#c9d3e0", card: "#13294a", ink: "#0a1422" };
const SANS = "Segoe UI, Arial, sans-serif";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ROT = "rotate(-18 32 34)", BACK = "M3 34 A29 9.5 0 0 1 61 34", FRONT = "M3 34 A29 9.5 0 0 0 61 34";
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="${BACK}" transform="${ROT}" stroke="url(#goldm)" stroke-opacity="0.45" stroke-width="2.4" fill="none"/>
  <path d="M19 46 V21 L32 35 L45 21 V46" stroke="url(#goldm)" stroke-width="7.5" fill="none" mask="url(#cross)"/>
  <path d="${FRONT}" transform="${ROT}" stroke="url(#comet)" stroke-width="3.2" stroke-linecap="round" fill="none"/>
  <g transform="${ROT}"><circle cx="61" cy="34" r="3.7" fill="#fff1cf"/></g></g>`;

const defs = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#16263D"/><stop offset="0.5" stop-color="#132b55"/><stop offset="1" stop-color="#070E19"/></linearGradient>
  <radialGradient id="glow" cx="980" cy="80" r="700" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#c9a04a" stop-opacity="0.35"/><stop offset="1" stop-color="#c9a04a" stop-opacity="0"/></radialGradient>
  <linearGradient id="goldm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.goldL}"/><stop offset="0.55" stop-color="${C.gold}"/><stop offset="1" stop-color="${C.goldD}"/></linearGradient>
  <linearGradient id="comet" gradientUnits="userSpaceOnUse" x1="3" y1="0" x2="61" y2="0"><stop offset="0" stop-color="${C.gold}" stop-opacity="0"/><stop offset="0.55" stop-color="${C.gold}" stop-opacity="0.9"/><stop offset="1" stop-color="${C.goldL}"/></linearGradient>
  <mask id="cross" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="${FRONT}" transform="${ROT}" stroke="#000" stroke-width="7.5" fill="none"/></mask>
</defs>`;

const frame = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${SANS}">${defs}
  <rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#glow)"/>
  <ellipse cx="820" cy="260" rx="480" ry="120" transform="rotate(-18 820 260)" fill="none" stroke="${C.gold}" stroke-opacity="0.16" stroke-width="3"/>
  <ellipse cx="300" cy="1250" rx="420" ry="100" transform="rotate(-18 300 1250)" fill="none" stroke="${C.gold}" stroke-opacity="0.10" stroke-width="3"/>
  ${body}
  <circle cx="122" cy="1262" r="34" fill="${C.ink}"/>${mark(100, 1240, 0.7)}
  <text x="172" y="1274" font-size="32" font-weight="700" fill="${C.on}">@marti_digitalmedia</text>
</svg>`;

// black pill tag, slightly tilted like the story designs
const pill = (x, y, text, w) => `<g transform="rotate(-3 ${x} ${y})"><rect x="${x}" y="${y - 52}" width="${w}" height="74" rx="37" fill="${C.ink}"/>
  <text x="${x + 38}" y="${y - 2}" font-size="34" font-weight="900" letter-spacing="3" fill="${C.gold}">${esc(text)}</text></g>`;
// a headline word on a gold box
const hl = (x, y, text, w, size = 104) => `<rect x="${x - 14}" y="${y - size * 0.86}" width="${w}" height="${size * 1.08}" rx="14" fill="${C.gold}"/>
  <text x="${x}" y="${y}" font-size="${size}" font-weight="900" fill="${C.ink}">${esc(text)}</text>`;
const big = (x, y, text, size = 104) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="900" fill="${C.on}">${esc(text)}</text>`;
const tick = (x, y) => `<circle cx="${x}" cy="${y}" r="26" fill="${C.ink}"/><path d="M${x - 10} ${y + 1} L${x - 3} ${y + 9} L${x + 11} ${y - 9}" stroke="${C.gold}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const card = (x, y, w, h) => `<rect x="${x + 10}" y="${y + 12}" width="${w}" height="${h}" rx="34" fill="${C.ink}" fill-opacity="0.7"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="34" fill="${C.card}" stroke="${C.goldL}" stroke-width="4"/>`;

const pins = [
  {
    file: "pin-1-start.jpg",
    svg: frame(`${pill(84, 168, "START HERE", 290)}
      ${big(84, 330, "Sell at the")}
      ${hl(84, 452, "speed of wind.", 800)}
      <text font-size="38" font-weight="600" fill="${C.muted}"><tspan x="84" y="560">We launch and grow D2C brands on Amazon,</tspan><tspan x="84" y="610">Flipkart, Blinkit, Zepto, Instamart and more.</tspan></text>
      ${card(84, 668, 912, 420)}
      ${["Onboarding and account management", "Listings that rank and convert", "Amazon, Flipkart, Meta and Google ads", "Quick-commerce launches"].map((t, i) =>
        `${tick(150, 750 + i * 94)}<text x="200" y="${762 + i * 94}" font-size="38" font-weight="700" fill="${C.on}">${esc(t)}</text>`).join("")}
      <text x="84" y="1170" font-size="36" font-weight="700" fill="${C.goldL}">Bengaluru · You talk to the founder directly</text>`),
  },
  {
    file: "pin-2-audit.jpg",
    svg: frame(`${pill(84, 168, "FREE · 2 MINUTES", 410)}
      ${big(84, 330, "How healthy is")}
      ${hl(84, 452, "your marketplace", 900, 100)}
      ${big(84, 572, "business?")}
      ${card(84, 630, 912, 300)}
      ${["10 questions, 2 minutes", "Your score: reach, listings, ads, operations", "Plus the exact fixes to make first"].map((t, i) =>
        `${tick(150, 712 + i * 86)}<text x="200" y="${724 + i * 86}" font-size="38" font-weight="700" fill="${C.on}">${esc(t)}</text>`).join("")}
      <rect x="94" y="982" width="912" height="190" rx="34" fill="${C.ink}" fill-opacity="0.7"/>
      <rect x="84" y="970" width="912" height="190" rx="34" fill="${C.gold}"/>
      <text x="540" y="1064" text-anchor="middle" font-size="76" font-weight="900" fill="${C.ink}">Comment “AUDIT”</text>
      <text x="540" y="1124" text-anchor="middle" font-size="34" font-weight="700" fill="${C.ink}">or take it at martidigitalmedia.com/audit</text>`),
  },
  {
    file: "pin-3-pricing.jpg",
    svg: frame(`${pill(84, 168, "NO LOCK-IN", 290)}
      ${big(84, 320, "Simple,")}
      ${hl(84, 440, "clear pricing", 664)}
      ${[
        ["Launch", "₹14,999", "one-time per marketplace", "Going live on a new platform"],
        ["Growth", "₹29,999", "per month", "Full team, up to 3 marketplaces"],
        ["Scale", "Custom", "retainer + performance", "For established brands"],
      ].map(([n, p, u, b], i) => {
        const y = 500 + i * 214, gold = i === 1;
        return `${card(84, y, 912, 190)}${gold ? `<rect x="84" y="${y}" width="912" height="190" rx="34" fill="none" stroke="${C.gold}" stroke-width="8"/>` : ""}
          <text x="130" y="${y + 74}" font-size="44" font-weight="900" fill="${C.goldL}">${n}</text>
          <text x="130" y="${y + 140}" font-size="32" font-weight="600" fill="${C.muted}">${esc(b)}</text>
          <text x="950" y="${y + 80}" text-anchor="end" font-size="64" font-weight="900" fill="${C.on}">${p}</text>
          <text x="950" y="${y + 140}" text-anchor="end" font-size="28" font-weight="700" fill="${C.gold}">${esc(u)}</text>`;
      }).join("")}
      <text x="84" y="1172" font-size="32" font-weight="700" fill="${C.muted}">Prices exclude 18% GST · Cancel with 30 days' notice</text>`),
  },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const bufs = [];
  for (const p of pins) {
    const b = await sharp(Buffer.from(p.svg)).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toBuffer();
    fs.writeFileSync(path.join(OUT, p.file), b);
    bufs.push(b);
  }
  // preview: the top row of the profile grid (Instagram shows posts cropped to 3:4)
  const tw = 340, th = Math.round(tw * 4 / 3), gap = 6;
  const tiles = await Promise.all(bufs.map((b) => sharp(b).resize(tw, th, { fit: "cover" }).toBuffer()));
  await sharp({ create: { width: tw * 3 + gap * 2, height: th, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((t, i) => ({ input: t, left: i * (tw + gap), top: 0 })))
    .jpeg({ quality: 90 }).toFile(path.join(OUT, "preview.jpg"));
  console.log("wrote", pins.map((p) => p.file).join(", "), "+ preview.jpg");
})();
