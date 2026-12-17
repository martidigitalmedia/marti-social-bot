// Renders the 5 Instagram Story Highlight covers (1080x1920 JPEG) in the navy + gold classic style,
// plus a 1080x1080 preview sheet showing them as profile circles (light and dark mode).
// Everything important sits inside a ~600 px circle at the centre (Instagram crops highlights to a circle).
// Usage: node tools/highlights.cjs        -> media/highlights/cover-*.jpg + preview.jpg
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "media", "highlights");
const C = { brand: "#0e1a2b", dark: "#0a1422", soft: "#16263d", on: "#f5f7fa", muted: "#a9b6c8", gold: "#e8b04b", goldL: "#f6d58e", goldD: "#d99b2b" };
const SANS = "Segoe UI, Arial, sans-serif";
const W = 1080, H = 1920, CX = W / 2, CY = H / 2;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Orbit M brand mark (same geometry as render.cjs / studio.cjs / brand-kit svg), 64x64 box
const ROT = "rotate(-18 32 34)", BACK = "M3 34 A29 9.5 0 0 1 61 34", FRONT = "M3 34 A29 9.5 0 0 0 61 34";
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="${BACK}" transform="${ROT}" stroke="url(#goldm)" stroke-opacity="0.45" stroke-width="2.4" fill="none"/>
  <path d="M19 46 V21 L32 35 L45 21 V46" stroke="url(#goldm)" stroke-width="7.5" fill="none" mask="url(#cross)"/>
  <path d="${FRONT}" transform="${ROT}" stroke="url(#comet)" stroke-width="3.2" stroke-linecap="round" fill="none"/>
  <g transform="${ROT}"><circle cx="61" cy="34" r="3.7" fill="#fff1cf"/></g></g>`;

// Line icons, drawn in a 200x200 box (centre 100,100). Stroke comes from the wrapping <g>.
const ICONS = {
  // magnifier with a tick inside
  audit: `<circle cx="86" cy="86" r="54"/>
    <path d="M125 125 L168 168" stroke-width="16"/>
    <path d="M62 88 L79 105 L111 70"/>`,
  // 2x2 grid of rounded boxes, one marked with a small diamond
  services: `<rect x="30" y="30" width="60" height="60" rx="14"/>
    <rect x="110" y="30" width="60" height="60" rx="14"/>
    <rect x="30" y="110" width="60" height="60" rx="14"/>
    <rect x="110" y="110" width="60" height="60" rx="14"/>
    <path d="M140 46 L154 60 L140 74 L126 60 Z" fill="url(#gold)" stroke="none"/>`,
  // price tag with a rupee sign
  pricing: `<g transform="rotate(-15 100 100)">
      <path d="M14 100 L54 56 H172 A14 14 0 0 1 186 70 V130 A14 14 0 0 1 172 144 H54 Z"/>
      <circle cx="52" cy="100" r="8"/>
      <g stroke-width="9">
        <path d="M102 74 H144 M102 90 H144"/>
        <path d="M102 74 H115 A16 16 0 0 1 115 106 H103 L137 128"/>
      </g>
    </g>`,
  // light bulb with rays
  tips: `<g transform="translate(0 10)">
      <path d="M76 132 C76 114 54 102 54 74 A46 46 0 0 1 146 74 C146 102 124 114 124 132 Z"/>
      <path d="M80 152 H120 M88 170 H112"/>
      <path d="M84 100 L92 110 L100 100 L108 110 L116 100" stroke-width="6" stroke-opacity="0.8"/>
      <path d="M100 0 V-12 M36 20 L27 11 M164 20 L173 11 M14 76 H2 M186 76 H198" stroke-width="8"/>
    </g>`,
};

const HL = [
  { file: "cover-audit.jpg", label: "FREE AUDIT", icon: "audit" },
  { file: "cover-services.jpg", label: "SERVICES", icon: "services" },
  { file: "cover-pricing.jpg", label: "PRICING", icon: "pricing" },
  { file: "cover-tips.jpg", label: "TIPS", icon: "tips" },
  { file: "cover-about.jpg", label: "ABOUT", icon: "about" },
];

const defs = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#16263D"/><stop offset="0.55" stop-color="#0E1A2B"/><stop offset="1" stop-color="#070E19"/></linearGradient>
  <radialGradient id="halo" cx="${CX}" cy="${CY}" r="520" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1C3A63" stop-opacity="0.85"/><stop offset="0.6" stop-color="#16263D" stop-opacity="0.35"/><stop offset="1" stop-color="#16263D" stop-opacity="0"/></radialGradient>
  <radialGradient id="warm" cx="${CX}" cy="${CY - 40}" r="300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${C.gold}" stop-opacity="0.07"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient>
  <linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="200"><stop offset="0" stop-color="${C.goldL}"/><stop offset="0.55" stop-color="${C.gold}"/><stop offset="1" stop-color="${C.goldD}"/></linearGradient>
  <linearGradient id="goldm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.goldL}"/><stop offset="0.55" stop-color="${C.gold}"/><stop offset="1" stop-color="${C.goldD}"/></linearGradient>
  <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.goldL}"/><stop offset="0.5" stop-color="${C.gold}" stop-opacity="0.55"/><stop offset="1" stop-color="${C.goldD}"/></linearGradient>
  <linearGradient id="comet" gradientUnits="userSpaceOnUse" x1="3" y1="0" x2="61" y2="0"><stop offset="0" stop-color="${C.gold}" stop-opacity="0"/><stop offset="0.55" stop-color="${C.gold}" stop-opacity="0.9"/><stop offset="1" stop-color="${C.goldL}"/></linearGradient>
  <mask id="cross" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="${FRONT}" transform="${ROT}" stroke="#000" stroke-width="7.5" fill="none"/></mask>
</defs>`;

function cover(h) {
  const R = 286; // thin gold ring: 572 px diameter, inside the 600 px safe circle
  const ICON = 290, iy = CY - 45; // icon centre (slightly above middle to leave room for the label)
  const s = ICON / 200;
  const icon = h.icon === "about"
    ? mark(CX - 33 * 4.3, iy - 33 * 4.3, 4.3)
    : `<g transform="translate(${CX - ICON / 2} ${iy - ICON / 2}) scale(${s})" fill="none" stroke="url(#gold)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">${ICONS[h.icon]}</g>`;
  // comet dot riding the ring (brand orbit nod), upper right
  const a = (-38 * Math.PI) / 180, dx = CX + R * Math.cos(a), dy = CY + R * Math.sin(a);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${SANS}">${defs}
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#halo)"/>
  <ellipse cx="860" cy="190" rx="420" ry="115" transform="rotate(-18 860 190)" fill="none" stroke="${C.gold}" stroke-opacity="0.14" stroke-width="3"/>
  <ellipse cx="240" cy="1740" rx="380" ry="105" transform="rotate(-18 240 1740)" fill="none" stroke="${C.gold}" stroke-opacity="0.09" stroke-width="3"/>
  <circle cx="${CX}" cy="${CY}" r="${R}" fill="url(#warm)"/>
  <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="url(#ring)" stroke-width="4"/>
  <circle cx="${CX}" cy="${CY}" r="${R - 18}" fill="none" stroke="${C.gold}" stroke-opacity="0.18" stroke-width="1.5"/>
  <circle cx="${dx}" cy="${dy}" r="9" fill="#fff1cf"/>
  ${icon}
  <text x="${CX}" y="${CY + 172}" text-anchor="middle" font-size="42" font-weight="700" letter-spacing="9" fill="${C.goldL}">${esc(h.label)}</text>
  <rect x="${CX - 28}" y="${CY + 198}" width="56" height="4" rx="2" fill="${C.gold}" fill-opacity="0.7"/>
</svg>`;
}

// what Instagram shows: centre 1080x1080 square, cropped to a circle
async function thumb(buf, d) {
  const sq = await sharp(buf).extract({ left: 0, top: (H - W) / 2, width: W, height: W }).resize(d, d).png().toBuffer();
  return sharp(sq).composite([{ input: Buffer.from(`<svg width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${d / 2}" fill="#fff"/></svg>`), blend: "dest-in" }]).png().toBuffer();
}

async function preview(bufs) {
  const S = 1080, d = 168, gap = (S - 5 * d) / 6, names = ["Free Audit", "Services", "Pricing", "Tips", "About"];
  const rows = [{ y: 250, bg: "#ffffff", ink: "#0e1a2b", ring: "#dbdbdb", tag: "LIGHT MODE" }, { y: 660, bg: "#000000", ink: "#f5f5f5", ring: "#363636", tag: "DARK MODE" }];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" font-family="${SANS}">
  <rect width="${S}" height="${S}" fill="#eef2f7"/>
  <text x="${S / 2}" y="92" text-anchor="middle" font-size="40" font-weight="800" fill="#0e1a2b">Story Highlight covers</text>
  <text x="${S / 2}" y="140" text-anchor="middle" font-size="26" fill="#4a5a70">How they look on the @marti_digitalmedia profile</text>`;
  const layers = [];
  for (const r of rows) {
    svg += `<rect x="0" y="${r.y - 60}" width="${S}" height="370" fill="${r.bg}"/>
    <text x="40" y="${r.y - 22}" font-size="20" font-weight="700" letter-spacing="3" fill="${r.ink}" fill-opacity="0.45">${r.tag}</text>`;
    for (let i = 0; i < 5; i++) {
      const x = gap + i * (d + gap), y = r.y + 10;
      svg += `<circle cx="${x + d / 2}" cy="${y + d / 2}" r="${d / 2 + 7}" fill="none" stroke="${r.ring}" stroke-width="2.5"/>
      <text x="${x + d / 2}" y="${y + d + 52}" text-anchor="middle" font-size="26" fill="${r.ink}">${names[i]}</text>`;
      layers.push({ input: await thumb(bufs[i], d), left: Math.round(x), top: y });
    }
  }
  svg += `<text x="${S / 2}" y="1040" text-anchor="middle" font-size="22" fill="#4a5a70">Upload each cover-*.jpg as the highlight cover; Instagram crops the centre circle.</text></svg>`;
  return sharp(Buffer.from(svg)).composite(layers).jpeg({ quality: 92 }).toBuffer();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const bufs = [];
  for (const h of HL) {
    const buf = await sharp(Buffer.from(cover(h))).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toBuffer();
    fs.writeFileSync(path.join(OUT, h.file), buf);
    bufs.push(buf);
    console.log("wrote", path.join("media", "highlights", h.file));
  }
  fs.writeFileSync(path.join(OUT, "preview.jpg"), await preview(bufs));
  console.log("wrote", path.join("media", "highlights", "preview.jpg"));
})();
