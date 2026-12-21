// Profile kit: Facebook cover, LinkedIn Page banner and Instagram highlight covers, in Marti's brand.
// Facts only from the website. Free, no tokens. Usage: node tools/profile-kit.cjs  (writes profile-kit/*.png)
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const studio = require("./studio.cjs");

const OUT = path.join(__dirname, "..", "profile-kit");
fs.mkdirSync(OUT, { recursive: true });
const T = studio.THEMES.gold;
const BLACK = "Segoe UI Black, Segoe UI, Arial", SANS = "Segoe UI, Arial, sans-serif";
const NAVY = "#06101F", NAVY2 = "#0D2146", GOLD = "#F2B544", GOLD2 = "#FFE3A3";

const defs = `${studio.defs(T)}<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${NAVY2}"/><stop offset="1" stop-color="${NAVY}"/></linearGradient>
  <radialGradient id="glowA"><stop offset="0" stop-color="#2F6BFF" stop-opacity=".45"/><stop offset="1" stop-color="#2F6BFF" stop-opacity="0"/></radialGradient>
  <radialGradient id="glowB"><stop offset="0" stop-color="${GOLD}" stop-opacity=".35"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD2}"/><stop offset="1" stop-color="${GOLD}"/></linearGradient>
</defs>`;

const chip = (x, y, text, size = 30, fill = "url(#gold)", ink = NAVY) => {
  const w = text.length * size * 0.56 + size * 1.6;
  return `<g transform="translate(${x} ${y})"><rect x="${-w / 2}" y="${-size * 1.05}" width="${w}" height="${size * 1.9}" rx="${size * 0.95}" fill="${fill}"/>
    <text y="${size * 0.33}" text-anchor="middle" font-family="${BLACK}" font-size="${size}" fill="${ink}">${text}</text></g>`;
};
const grid = (w, h, step, o) => {
  let s = `<g stroke="#fff" stroke-opacity="${o}" stroke-width="1.5">`;
  for (let x = 0; x < w; x += step) s += `<path d="M${x} 0V${h}"/>`;
  for (let y = 0; y < h; y += step) s += `<path d="M0 ${y}H${w}"/>`;
  return s + "</g>";
};
const MARKETS = "Amazon · Flipkart · Blinkit · Zepto · Instamart";

async function png(name, w, h, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs}${body}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, name));
  console.log("wrote", name);
}

(async () => {
  // Facebook cover 1640x624; phones crop the sides, so everything important sits in the middle 1200 px
  await png("facebook-cover.png", 1640, 624, `<rect width="1640" height="624" fill="url(#bg)"/>${grid(1640, 624, 52, 0.05)}
    <circle cx="300" cy="120" r="520" fill="url(#glowA)"/><circle cx="1400" cy="560" r="520" fill="url(#glowB)"/>
    <text x="820" y="210" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="800" fill="${GOLD2}" letter-spacing="8">MARKETPLACE GROWTH FOR D2C BRANDS</text>
    <text x="820" y="318" text-anchor="middle" font-family="${BLACK}" font-size="96" fill="#fff">Sell at the speed of <tspan fill="url(#gold)">wind.</tspan></text>
    <text x="820" y="384" text-anchor="middle" font-family="${SANS}" font-size="34" font-weight="700" fill="#C9D4E6">Listings · Ads · Quick commerce · Weekly reports</text>
    ${chip(820, 470, "Free 2-minute audit → martidigitalmedia.com/audit", 30)}
    <text x="820" y="574" text-anchor="middle" font-family="${SANS}" font-size="26" font-weight="700" fill="#8FA3C2">${MARKETS}</text>`);

  // LinkedIn Page banner 1128x191; the Page logo covers the bottom-left on desktop, so text sits right of centre
  await png("linkedin-banner.png", 1128, 191, `<rect width="1128" height="191" fill="url(#bg)"/>${grid(1128, 191, 32, 0.05)}
    <circle cx="1000" cy="40" r="300" fill="url(#glowB)"/>
    <text x="1090" y="72" text-anchor="end" font-family="${BLACK}" font-size="44" fill="#fff">Sell at the speed of <tspan fill="url(#gold)">wind.</tspan></text>
    <text x="1090" y="112" text-anchor="end" font-family="${SANS}" font-size="20" font-weight="700" fill="#C9D4E6">Marketplace growth for D2C brands · ${MARKETS}</text>
    <text x="1090" y="152" text-anchor="end" font-family="${BLACK}" font-size="20" fill="${GOLD}">Free 2-minute audit: martidigitalmedia.com/audit</text>`);

  // Instagram highlight covers (1080x1920; Instagram shows the middle as a circle)
  const icons = {
    "Free audit": `<circle r="120" fill="none" stroke="${NAVY}" stroke-width="22"/><path d="M-50 0 l35 35 l70 -80" fill="none" stroke="${NAVY}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>`,
    Services: `<path d="M-120 -80 h36 l36 136 h124 l30 -96 h-176" fill="none" stroke="${NAVY}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/><circle cx="-20" cy="100" r="20" fill="${NAVY}"/><circle cx="80" cy="100" r="20" fill="${NAVY}"/>`,
    Tips: `<path d="M0 -130 a90 90 0 0 1 56 160 v30 h-112 v-30 a90 90 0 0 1 56 -160z" fill="none" stroke="${NAVY}" stroke-width="22" stroke-linejoin="round"/><path d="M-44 100 h88 M-30 132 h60" stroke="${NAVY}" stroke-width="22" stroke-linecap="round"/>`,
    "How it works": `<rect x="-90" y="-120" width="180" height="240" rx="24" fill="none" stroke="${NAVY}" stroke-width="22"/><path d="M-46 50 v-30 M0 50 v-70 M46 50 v-110" stroke="${NAVY}" stroke-width="22" stroke-linecap="round"/>`,
    Contact: `<path d="M-120 -80 h240 v160 h-240 z M-120 -80 l120 90 l120 -90" fill="none" stroke="${NAVY}" stroke-width="22" stroke-linejoin="round"/>`,
  };
  for (const [name, ic] of Object.entries(icons)) {
    await png(`highlight-${name.toLowerCase().replace(/\s+/g, "-")}.png`, 1080, 1920, `<rect width="1080" height="1920" fill="url(#bg)"/>
      <circle cx="540" cy="960" r="430" fill="url(#glowB)"/><circle cx="540" cy="960" r="300" fill="url(#gold)"/><g transform="translate(540 960)">${ic}</g>
      <text x="540" y="1420" text-anchor="middle" font-family="${BLACK}" font-size="72" fill="#fff">${name}</text>`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
