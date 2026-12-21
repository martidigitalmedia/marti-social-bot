// Marti content studio: turns one post in posts.json into
//   - a swipe carousel (1080x1350 JPEG slides)
//   - a reel (1080x1920 MP4, ~20 s, word-pop animation, colour wipes, original beat)
//   - story frames (1080x1920 JPEG): teaser, myth-or-fact, new-post
// Each topic has its own colour (fees teal, listings coral, ads purple, sales/growth amber, founder navy).
// Usage: node tools/studio.cjs <post id> [outDir] [--no-reel]
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const BLACK = "Segoe UI Black, Segoe UI, Arial", SANS = "Segoe UI, Arial, sans-serif";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const GOLD = { gold: "#e8b04b", goldL: "#f6d58e", goldD: "#d99b2b" };

const THEMES = {
  teal:   { name: "teal",   bg: "#13B5A5", bg2: "#0C9486", ink: "#062321", text: "#062321", acc: "#FFE45C", paper: "#F2FFFC", red: "#E23D3D" },
  coral:  { name: "coral",  bg: "#FF6A55", bg2: "#E8503B", ink: "#2B0B06", text: "#2B0B06", acc: "#FFE45C", paper: "#FFF4EF", red: "#B3122E" },
  purple: { name: "purple", bg: "#7B5CFF", bg2: "#6142EA", ink: "#140A38", text: "#FFFFFF", acc: "#C8F53C", paper: "#F4F1FF", red: "#FF4D6D" },
  amber:  { name: "amber",  bg: "#FFB627", bg2: "#F29C00", ink: "#1F1300", text: "#1F1300", acc: "#FFFFFF", paper: "#FFF8E8", red: "#D6312B" },
  classic: { name: "classic", classic: true, bg: "#16263D", bg2: "#0A1422", ink: "#05090F", text: "#F5F7FA", acc: "#E8B04B", paper: "#1B2E4A", cardText: "#F5F7FA", cardStroke: "#E8B04B", stickerFill: "#E8B04B", stickerText: "#0E1A2B", red: "#E0675C" },
  // signature looks (founder's pick, 17 Dec): deep base + two-colour glow + gradient accents
  gold:   { name: "gold",   classic: true, bg: "#142742", bg2: "#060D18", glow2: "#2F6BFF", ink: "#05090F", text: "#F5F7FA", acc: "#F2B544", acc2: "#FFE3A3", paper: "#16304F", cardText: "#F5F7FA", cardStroke: "url(#accg)", stickerFill: "url(#accg)", stickerText: "#0B1626", red: "#FF6B6B" },
  sunset: { name: "sunset", classic: true, bg: "#0B3D66", bg2: "#03111F", glow2: "#FF3D7F", ink: "#020C15", text: "#F1F8FF", acc: "#FF9A3C", acc2: "#FFD36B", paper: "#0E4472", cardText: "#F1F8FF", cardStroke: "url(#accg)", stickerFill: "url(#accg)", stickerText: "#03111F", red: "#FF6B6B" },
  // jewel tones: deep gradient + one bright accent, same glass-card layout as classic
  emerald: { name: "emerald", classic: true, bg: "#0F4A43", bg2: "#03201C", ink: "#021512", text: "#F2FFFB", acc: "#4FF0C0", paper: "#11524A", cardText: "#F2FFFB", cardStroke: "#4FF0C0", stickerFill: "#4FF0C0", stickerText: "#03201C", red: "#FF6B6B" },
  royal:   { name: "royal",   classic: true, bg: "#33237A", bg2: "#0E0A2E", ink: "#08061C", text: "#F5F3FF", acc: "#5CE1FF", paper: "#35287F", cardText: "#F5F3FF", cardStroke: "#5CE1FF", stickerFill: "#5CE1FF", stickerText: "#0E0A2E", red: "#FF6B8B" },
  plum:    { name: "plum",    classic: true, bg: "#5A1550", bg2: "#1C0519", ink: "#120310", text: "#FFF3FB", acc: "#FF8FB1", paper: "#5E1A55", cardText: "#FFF3FB", cardStroke: "#FF8FB1", stickerFill: "#FF8FB1", stickerText: "#1C0519", red: "#FFB4A2" },
  ocean:   { name: "ocean",   classic: true, bg: "#0C4470", bg2: "#031423", ink: "#020C15", text: "#F1F8FF", acc: "#FFB45C", paper: "#0F4A79", cardText: "#F1F8FF", cardStroke: "#FFB45C", stickerFill: "#FFB45C", stickerText: "#031423", red: "#FF6B6B" },
  navy:   { name: "navy",   bg: "#14243C", bg2: "#0C1729", ink: "#05090F", text: "#F5F7FA", acc: "#E8B04B", paper: "#FFF8E8", red: "#E0675C" },
};
function themeFor(p) {
  if (p.theme_color && THEMES[p.theme_color]) return THEMES[p.theme_color];
  if (p.type === "founder") return THEMES.classic;
  const s = `${p.theme || ""} ${p.card?.kicker || ""} ${p.card?.title || ""}`.toLowerCase();
  if (/\b(ads?|acos|roas|tacos|campaign|sponsored|ppc|bid)\b/.test(s)) return THEMES.royal;
  if (/fee|price|pricing|margin|profit|gst|money|cost|payout|commission/.test(s)) return THEMES.emerald;
  if (/listing|title|image|photo|bullet|a\+|catalog|catalogue|review|keyword|description/.test(s)) return THEMES.plum;
  return THEMES.ocean;
}

// ---------- exact text measuring (renders the word and trims it), cached ----------
const mcache = new Map();
async function mw(text, size, family = BLACK, weight = 900) {
  const key = `${text}|${size}|${family}|${weight}`;
  if (mcache.has(key)) return mcache.get(key);
  const W = Math.ceil(size * (text.length + 2) * 1.1), H = Math.ceil(size * 1.8);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><text x="${size * 0.5}" y="${size * 1.3}" font-size="${size}" font-weight="${weight}" font-family="${family}" fill="#000">${esc(text)}</text></svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
  mcache.set(key, info.width);
  return info.width;
}
// lay out text into lines with x positions for every word; shrinks the font until it fits maxLines
async function layout(text, size, maxW, maxLines, family = BLACK, weight = 900, min = 34) {
  for (let s = size; ; s -= 4) {
    const space = (await mw("H H", s, family, weight)) - (await mw("HH", s, family, weight));
    const lines = []; let cur = [], x = 0;
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const w = await mw(word, s, family, weight);
      const nx = cur.length ? x + space : 0;
      if (cur.length && nx + w > maxW) { lines.push({ words: cur, width: x }); cur = []; x = 0; cur.push({ t: word, x: 0, w }); x = w; }
      else { cur.push({ t: word, x: nx, w }); x = nx + w; }
    }
    if (cur.length) lines.push({ words: cur, width: x });
    if (lines.length <= maxLines || s <= min) return { size: s, lines, lh: s * 1.12 };
  }
}
// draw a laid-out block; words in `hi` get a marker highlight. anim(i) may return {o, s, dy} per word
function drawBlock(L, x, y, { fill, family = BLACK, weight = 900, hi = new Set(), marker, markerInk, align = "left", boxW = 0, anim, markerP = 1 }) {
  let out = "", i = 0, yy = y;
  for (const line of L.lines) {
    yy += L.lh;
    const ox = align === "center" ? x + (boxW - line.width) / 2 : x;
    for (const w of line.words) {
      const a = anim ? anim(i) : { o: 1, s: 1, dy: 0 };
      const isHi = hi.has(w.t.replace(/[^\w₹%]/g, "").toLowerCase());
      const cx = ox + w.x + w.w / 2, by = yy + a.dy;
      let g = "";
      if (isHi && marker) g += `<rect x="${ox + w.x - L.size * 0.12}" y="${by - L.size * 0.74}" width="${(w.w + L.size * 0.24) * markerP}" height="${L.size * 0.9}" rx="${L.size * 0.12}" fill="${marker}" transform="rotate(-1.5 ${cx} ${by})"/>`;
      g += `<text x="${ox + w.x}" y="${by}" font-size="${L.size}" font-weight="${weight}" font-family="${family}" fill="${isHi && markerInk ? markerInk : fill}">${esc(w.t)}</text>`;
      out += a.s === 1 ? `<g opacity="${a.o}">${g}</g>` : `<g opacity="${a.o}" transform="translate(${cx} ${by}) scale(${a.s}) translate(${-cx} ${-by})">${g}</g>`;
      i++;
    }
  }
  return { svg: out, y: yy };
}

// ---------- shared pieces ----------
const ROT = "rotate(-18 32 34)", BACK = "M3 34 A29 9.5 0 0 1 61 34", FRONT = "M3 34 A29 9.5 0 0 0 61 34";
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="${BACK}" transform="${ROT}" stroke="url(#gold)" stroke-opacity="0.45" stroke-width="2.4" fill="none"/>
  <path d="M19 46 V21 L32 35 L45 21 V46" stroke="url(#gold)" stroke-width="7.5" fill="none" mask="url(#cross)"/>
  <path d="${FRONT}" transform="${ROT}" stroke="url(#comet)" stroke-width="3.2" stroke-linecap="round" fill="none"/>
  <g transform="${ROT}"><circle cx="61" cy="34" r="3.7" fill="#fff1cf"/></g></g>`;
const defs = (t) => `<defs>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GOLD.goldL}"/><stop offset="0.55" stop-color="${GOLD.gold}"/><stop offset="1" stop-color="${GOLD.goldD}"/></linearGradient>
  <linearGradient id="comet" gradientUnits="userSpaceOnUse" x1="3" y1="0" x2="61" y2="0"><stop offset="0" stop-color="${GOLD.gold}" stop-opacity="0"/><stop offset="0.55" stop-color="${GOLD.gold}" stop-opacity="0.9"/><stop offset="1" stop-color="${GOLD.goldL}"/></linearGradient>
  <mask id="cross" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="${FRONT}" transform="${ROT}" stroke="#000" stroke-width="7.5" fill="none"/></mask>
  <linearGradient id="navybg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${t && t.classic ? t.bg : "#16263D"}"/><stop offset="1" stop-color="${t && t.classic ? t.bg2 : "#0A1422"}"/></linearGradient>
  <radialGradient id="navyglow" cx="0.85" cy="0.1" r="0.65"><stop offset="0" stop-color="${t && t.classic ? t.acc : "#E8B04B"}" stop-opacity="0.3"/><stop offset="1" stop-color="${t && t.classic ? t.acc : "#E8B04B"}" stop-opacity="0"/></radialGradient>
  <linearGradient id="accg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t && t.acc2 ? t.acc2 : "#F6D58E"}"/><stop offset="1" stop-color="${t && t.classic ? t.acc : "#E8B04B"}"/></linearGradient>
  <radialGradient id="glow2" cx="0.1" cy="0.95" r="0.7"><stop offset="0" stop-color="${t && t.glow2 ? t.glow2 : "#2F6BFF"}" stop-opacity="${t && t.glow2 ? 0.34 : 0}"/><stop offset="1" stop-color="${t && t.glow2 ? t.glow2 : "#2F6BFF"}" stop-opacity="0"/></radialGradient>
  <linearGradient id="orbit"><stop offset="0" stop-color="${t && t.classic ? t.acc : "#E8B04B"}"/><stop offset="1" stop-color="${t && t.classic ? t.acc : "#E8B04B"}"/></linearGradient>
  <pattern id="dots" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="3" fill="#fff" fill-opacity="0.16"/></pattern>
</defs>`;
const doc = (W, H, t, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${SANS}">${defs(t)}${inner}</svg>`;
// the first (classic) template: navy gradient, gold glow, gold orbit
const classicBg = (W, H, ox, oy) => `<rect width="${W}" height="${H}" fill="url(#navybg)"/><rect width="${W}" height="${H}" fill="url(#navyglow)"/><rect width="${W}" height="${H}" fill="url(#glow2)"/>
  <ellipse cx="${ox}" cy="${oy}" rx="420" ry="115" transform="rotate(-18 ${ox} ${oy})" fill="none" stroke="url(#orbit)" stroke-opacity="0.22" stroke-width="3"/>
  <ellipse cx="${W - ox + 200}" cy="${H - 300}" rx="360" ry="100" transform="rotate(-18 ${W - ox + 200} ${H - 300})" fill="none" stroke="url(#orbit)" stroke-opacity="0.12" stroke-width="3"/>`;
const bg = (W, H, fill, blob, bx, by, br) => `<rect width="${W}" height="${H}" fill="${fill}"/><circle cx="${bx}" cy="${by}" r="${br}" fill="${blob}"/><rect width="${W}" height="${H}" fill="url(#dots)"/>`;
const B = (t, W, H, fill, blob, bx, by, br) => t.classic ? classicBg(W, H, bx > W / 2 ? 860 : 260, by < H / 2 ? 260 : H - 420) : bg(W, H, fill, blob, bx, by, br);
// neo-brutal card: thick outline + hard offset shadow
const card = (x, y, w, h, t, stroke = t.cardStroke || t.ink, fill = t.paper, r = 34, sh = 14) =>
  `<rect x="${x + sh}" y="${y + sh}" width="${w}" height="${h}" rx="${r}" fill="${t.ink}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="6"/>`;
const sticker = (x, y, text, size, fill, color, rot, t, pad = 30) => {
  const w = text.length * size * 0.72 + pad * 2, h = size * 1.9;
  return `<g transform="rotate(${rot} ${x + w / 2} ${y + h / 2})"><rect x="${x + 7}" y="${y + 7}" width="${w}" height="${h}" rx="${h / 2}" fill="${t.ink}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${t.ink}" stroke-width="5"/>
  <text x="${x + w / 2}" y="${y + h * 0.66}" text-anchor="middle" font-size="${size}" font-weight="900" font-family="${BLACK}" letter-spacing="2" fill="${color}">${esc(text)}</text></g>`;
};
const logoBadge = (x, y, r, t) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${t.ink === "#05090F" ? "#0C1729" : t.ink}"/>${mark(x - r * 0.78, y - r * 0.86, r / 40)}`;
const handle = (x, y, t, color) => `${logoBadge(x + 34, y - 12, 34, t)}<text x="${x + 84}" y="${y}" font-size="30" font-weight="800" fill="${color}">@marti_digitalmedia</text>`;

function content(p) {
  const c = p.card;
  const word = /step/i.test(c.title) ? "STEP" : /rule/i.test(c.title) ? "RULE" : "TIP";
  const items = (c.items || []).map((it, i) => {
    const tag = String(it.tag || "").trim(), num = i + 1;
    const red = tag === "✕" || /^myth$/i.test(tag);
    const label = tag === "✕" ? "AVOID THIS" : tag === "✓" ? `CHECK ${num}` : /^\d+$/.test(tag) ? `${word} ${num}` : tag ? tag.toUpperCase() : `${word} ${num}`;
    const badge = tag === "✕" || /^myth$/i.test(tag) ? "✕" : /^fact$/i.test(tag) ? "✓" : String(num);
    return { avoid: red, num, badge, label, text: it.text };
  });
  if (c.box) items.unshift({ avoid: false, num: 0, badge: "=", label: "THE FORMULA", text: c.box });
  items.forEach((it, i) => (it.slide = i + 1));
  const counted = (c.items || []).every((it) => /^(\d+|✓|✕)$/.test(String(it.tag).trim()));
  const words = c.title.split(" ");
  const hi = (c.highlight || words.slice(words.length <= 3 ? -1 : -2).join(" ")).split(" ").map((w) => w.replace(/[^\w₹%]/g, "").toLowerCase());
  return { kicker: c.kicker, title: c.title, hi: new Set(hi), items, counted, n: (c.items || []).length, note: c.note };
}

// ---------- carousel ----------
// lead call-to-action used on the last carousel slide, the reel's end card and the daily CTA story.
// `verb` is "Comment" on feed posts and reels, "DM us" on stories (stories have no comments).
const ctaCard = (x, y, w, t, verb = "Comment", h = 290) => {
  const fill = t.acc === "#FFFFFF" ? t.bg : t.acc;
  return `<rect x="${x + 14}" y="${y + 14}" width="${w}" height="${h}" rx="44" fill="#000" fill-opacity="0.35"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="44" fill="${fill}" stroke="${t.ink}" stroke-width="6"/>
    <text x="${x + w / 2}" y="${y + 70}" text-anchor="middle" font-size="34" font-weight="900" letter-spacing="5" fill="${t.ink}" fill-opacity="0.75">WANT MORE SALES?</text>
    <text x="${x + w / 2}" y="${y + 165}" text-anchor="middle" font-size="84" font-weight="900" font-family="${BLACK}" fill="${t.ink}">${verb} “AUDIT”</text>
    <text x="${x + w / 2}" y="${y + 232}" text-anchor="middle" font-size="34" font-weight="800" fill="${t.ink}">Free check of your Amazon, Flipkart &amp; Blinkit listings</text>`;
};

// premium covers: a glass panel previewing the first points fills the lower half and invites the swipe
function coverPreview(k, t, X, W, y0, H) {
  // y0 = just below the SWIPE button; the panel sits at the bottom, with as many rows as fit (2 or 3)
  const rh = 78;
  let rows = k.items.filter((it) => it.badge !== "=").slice(0, 3);  // skip the formula box: it's on slide 2
  while (rows.length && H - 70 - (rows.length * rh + 56) < y0) rows = rows.slice(0, -1);
  if (rows.length < 2) return "";
  const ph = rows.length * rh + 56;
  y0 = Math.max(y0, H - 70 - ph - 40);
  const cut = (s) => (s.length > 44 ? s.slice(0, 42).replace(/\s+\S*$/, "") + "…" : s);
  return `<g transform="translate(${X} ${y0})">
    <rect width="${W - 2 * X}" height="${ph}" rx="34" fill="${t.paper}" fill-opacity="0.72" stroke="url(#accg)" stroke-width="3"/>
    ${rows.map((it, i) => {
      const tag = it.badge || String(i + 1);
      const cy = 28 + i * rh + rh / 2;
      return `<circle cx="64" cy="${cy}" r="26" fill="url(#accg)"/>
        <text x="64" y="${cy + 10}" text-anchor="middle" font-size="28" font-weight="900" fill="${t.stickerText || t.ink}">${esc(tag)}</text>
        <text x="112" y="${cy + 11}" font-size="32" font-weight="700" fill="${t.cardText || t.text}">${esc(cut(it.text))}</text>`;
    }).join("")}
  </g>`;
}

async function carouselSlides(p) {
  const t = themeFor(p), W = 1080, H = 1350, X = 90, k = content(p), N = k.items.length + 2, out = [];
  const counter = (i) => `<rect x="${W - X - 120}" y="70" width="120" height="58" rx="29" fill="${t.ink}"/><text x="${W - X - 60}" y="110" text-anchor="middle" font-size="28" font-weight="900" fill="${t.acc}">${i}/${N}</text>`;
  const top = (i) => `${handle(X, 110, t, t.text)}${counter(i)}`;

  // cover
  const L = await layout(k.title, k.title.split(" ").length <= 4 ? 190 : 136, W - 2 * X, 5);
  const blk = drawBlock(L, X, 330, { fill: t.text, hi: k.hi, marker: t.acc, markerInk: t.ink });
  const big = k.counted && k.n ? String(k.n) : "";
  out.push(doc(W, H, t, `${B(t, W, H, t.bg, t.bg2, 960, 1240, 470)}
    ${big ? (t.classic
      ? `<text x="${W + 30}" y="1330" text-anchor="end" font-size="820" font-weight="900" font-family="${BLACK}" fill="none" stroke="url(#accg)" stroke-width="5" stroke-opacity="0.28">${big}</text>`
      : `<text x="${W + 40}" y="1330" text-anchor="end" font-size="820" font-weight="900" font-family="${BLACK}" fill="${t.ink}" fill-opacity="0.09">${big}</text>`) : ""}
    ${top(1)}
    ${sticker(X, 215, k.kicker, 30, t.ink, t.acc, -4, t)}
    ${blk.svg}
    <g transform="translate(${X} ${Math.min(blk.y + 90, 1110)})">
      <rect x="8" y="8" width="300" height="104" rx="52" fill="${t.ink}"/><rect width="300" height="104" rx="52" fill="${t.stickerFill || t.paper}" stroke="${t.ink}" stroke-width="6"/>
      <text x="44" y="68" font-size="40" font-weight="900" font-family="${BLACK}" fill="${t.stickerText || t.ink}">SWIPE</text>
      <circle cx="244" cy="52" r="34" fill="${t.ink}"/><path d="M228 52 H258 M246 38 L260 52 L246 66" stroke="${t.acc}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    ${t.classic ? coverPreview(k, t, X, W, Math.min(blk.y + 90, 1110) + 140, H) : ""}`));

  // one slide per point
  for (const it of k.items) {
    const red = it.avoid, accent = red ? t.red : t.ink;
    const TL = await layout(it.text, 100, W - 2 * X - 120, 5, SANS, 800);
    const ch = TL.lines.length * TL.lh + 150;
    const cy = Math.max(580, 640 - (TL.lines.length - 3) * 40);
    const tb = drawBlock(TL, X + 60, cy + 50, { fill: t.cardText || t.ink, family: SANS, weight: 800 });
    const label = it.label;
    out.push(doc(W, H, t, `${B(t, W, H, t.bg, t.bg2, 140, 1260, 420)}
      ${top(it.slide + 1)}
      <text x="${X}" y="250" font-size="30" font-weight="800" letter-spacing="3" fill="${t.text}" fill-opacity="0.75">${esc(k.title.toUpperCase())}</text>
      <g><circle cx="${X + 105 + 10}" cy="${420 + 10}" r="105" fill="${t.ink}"/><circle cx="${X + 105}" cy="420" r="105" fill="${red ? t.red : t.acc}" stroke="${t.ink}" stroke-width="6"/>
      <text x="${X + 105}" y="${red ? 465 : 462}" text-anchor="middle" font-size="${red ? 130 : 120}" font-weight="900" font-family="${BLACK}" fill="${red ? "#fff" : t.ink}">${it.badge}</text></g>
      ${sticker(X + 250, 382, label, 30, red ? t.red : t.stickerFill || t.paper, red ? "#fff" : t.stickerText || t.ink, -3, t)}
      ${card(X, cy, W - 2 * X - 14, ch, t, red ? t.red : t.cardStroke || t.ink)}
      ${tb.svg}
      <g transform="translate(${W - X - 96} ${Math.min(cy + ch + 60, 1180)})"><circle cx="48" cy="48" r="48" fill="${t.ink}"/><path d="M30 48 H64 M52 34 L66 48 L52 62" stroke="${t.acc}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`));
  }

  // CTA slide (dark, so it pops after the bright slides)
  const icon = (x, y, label, pathD) => `${card(x, y, 250, 250, t, t.cardStroke || t.ink, t.paper, 36, 12)}
    <g transform="translate(${x + 125 - 40} ${y + 50})"><path d="${pathD}" fill="none" stroke="${t.cardText || t.ink}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g>
    <text x="${x + 125}" y="${y + 205}" text-anchor="middle" font-size="40" font-weight="900" font-family="${BLACK}" fill="${t.cardText || t.ink}">${label}</text>`;
  const CL = await layout("Found this useful?", 104, W - 2 * X, 2);
  const cb = drawBlock(CL, X, 260, { fill: "#fff", align: "center", boxW: W - 2 * X, hi: new Set(["useful"]), marker: t.classic ? t.acc : t.bg, markerInk: t.ink });
  out.push(doc(W, H, t, `${B(t, W, H, t.ink, t.bg, 540, 1500, 520)}
    ${handle(X, 110, t, "#fff")}<rect x="${W - X - 120}" y="70" width="120" height="58" rx="29" fill="${t.acc}"/><text x="${W - X - 60}" y="110" text-anchor="middle" font-size="28" font-weight="900" fill="${t.ink}">${N}/${N}</text>
    ${cb.svg}
    ${icon(X, 500, "SAVE", "M10 0 H70 V90 L40 66 L10 90 Z")}
    ${icon(X + 315, 500, "SHARE", "M0 45 L80 5 L55 85 L40 52 Z M40 52 L80 5")}
    ${icon(X + 630, 500, "FOLLOW", "M40 40 m-20 0 a20 20 0 1 0 40 0 a20 20 0 1 0 -40 0 M5 90 C5 62 75 62 75 90 M80 20 V50 M65 35 H95")}
    ${ctaCard(X, 830, W - 2 * X - 16, t)}
    <text x="${W / 2}" y="1200" text-anchor="middle" font-size="34" font-weight="800" fill="#fff" fill-opacity="0.85">A new tip every day</text>
    <text x="${W / 2}" y="1252" text-anchor="middle" font-size="30" font-weight="700" fill="#fff" fill-opacity="0.6">martidigitalmedia.com</text>`));
  return out;
}

// ---------- stories ----------
async function stories(p) {
  const t = themeFor(p), W = 1080, H = 1920, X = 90, k = content(p), out = {};
  // teaser for tomorrow: points are redacted to build curiosity
  const TL = await layout(k.title, 100, W - 2 * X, 3);
  const tb = drawBlock(TL, X, 420, { fill: t.text, hi: k.hi, marker: t.acc, markerInk: t.ink });
  let y = tb.y + 70, rows = "";
  const listH = k.items.length * 96 + 60;
  rows += card(X, y, W - 2 * X - 14, listH, t);
  k.items.forEach((it, i) => {
    const ry = y + 78 + i * 96;
    rows += `<circle cx="${X + 70}" cy="${ry - 12}" r="34" fill="${it.avoid ? t.red : t.ink}"/><text x="${X + 70}" y="${ry + 1}" text-anchor="middle" font-size="36" font-weight="900" fill="${it.avoid ? "#fff" : t.acc === "#FFFFFF" ? "#fff" : t.acc}">${it.badge}</text>`;
    rows += i === 0
      ? `<text x="${X + 130}" y="${ry}" font-size="38" font-weight="800" fill="${t.cardText || t.ink}">${esc(it.text.length > 30 ? it.text.slice(0, it.text.lastIndexOf(" ", 30)) + "…" : it.text)}</text>`
      : `<rect x="${X + 130}" y="${ry - 34}" width="${480 + ((i * 137) % 220)}" height="40" rx="20" fill="${t.cardText || t.ink}" fill-opacity="0.16"/>`;
  });
  y += listH + 60;
  const QL = await layout(k.counted ? `Can you guess #${k.n}?` : "Find out tomorrow at 7 AM.", 72, W - 2 * X, 2);
  const qb = drawBlock(QL, X, y, { fill: t.text, hi: new Set([`${k.n}`, "guess", "tomorrow"]), marker: t.acc, markerInk: t.ink });
  out.teaser = doc(W, H, t, `${B(t, W, H, t.bg, t.bg2, 980, 360, 420)}
    ${sticker(X, 290, "TOMORROW · 7 AM", 38, t.ink, t.acc, -4, t)}
    ${tb.svg}${rows}${qb.svg}
    ${handle(X, 1690, t, t.text)}`);

  // myth or fact (answer in next day's story)
  const q = p.story_quiz || { claim: "More keywords in your bullet points means more sales.", answer: "Myth" };
  const CL = await layout(`“${q.claim}”`, 84, W - 2 * X - 140, 5, SANS, 800);
  const cardH = CL.lines.length * CL.lh + 140;
  const cb = drawBlock(CL, X + 60, 660, { fill: t.cardText || t.ink, family: SANS, weight: 800, align: "center", boxW: W - 2 * X - 134 });
  const by = 600 + cardH + 90;
  out.quiz = doc(W, H, t, `${B(t, W, H, t.ink, t.bg, 1000, 1880, 330)}
    <text x="${W / 2}" y="430" text-anchor="middle" font-size="150" font-weight="900" font-family="${BLACK}" fill="#fff">MYTH <tspan fill="${t.acc === "#FFFFFF" ? t.bg : t.acc}">or</tspan></text>
    <text x="${W / 2}" y="${250}" text-anchor="middle" font-size="40" font-weight="800" letter-spacing="6" fill="#fff" fill-opacity="0.7">QUICK QUIZ</text>
    <text x="${W / 2}" y="590" text-anchor="middle" font-size="150" font-weight="900" font-family="${BLACK}" fill="${t.classic ? t.acc : t.bg}">FACT?</text>
    ${card(X, 640, W - 2 * X - 14, cardH, t, t.cardStroke || t.ink, t.paper)}
    ${cb.svg}
    ${card(X, by, 420, 150, t, t.ink, "#fff", 75, 10)}<text x="${X + 210}" y="${by + 98}" text-anchor="middle" font-size="62" font-weight="900" font-family="${BLACK}" fill="${t.ink}">MYTH</text>
    ${card(W - X - 434, by, 420, 150, t, t.ink, t.acc === "#FFFFFF" ? t.bg : t.acc, 75, 10)}<text x="${W - X - 224}" y="${by + 98}" text-anchor="middle" font-size="62" font-weight="900" font-family="${BLACK}" fill="${t.ink}">FACT</text>
    <text x="${W / 2}" y="${by + 270}" text-anchor="middle" font-size="42" font-weight="700" fill="#fff">Reply with your answer.</text>
    <text x="${W / 2}" y="${by + 335}" text-anchor="middle" font-size="42" font-weight="900" fill="${t.acc === "#FFFFFF" ? t.bg : t.acc}">Answer in tomorrow's story.</text>
    ${handle(X, 1690, t, "#fff")}`);
  // answer to yesterday's quiz
  const myth = /myth/i.test(q.answer || "");
  const QC = await layout(`“${q.claim}”`, 52, W - 2 * X - 120, 4, SANS, 700);
  const qcH = QC.lines.length * QC.lh + 90;
  const qcb = drawBlock(QC, X + 60, 420, { fill: t.cardText || t.ink, family: SANS, weight: 700 });
  const vy = 420 + qcH + 250;
  const WL = await layout(q.why || "", 62, W - 2 * X - 120, 7, SANS, 800);
  const whyH = WL.lines.length * WL.lh + 110;
  const wb = drawBlock(WL, X + 60, vy + 110, { fill: t.cardText || t.ink, family: SANS, weight: 800 });
  out.answer = doc(W, H, t, `${B(t, W, H, t.bg, t.bg2, 980, 300, 420)}
    ${sticker(X, 260, "YESTERDAY'S QUIZ", 36, t.ink, t.acc, -4, t)}
    ${card(X, 390, W - 2 * X - 14, qcH, t, t.cardStroke || t.ink, t.paper, 30, 10)}${qcb.svg}
    <g transform="rotate(-4 ${W / 2} ${vy - 60})"><rect x="${X + 10}" y="${vy - 170}" width="${W - 2 * X - 20}" height="190" rx="40" fill="${t.ink}"/>
    <rect x="${X}" y="${vy - 180}" width="${W - 2 * X - 20}" height="190" rx="40" fill="${myth ? t.red : t.acc === "#FFFFFF" ? t.paper : t.acc}" stroke="${t.ink}" stroke-width="6"/>
    <text x="${W / 2 - 10}" y="${vy - 40}" text-anchor="middle" font-size="140" font-weight="900" font-family="${BLACK}" fill="${myth ? "#fff" : t.ink}">${myth ? "✕ MYTH" : "✓ FACT"}</text></g>
    ${q.why ? card(X, vy + 60, W - 2 * X - 14, whyH, t, t.cardStroke || t.ink, t.paper) + wb.svg : ""}
    ${handle(X, 1690, t, t.text)}`);

  // lead story: the free audit offer (stories can't take comments, so it asks for a DM)
  const AL = await layout("Want us to check your listings?", 112, W - 2 * X, 4);
  const ab = drawBlock(AL, X, 400, { fill: t.classic ? "#fff" : t.text, hi: new Set(["check", "your", "listings?"]), marker: t.acc === "#FFFFFF" ? t.paper : t.acc, markerInk: t.ink });
  const ly = ab.y + 40;
  const checks = ["Titles, images & A+ content", "Ads & keywords", "Quick-commerce readiness"];
  let list = card(X, ly, W - 2 * X - 14, checks.length * 100 + 50, t);
  checks.forEach((c, i) => {
    const ry = ly + 88 + i * 100;
    list += `<circle cx="${X + 70}" cy="${ry - 13}" r="32" fill="${t.ink}"/><text x="${X + 70}" y="${ry + 1}" text-anchor="middle" font-size="38" font-weight="900" fill="${t.acc === "#FFFFFF" ? "#fff" : t.acc}">✓</text>
      <text x="${X + 130}" y="${ry}" font-size="44" font-weight="800" fill="${t.cardText || t.ink}">${esc(c)}</text>`;
  });
  const cy2 = ly + checks.length * 100 + 50 + 50;
  out.cta = doc(W, H, t, `${B(t, W, H, t.bg, t.bg2, 980, 300, 420)}
    ${sticker(X, 260, "FREE · NO CATCH", 38, t.ink, t.acc, -4, t)}
    ${ab.svg}${list}
    ${ctaCard(X, cy2, W - 2 * X - 16, t, "DM us")}
    <text x="${W / 2}" y="${cy2 + 360}" text-anchor="middle" font-size="40" font-weight="800" fill="${t.classic ? "#fff" : t.text}">or tap the link in our bio</text>
    ${handle(X, 1690, t, t.classic ? "#fff" : t.text)}`);
  return { t, ...out };
}

async function newPostStory(p, postImg, file) {
  const t = themeFor(p), W = 1080, H = 1920, X = 90;
  const cw = 800, chh = 1000, cx = (W - cw) / 2, cy = 400;
  const img = await sharp(postImg).resize(cw, chh).composite([{ input: Buffer.from(`<svg width="${cw}" height="${chh}"><rect width="${cw}" height="${chh}" rx="30" fill="#fff"/></svg>`), blend: "dest-in" }]).png().toBuffer();
  const base = doc(W, H, t, `${B(t, W, H, t.bg, t.bg2, 900, 300, 420)}
    <rect x="${cx + 16}" y="${cy + 16}" width="${cw}" height="${chh}" rx="30" fill="${t.ink}"/>
    <rect x="${cx - 6}" y="${cy - 6}" width="${cw + 12}" height="${chh + 12}" rx="34" fill="${t.ink}"/>
    ${sticker(X, 250, "NEW POST", 44, t.ink, t.acc, -5, t)}
    ${sticker(W - X - 330, 1420, "READ IT NOW", 34, t.stickerFill || t.paper, t.stickerText || t.ink, 4, t)}
    ${handle(X, 1690, t, t.text)}`);
  await sharp(Buffer.from(base)).composite([{ input: img, left: cx, top: cy }]).jpeg({ quality: 90, mozjpeg: true }).toFile(file);
}

// ---------- reel ----------
const clamp = (v) => Math.min(1, Math.max(0, v));
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeBack = (x) => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const BEAT = 0.5; // 120 BPM

async function reel(p, file) {
  const t = themeFor(p), k = content(p), FPS = 30, W = 1080, H = 1920, X = 90;
  // pre-layout every segment once
  const hookL = await layout(k.title, k.title.split(" ").length <= 4 ? 190 : 140, W - 2 * X, 5);
  const segs = [{ type: "hook", dur: 2.2, L: hookL }];
  for (const it of k.items) segs.push({ type: "item", dur: 2.1, it, L: await layout(it.text, 100, W - 2 * X - 120, 6, SANS, 800) });
  const endL = await layout("Save it. Share it. Sell faster.", 116, W - 2 * X, 4);
  segs.push({ type: "end", dur: 4.5, L: endL }); // long enough to read the AUDIT call-to-action
  let acc0 = 0; for (const s of segs) { s.start = acc0; acc0 += s.dur; }
  const total = acc0;

  const audio = file.replace(/\.mp4$/, ".m4a");
  beatTrack(audio, total, segs.slice(1).map((s) => s.start));
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-",
    "-i", audio, "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-profile:v", "high", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
    "-shortest", "-movflags", "+faststart", file], { stdio: ["pipe", "inherit", "inherit"] });

  let frames = 0;
  for (const [si, seg] of segs.entries()) {
    const n = Math.round(seg.dur * FPS);
    const dark = seg.type === "end" || (seg.type === "item" && seg.it.slide % 2 === 0);
    const fill = dark ? t.ink : t.bg, blob = dark ? t.bg : t.bg2, txt = dark || t.classic ? "#fff" : t.text;
    const prevDark = si > 0 && (segs[si - 1].type === "end" || (segs[si - 1].type === "item" && segs[si - 1].it.slide % 2 === 0));
    for (let f = 0; f < n; f++) {
      const tl = f / FPS, tt = seg.start + tl;
      const pulse = 1 + 0.05 * Math.exp(-10 * (tt % BEAT));
      const zoom = 1 + 0.035 * (tl / seg.dur);
      const pop = (d) => ({ o: clamp((tl - d) / 0.12), s: 0.4 + 0.6 * easeBack((tl - d) / 0.32), dy: 0 });
      let body = "";
      if (seg.type === "hook") {
        body += sticker(X, 600 - 40 * (1 - easeBack(tl / 0.35)), k.kicker, 38, t.ink, t.acc, -4 * pulse, t);
        const mP = easeOut((tl - 1.6) / 0.35);
        body += drawBlock(seg.L, X, 730, { fill: txt, hi: k.hi, marker: t.acc, markerInk: t.ink, markerP: mP, anim: (i) => pop(0.25 + i * 0.12) }).svg;
        const sy = 730 + seg.L.lines.length * seg.L.lh + 130;
        body += `<g opacity="${clamp((tl - 2.1) / 0.2)}">${sticker(X, sy, "STAY TILL THE END", 32, t.stickerFill || t.paper, t.stickerText || t.ink, 3, t)}</g>`;
      } else if (seg.type === "item") {
        const it = seg.it, red = it.avoid;
        const s = 2.4 - 1.4 * easeBack(tl / 0.3);
        body += `<g transform="translate(${X + 120} 680) scale(${s * (tl > 0.3 ? pulse : 1)})" opacity="${clamp(tl / 0.1)}">
          <circle cx="12" cy="12" r="120" fill="${dark ? "#000" : t.ink}" fill-opacity="${dark ? 0.35 : 1}"/><circle r="120" fill="${red ? t.red : t.acc === "#FFFFFF" && dark ? t.bg : t.acc}" stroke="${t.ink}" stroke-width="6"/>
          <text y="${red ? 50 : 48}" text-anchor="middle" font-size="${red ? 150 : 140}" font-weight="900" font-family="${BLACK}" fill="${red ? "#fff" : t.ink}">${it.badge}</text></g>`;
        body += `<g opacity="${clamp((tl - 0.2) / 0.15)}">${sticker(X + 280, 640 - 30 * (1 - easeOut((tl - 0.2) / 0.3)), it.label, 36, red ? t.red : t.stickerFill || t.paper, red ? "#fff" : t.stickerText || t.ink, -3, t)}</g>`;
        const ch = seg.L.lines.length * seg.L.lh + 140, cy = 900;
        const cardRise = 120 * (1 - easeOut((tl - 0.15) / 0.35));
        body += `<g transform="translate(0 ${cardRise})" opacity="${clamp((tl - 0.15) / 0.15)}">${card(X, cy, W - 2 * X - 14, ch, t, red ? t.red : t.cardStroke || t.ink)}</g>`;
        body += drawBlock(seg.L, X + 60, cy + 45, { fill: t.cardText || t.ink, family: SANS, weight: 800, anim: (i) => pop(0.4 + i * 0.07) }).svg;
      } else {
        body += `<g transform="translate(${W / 2} 640) scale(${easeBack(tl / 0.4) * pulse})">${logoBadge(0, 0, 130, t)}</g>`;
        body += drawBlock(seg.L, X, 820, { fill: "#fff", align: "center", boxW: W - 2 * X, hi: new Set(["sell", "faster"]), marker: t.acc === "#FFFFFF" ? t.bg : t.acc, markerInk: t.ink, markerP: easeOut((tl - 1.3) / 0.3), anim: (i) => pop(0.3 + i * 0.13) }).svg;
        const by = 820 + seg.L.lines.length * seg.L.lh + 110;
        body += `<g opacity="${clamp((tl - 1.4) / 0.2)}" transform="translate(${W / 2} ${by + 145}) scale(${tl > 1.6 ? pulse : 0.6 + 0.4 * easeBack((tl - 1.4) / 0.3)}) translate(${-W / 2} ${-(by + 145)})">
          ${ctaCard(X, by, W - 2 * X - 16, t)}</g>`;
      }
      const svg = doc(W, H, t, `${t.classic ? classicBg(W, H, 860 + 40 * Math.sin(tt / 2), 300 + (si % 2) * 1100) : bg(W, H, fill, blob, 920 + 30 * Math.sin(tt), 1650, 520)}
        <g transform="translate(${W / 2} ${H / 2}) scale(${zoom}) translate(${-W / 2} ${-H / 2})">${body}</g>
        ${si > 0 && tl < 0.3 ? `<g transform="translate(${(W + 60) * easeOut(tl / 0.3)} 0)"><rect x="0" width="${W}" height="${H}" fill="${t.classic ? t.bg2 : prevDark ? t.ink : t.bg}"/><rect x="-40" width="40" height="${H}" fill="${t.acc === "#FFFFFF" ? t.paper : t.acc}"/></g>` : ""}
        <rect x="${X}" y="130" width="${W - 2 * X}" height="12" rx="6" fill="#000" fill-opacity="0.18"/>
        <rect x="${X}" y="130" width="${(W - 2 * X) * Math.min(1, tt / total)}" height="12" rx="6" fill="${dark || t.classic ? (t.acc === "#FFFFFF" ? t.bg : t.acc) : t.ink}"/>
        ${handle(X, 1600, t, txt)}`);
      const buf = await sharp(Buffer.from(svg)).raw().toBuffer();
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      frames++;
    }
  }
  ff.stdin.end();
  await new Promise((r, j) => ff.on("close", (c) => (c === 0 ? r() : j(new Error("ffmpeg " + c)))));
  fs.unlinkSync(audio);
  console.log("reel", path.basename(file), t.name, frames, "frames", total.toFixed(1) + "s");
}

// original beat we synthesise ourselves (no licence issues): 120 BPM kick, snare, hats, bass, chord stabs, whooshes on transitions
function beatTrack(out, dur, hits) {
  const tau = "mod(t,0.5)";
  const kick = `0.85*sin(2*PI*(45*${tau}+(120/30)*(1-exp(-30*${tau}))))*exp(-8*${tau})`;
  const snare = `0.22*(2*random(1)-1)*exp(-22*mod(t+0.5,1))`;
  const hat = `0.07*(2*random(2)-1)*exp(-80*mod(t+0.25,0.5))`;
  const bar = "mod(t,8)";
  const root = `if(lt(${bar},2),110,if(lt(${bar},4),87.31,if(lt(${bar},6),130.81,98)))`;
  const bass = `0.20*sin(2*PI*${root}*t)*(0.55+0.45*exp(-5*${tau}))`;
  const third = `if(lt(${bar},2),261.63,if(lt(${bar},4),220,if(lt(${bar},6),329.63,246.94)))`;
  const fifth = `if(lt(${bar},2),329.63,if(lt(${bar},4),261.63,if(lt(${bar},6),392,293.66)))`;
  const stab = `0.06*(sin(2*PI*${third}*t)+sin(2*PI*${fifth}*t)+0.6*sin(2*PI*2*${root}*t))*exp(-6*mod(t+0.25,1))`;
  const whoosh = hits.map((h) => `0.28*(2*random(3)-1)*exp(-pow((t-${(h - 0.08).toFixed(2)})/0.09,2))`).join("+") || "0";
  const expr = [kick, snare, hat, bass, stab, whoosh].join("+").replace(/,/g, "\\,");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `aevalsrc=${expr}:s=48000:d=${dur}`,
    "-af", `highpass=f=30,alimiter=limit=0.85,afade=t=in:d=0.3,afade=t=out:st=${(dur - 1.2).toFixed(2)}:d=1.2`, "-ac", "2", "-c:a", "aac", "-b:a", "160k", out]);
}

const jpg = (svg, file) => sharp(Buffer.from(svg)).flatten({ background: "#000" }).jpeg({ quality: 90, mozjpeg: true }).toFile(file);

module.exports = { carouselSlides, stories, newPostStory, reel, themeFor, jpg, beatTrack, logoBadge, defs, THEMES };

if (require.main === module) (async () => {
  const id = process.argv[2], outDir = path.resolve(process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : path.join(ROOT, "samples", id || ""));
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, "posts.json"), "utf8")).find((x) => x.id === id);
  if (!p) { console.error("usage: node tools/studio.cjs <post id> [outDir] [--no-reel] [--theme=classic]"); process.exit(1); }
  const th = process.argv.find((a) => a.startsWith("--theme="));
  if (th) p.theme_color = th.slice(8);
  fs.mkdirSync(outDir, { recursive: true });
  const slides = await carouselSlides(p);
  for (const [i, s] of slides.entries()) await jpg(s, path.join(outDir, `carousel-${i + 1}.jpg`));
  const st = await stories(p);
  await jpg(st.teaser, path.join(outDir, "story-teaser.jpg"));
  await jpg(st.quiz, path.join(outDir, "story-quiz.jpg"));
  if (p.image && fs.existsSync(path.join(ROOT, p.image))) await newPostStory(p, path.join(ROOT, p.image), path.join(outDir, "story-newpost.jpg"));
  console.log(`carousel ${slides.length} slides (${themeFor(p).name}); stories done`);
  if (!process.argv.includes("--no-reel")) await reel(p, path.join(outDir, "reel.mp4"));
})().catch((e) => { console.error(e); process.exit(1); });
