// Renders 1080x1350 branded JPEG post images for every post in posts.json that has a "card" and no image yet.
// Usage: node tools/render.cjs            (only missing images)
//        node tools/render.cjs --all      (re-render all)
//        node tools/render.cjs <post id>  (one post)
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const posts = JSON.parse(fs.readFileSync(path.join(ROOT, "posts.json"), "utf8")).filter((p) => p.card && p.image);
const arg = process.argv[2];

const C = { brand: "#0e1a2b", dark: "#0a1422", soft: "#16263d", on: "#f5f7fa", muted: "#a9b6c8", gold: "#e8b04b", goldL: "#f6d58e", goldD: "#d99b2b" };
const W = 1080, H = 1350, X = 90, FONT = "Segoe UI, Arial, sans-serif";
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// rough text width: narrow and wide glyphs differ a lot in Segoe UI
function tw(s, size, bold) {
  let w = 0;
  for (const ch of s) w += /[il.,:;|'!1 ]/.test(ch) ? 0.3 : /[mwMW₹%]/.test(ch) ? 0.85 : /[A-Z0-9]/.test(ch) ? 0.64 : 0.53;
  return w * size * (bold ? 1.07 : 1);
}
function wrap(text, size, maxW, bold) {
  const lines = []; let cur = "";
  for (const word of text.split(" ")) {
    const t = cur ? cur + " " + word : word;
    if (tw(t, size, bold) > maxW && cur) { lines.push(cur); cur = word; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

const ROT = "rotate(-18 32 34)", BACK = "M3 34 A29 9.5 0 0 1 61 34", FRONT = "M3 34 A29 9.5 0 0 0 61 34";
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="${BACK}" transform="${ROT}" stroke="url(#gold)" stroke-opacity="0.4" stroke-width="2.4" fill="none"/>
  <path d="M19 46 V21 L32 35 L45 21 V46" stroke="url(#gold)" stroke-width="7.5" fill="none" mask="url(#cross)"/>
  <path d="${FRONT}" transform="${ROT}" stroke="url(#comet)" stroke-width="3.2" stroke-linecap="round" fill="none"/>
  <g transform="${ROT}"><circle cx="61" cy="34" r="3.7" fill="#fff1cf"/></g></g>`;

function build(p, k) {
  const c = p.card, t = p.type;
  const sz = { title: 80 * k, item: 40 * k, tag: 34 * k, note: 32 * k, box: 48 * k };
  let y = 140, body = "";
  const founder = t === "founder";
  if (founder) y = 560;

  // kicker
  const kw = tw(c.kicker, 26, true) * 1.18 + 56;
  body += `<rect x="${X}" y="${y - 40}" width="${kw}" height="58" rx="29" fill="none" stroke="${C.gold}" stroke-width="2"/>
  <text x="${X + 28}" y="${y - 2}" font-size="26" font-weight="700" letter-spacing="4" fill="${C.gold}">${esc(c.kicker)}</text>`;
  y += 70;

  // title
  for (const line of wrap(c.title, sz.title, W - 2 * X, true)) {
    y += sz.title * 1.12;
    body += `<text x="${X}" y="${y}" font-size="${sz.title}" font-weight="800" fill="${C.on}">${esc(line)}</text>`;
  }
  // gold underline accent
  y += 34; body += `<rect x="${X}" y="${y}" width="110" height="7" rx="3.5" fill="${C.gold}"/>`; y += 40;

  if (c.box) {
    const bh = sz.box * 2.4;
    body += `<rect x="${X}" y="${y}" width="${W - 2 * X}" height="${bh}" rx="22" fill="${C.soft}" stroke="${C.gold}" stroke-width="3"/>
    <text x="${W / 2}" y="${y + bh / 2 + sz.box * 0.36}" text-anchor="middle" font-size="${sz.box}" font-weight="800" fill="${C.goldL}">${esc(c.box)}</text>`;
    y += bh + 44;
  }

  const cards = t === "mythfact" || t === "price";
  for (const [i, it] of c.items.entries()) {
    if (founder) {
      y += (i === 0 ? sz.item * 1.25 : sz.item) * 1.3;
      body += `<text x="${X}" y="${y}" font-size="${i === 0 ? sz.item * 1.25 : sz.item * 0.85}" font-weight="${i === 0 ? 800 : 500}" fill="${i === 0 ? C.goldL : C.muted}">${esc(it.text)}</text>`;
      continue;
    }
    const pill = it.tag.length > 2;
    const tagW = pill ? tw(it.tag, sz.tag, true) + 40 : sz.tag * 1.9;
    const tx = cards ? X + 36 : X;
    const textX = cards ? X + 36 : tx + tagW + 28;
    const textW = W - X - textX - (cards ? 36 : 0);
    const lines = wrap(it.text, sz.item, textW, false);
    const lh = sz.item * 1.32;
    if (cards) {
      const ch = 36 + sz.tag * 1.6 + 22 + lines.length * lh + 18;
      const myth = it.tag === "MYTH" || it.tag === "ALONE";
      body += `<rect x="${X}" y="${y}" width="${W - 2 * X}" height="${ch}" rx="24" fill="${myth ? "#1a2638" : C.soft}" stroke="${myth ? "#3a4a62" : C.gold}" stroke-opacity="${myth ? 1 : 0.7}" stroke-width="2"/>
      <rect x="${tx}" y="${y + 36}" width="${tagW}" height="${sz.tag * 1.6}" rx="${sz.tag * 0.8}" fill="${myth ? "#3a4a62" : C.gold}"/>
      <text x="${tx + tagW / 2}" y="${y + 36 + sz.tag * 1.13}" text-anchor="middle" font-size="${sz.tag}" font-weight="800" fill="${myth ? C.on : C.brand}">${esc(it.tag)}</text>`;
      let ly = y + 36 + sz.tag * 1.6 + 22;
      for (const l of lines) { ly += lh * 0.85; body += `<text x="${textX}" y="${ly}" font-size="${sz.item}" fill="${myth ? C.muted : C.on}">${esc(l)}</text>`; ly += lh * 0.15; }
      y += ch + 26;
    } else {
      const no = it.tag === "✕";
      const cy = y + sz.item * 0.62;
      body += pill
        ? `<rect x="${tx}" y="${cy - sz.tag * 0.8}" width="${tagW}" height="${sz.tag * 1.6}" rx="${sz.tag * 0.8}" fill="${C.gold}"/>
           <text x="${tx + tagW / 2}" y="${cy + sz.tag * 0.34}" text-anchor="middle" font-size="${sz.tag * 0.86}" font-weight="800" fill="${C.brand}">${esc(it.tag)}</text>`
        : `<circle cx="${tx + tagW / 2}" cy="${cy}" r="${tagW / 2}" fill="${no ? "#c4544a" : C.gold}"/>
           <text x="${tx + tagW / 2}" y="${cy + sz.tag * 0.36}" text-anchor="middle" font-size="${sz.tag}" font-weight="800" fill="${no ? C.on : C.brand}">${esc(it.tag)}</text>`;
      let ly = y;
      for (const l of lines) { ly += lh; body += `<text x="${textX}" y="${ly - lh * 0.22}" font-size="${sz.item}" fill="${C.on}">${esc(l)}</text>`; }
      y = Math.max(ly, y + (pill ? sz.tag * 1.6 : tagW)) + 30 * k;
    }
  }

  if (c.note) {
    y += 14;
    for (const l of wrap(c.note, sz.note, W - 2 * X, false)) { y += sz.note * 1.35; body += `<text x="${X}" y="${y}" font-size="${sz.note}" font-style="italic" fill="${C.muted}">${esc(l)}</text>`; }
  }
  let bottom = y;
  if (c.cta) {
    const cw = tw(c.cta, 34, true) + 80, cy = Math.max(y + 50, 1110);
    body += `<rect x="${X}" y="${cy}" width="${cw}" height="76" rx="38" fill="url(#goldbtn)"/>
    <text x="${X + cw / 2}" y="${cy + 49}" text-anchor="middle" font-size="34" font-weight="800" fill="${C.brand}">${esc(c.cta)}</text>`;
    bottom = cy + 76;
  }
  return { body, bottom };
}

async function render(p) {
  let k = 1, r;
  for (; k > 0.6; k -= 0.04) { r = build(p, k); if (r.bottom <= 1205) break; }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${C.soft}"/><stop offset="1" stop-color="${C.dark}"/></linearGradient>
    <radialGradient id="glow" cx="0.85" cy="0.08" r="0.6"><stop offset="0" stop-color="${C.gold}" stop-opacity="0.22"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.goldL}"/><stop offset="0.55" stop-color="${C.gold}"/><stop offset="1" stop-color="${C.goldD}"/></linearGradient>
    <linearGradient id="goldbtn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.goldL}"/><stop offset="1" stop-color="${C.gold}"/></linearGradient>
    <linearGradient id="comet" gradientUnits="userSpaceOnUse" x1="3" y1="0" x2="61" y2="0"><stop offset="0" stop-color="${C.gold}" stop-opacity="0"/><stop offset="0.55" stop-color="${C.gold}" stop-opacity="0.9"/><stop offset="1" stop-color="${C.goldL}"/></linearGradient>
    <mask id="cross" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="${FRONT}" transform="${ROT}" stroke="#000" stroke-width="7.5" fill="none"/></mask>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <ellipse cx="930" cy="150" rx="330" ry="92" transform="rotate(-18 930 150)" fill="none" stroke="${C.gold}" stroke-opacity="0.16" stroke-width="3"/>
  <circle cx="1238" cy="150" r="0" fill="none"/>
  ${r.body}
  <line x1="${X}" y1="1232" x2="${W - X}" y2="1232" stroke="${C.muted}" stroke-opacity="0.25" stroke-width="2"/>
  ${mark(X - 6, 1244, 1.15)}
  <text x="${X + 76}" y="1292" font-size="30" font-weight="800" fill="${C.on}">Marti <tspan font-weight="500" fill="${C.muted}" font-size="22" letter-spacing="3">DIGITAL MEDIA</tspan></text>
  <text x="${W - X}" y="1290" text-anchor="end" font-size="26" fill="${C.gold}">martidigitalmedia.com</text>
</svg>`;
  const layers = [];
  if (p.type === "founder") {
    const d = 360;
    const photo = await sharp(path.join(ROOT, "assets/founder.webp")).resize(d, d)
      .composite([{ input: Buffer.from(`<svg width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${d / 2}" fill="#fff"/></svg>`), blend: "dest-in" }]).png().toBuffer();
    const ring = Buffer.from(`<svg width="${d + 24}" height="${d + 24}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.goldL}"/><stop offset="1" stop-color="${C.goldD}"/></linearGradient></defs><circle cx="${d / 2 + 12}" cy="${d / 2 + 12}" r="${d / 2 + 8}" fill="none" stroke="url(#g)" stroke-width="7"/></svg>`);
    layers.push({ input: ring, left: X - 12, top: 108 }, { input: photo, left: X, top: 120 });
  }
  const file = path.join(ROOT, p.image);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(Buffer.from(svg)).composite(layers).flatten({ background: C.dark }).jpeg({ quality: 90, mozjpeg: true }).toFile(file);
  console.log(p.id, "k=" + k.toFixed(2), "bottom=" + Math.round(r.bottom));
}

(async () => {
  for (const p of posts) {
    const want = arg === "--all" || arg === p.id || (!arg && !fs.existsSync(path.join(ROOT, p.image)));
    if (want) await render(p);
  }
})();
