// Reel v2: the 2026 "explainer" format. A voiceover (free, offline Kokoro TTS) drives everything:
// big word-by-word captions with the spoken word in gold, a punch-in on every beat, an example listing on a
// phone that gets fixed step by step, and our own beat ducked under the voice. Free, no tokens, no stock.
// Usage: node tools/reel2.cjs [out.mp4] [voice]
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const sharp = require("sharp");
const studio = require("./studio.cjs");

const W = 1080, H = 1920, FPS = 30, GAP = 0.22;
const NAVY = "#06101F", NAVY2 = "#0D2146", GOLD = "#F2B544", GOLD2 = "#FFE3A3", RED = "#FF5A5F", GREEN = "#3EE29B", INK = "#0B1626";
const FONT = "Segoe UI Black, Segoe UI, Arial", SANS = "Segoe UI, Arial, sans-serif";
const T = studio.THEMES.gold;

// What is said, and what the captions show (captions write "A+", the voice says "A plus").
let SCRIPT = [
  { say: "Your product isn't the problem.", show: "Your product isn't the problem." },
  { say: "Your listing is.", show: "Your listing is." },
  { say: "Fix one. Put the words buyers search for at the start of your title.", show: "Fix 1: put the words buyers search for at the START of your title." },
  { say: "Fix two. Use every image slot. Lifestyle, size, and benefits.", show: "Fix 2: use EVERY image slot. Lifestyle, size, benefits." },
  { say: "Fix three. Add A plus content, so shoppers can compare, and buy.", show: "Fix 3: add A+ content, so shoppers compare and BUY." },
  { say: "Same product. Better listing.", show: "Same product. Better listing." },
  { say: "Want us to check yours? Comment audit. It's free, and takes two minutes.", show: "Want us to check yours? Comment AUDIT. Free, 2 minutes." },
];

// --script=file.json swaps in another script with the same 7-beat shape:
// { "sticker": "HOOK STICKER", "lines": [ {"say": "...", "show": "..."} x7 ] }  (hook, problem, fix 1 title, fix 2 images, fix 3 A+, result, CTA)
let HOOK_STICKER = "IT'S NOT THE PRODUCT";
const scriptArg = process.argv.find((a) => a.startsWith("--script="));
if (scriptArg) {
  const j = JSON.parse(fs.readFileSync(scriptArg.slice(9), "utf8"));
  if (!Array.isArray(j.lines) || j.lines.length !== 7 || j.lines.some((l) => !l.say || !l.show)) throw new Error("script needs exactly 7 lines with say + show");
  SCRIPT = j.lines; HOOK_STICKER = j.sticker || HOOK_STICKER;
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const out = (x) => 1 - Math.pow(1 - clamp(x), 4);
const inout = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const back = (x) => { x = clamp(x); const c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, k) => a + (b - a) * k;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ------------------------------------------------------------ voice + timing
function makeVoice(dir, voice) {
  if (process.argv.includes("--no-voice")) {  // visual draft: estimate how long each line takes to say
    return SCRIPT.map((s) => +(0.35 + s.say.split(/\s+/).length / 2.9).toFixed(2));
  }
  const lines = path.join(dir, "lines.json");
  fs.writeFileSync(lines, JSON.stringify(SCRIPT.map((s) => s.say)));
  const r = execFileSync("python", [path.join(__dirname, "voice.py"), lines, dir, voice], { encoding: "utf8" });
  return JSON.parse(r.trim().split("\n").pop()).durations;
}

function timeline(durs) {
  let t = 0.15;
  return SCRIPT.map((s, i) => {
    const b = { ...s, i, start: t, dur: durs[i], end: t + durs[i] };
    t = b.end + GAP + (i === 1 || i === 5 ? 0.2 : 0);   // a breath after the hook and after the result
    // word timings: spread across the spoken audio by word length (plus a little per word for the gaps)
    const words = s.show.split(/\s+/), weight = words.map((w) => w.replace(/[^\w+]/g, "").length + 2);
    const sum = weight.reduce((a, c) => a + c, 0), speak = b.dur - 0.12;
    let acc = 0;
    b.words = words.map((w, k) => { const ws = b.start + 0.06 + speak * (acc / sum); acc += weight[k]; return { w, s: ws, e: b.start + 0.06 + speak * (acc / sum) }; });
    // caption groups: up to 3 words / 16 characters, and a new group after punctuation
    b.groups = []; let g = [];
    for (const wd of b.words) {
      const len = g.map((x) => x.w).join(" ").length + wd.w.length;
      if (g.length && (g.length >= 3 || len > 16)) { b.groups.push(g); g = []; }
      g.push(wd);
      if (/[.:?!,]$/.test(wd.w)) { b.groups.push(g); g = []; }
    }
    if (g.length) b.groups.push(g);
    return b;
  });
}

// ------------------------------------------------------------ drawing
const DOTS = Array.from({ length: 30 }, (_, i) => ({ x: (i * 397) % W, y: (i * 733) % H, r: 5 + (i * 13) % 20, s: 0.3 + ((i * 7) % 10) / 10, o: 0.04 + ((i * 11) % 10) / 100 }));
function background(t, tint) {
  const ax = 280 + 170 * Math.sin(t * 0.4), ay = 520 + 140 * Math.cos(t * 0.33), bx = 820 + 150 * Math.cos(t * 0.29), by = 1420 + 170 * Math.sin(t * 0.37);
  return `<rect width="${W}" height="${H}" fill="url(#base)"/><circle cx="${ax}" cy="${ay}" r="780" fill="url(#poolA)"/><circle cx="${bx}" cy="${by}" r="840" fill="url(#poolB)"/>
    ${tint > 0 ? `<rect width="${W}" height="${H}" fill="url(#redwash)" opacity="${tint}"/>` : ""}
    ${DOTS.map((d) => `<circle cx="${(d.x + 9 * Math.sin(t * d.s + d.r)).toFixed(1)}" cy="${(((d.y - t * 26 * d.s) % H) + H) % H}" r="${d.r}" fill="url(#bok)" opacity="${d.o}"/>`).join("")}`;
}

function productBox(cx, cy, s, warm) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})">
    <ellipse cx="0" cy="250" rx="230" ry="38" fill="url(#shadow)"/>
    <rect x="-170" y="-210" width="340" height="420" rx="34" fill="${warm ? "url(#boxWarm)" : "#B9A58A"}"/>
    <rect x="-170" y="-210" width="340" height="120" rx="34" fill="${warm ? "#7A3E10" : "#9C8A72"}"/><rect x="-170" y="-130" width="340" height="40" fill="${warm ? "#7A3E10" : "#9C8A72"}"/>
    <text y="-130" text-anchor="middle" font-family="${FONT}" font-size="54" fill="#fff" letter-spacing="4">RAGI</text>
    <text y="-98" text-anchor="middle" font-family="${SANS}" font-size="22" font-weight="700" fill="#FFE9C7">COOKIES · 200 g</text>
    ${[[-70, 10], [60, -10], [-10, 100], [90, 110]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="52" fill="${warm ? "#6B3A12" : "#8C7A63"}"/><circle cx="${x - 12}" cy="${y - 12}" r="9" fill="#000" opacity=".22"/><circle cx="${x + 14}" cy="${y + 8}" r="6" fill="#000" opacity=".18"/>`).join("")}
    <rect x="-170" y="-210" width="340" height="420" rx="34" fill="url(#glass)"/></g>`;
}

// the example listing; st = { title, typed (0-1), caret, imgs, aplus (0-1), warm }
function listing(st) {
  const sx = 40, w = 440;
  let s = `<rect width="520" height="1040" rx="58" fill="#F4F6FA"/><rect width="520" height="118" fill="#E9EDF4"/>
    <rect x="${sx}" y="56" width="${w}" height="40" rx="20" fill="#fff" stroke="#D5DBE6"/><text x="${sx + 24}" y="83" font-family="${SANS}" font-size="18" fill="#8A94A6">ragi cookies healthy</text>
    <rect x="${sx}" y="136" width="${w}" height="300" rx="22" fill="${st.warm ? "url(#prodA)" : "#DDE2EA"}"/>
    ${productBox(260, 286, 0.48, st.warm)}
    <g transform="translate(${260 - (st.imgs - 1) * 13} 458)">${Array.from({ length: st.imgs }, (_, i) => `<circle cx="${i * 26}" r="7" fill="${i === 0 ? "#1E2A3D" : "#B5BDCB"}"/>`).join("")}</g>`;
  const full = st.title.join("\n"), n = Math.round(full.length * st.typed);
  const shown = full.slice(0, n).split("\n");
  let y = 506;
  shown.forEach((ln, i) => { s += `<text x="${sx}" y="${y + i * 34}" font-family="${SANS}" font-size="27" font-weight="700" fill="#1E2A3D">${esc(ln)}</text>`; });
  if (st.caret) s += `<rect x="${sx + shown[shown.length - 1].length * 13.6 + 4}" y="${y + (shown.length - 1) * 34 - 24}" width="3" height="30" fill="#2F6BFF"/>`;
  y += Math.max(1, st.title.length) * 34 + 14;
  s += `<text x="${sx}" y="${y}" font-family="${SANS}" font-size="22" fill="#E5A50A">★★★★☆</text><text x="${sx + 118}" y="${y}" font-family="${SANS}" font-size="20" fill="#5B6679">3.9 (128 ratings)</text>`;
  y += 50; s += `<text x="${sx}" y="${y}" font-family="${FONT}" font-size="40" fill="#1E2A3D">₹249</text>`;
  y += 32;
  const ah = 150 * st.aplus;
  s += `<rect x="${sx}" y="${y}" width="${w}" height="150" rx="18" fill="#E3E7EE"/><text x="260" y="${y + 84}" text-anchor="middle" font-family="${SANS}" font-size="20" fill="#9AA3B2">No product description</text>`;
  if (ah > 1) s += `<clipPath id="ap"><rect x="${sx}" y="${y}" width="${w}" height="${ah}" rx="18"/></clipPath><g clip-path="url(#ap)"><rect x="${sx}" y="${y}" width="${w}" height="150" rx="18" fill="url(#aplus)"/>
      <text x="${sx + 26}" y="${y + 56}" font-family="${FONT}" font-size="26" fill="#fff">From the brand</text>
      <text x="${sx + 26}" y="${y + 94}" font-family="${SANS}" font-size="20" fill="#FFE9C7">Stone-ground ragi · Jaggery · No maida</text>
      <text x="${sx + 26}" y="${y + 124}" font-family="${SANS}" font-size="18" fill="#FFE9C7">Comparison chart · Brand story</text></g>`;
  s += `<rect x="${sx}" y="940" width="${w}" height="62" rx="31" fill="#F7C948"/><text x="260" y="980" text-anchor="middle" font-family="${FONT}" font-size="24" fill="#1E2A3D">Add to cart</text>`;
  return s;
}

function phone(st, sweepX) {
  return `<ellipse cx="30" cy="640" rx="380" ry="60" fill="url(#shadow)"/>
    <rect x="-290" y="-580" width="580" height="1160" rx="86" fill="#0A0F18"/><rect x="-284" y="-574" width="568" height="1148" rx="80" fill="url(#rim)"/>
    <rect x="-276" y="-566" width="552" height="1132" rx="74" fill="#05080D"/>
    <g transform="translate(-260 -520)"><clipPath id="scr"><rect width="520" height="1040" rx="58"/></clipPath><g clip-path="url(#scr)">${listing(st)}
      ${sweepX != null ? `<rect x="${sweepX}" y="-300" width="170" height="1700" fill="url(#sweep)" transform="rotate(18 260 520)"/>` : ""}
      <rect width="520" height="1040" fill="url(#glass)"/></g></g>
    <rect x="-62" y="-552" width="124" height="34" rx="17" fill="#05080D"/>`;
}

function sticker(x, y, text, k, fill = GOLD, ink = INK) {
  const w = text.length * 26 + 70;
  return `<g transform="translate(${x} ${y}) rotate(-4) scale(${back(k)})" opacity="${clamp(k * 3)}"><rect x="${-w / 2 + 8}" y="-38" width="${w}" height="80" rx="40" fill="#000" opacity=".35"/>
    <rect x="${-w / 2}" y="-46" width="${w}" height="80" rx="40" fill="${fill}"/><text y="10" text-anchor="middle" font-family="${FONT}" font-size="40" fill="${ink}" letter-spacing="2">${text}</text></g>`;
}

function ring(cx, cy, v, k) {
  const C = 2 * Math.PI * 92, col = v < 60 ? RED : v < 75 ? GOLD : GREEN;
  return `<g transform="translate(${cx} ${cy}) scale(${back(k)})" opacity="${clamp(k * 3)}"><circle r="122" fill="${INK}" opacity=".94"/><circle r="92" fill="none" stroke="#1D2D47" stroke-width="18"/>
    <circle r="92" fill="none" stroke="${col}" stroke-width="18" stroke-linecap="round" stroke-dasharray="${(C * v / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90)"/>
    <text y="22" text-anchor="middle" font-family="${FONT}" font-size="68" fill="#fff">${v}</text><text y="162" text-anchor="middle" font-family="${SANS}" font-size="24" font-weight="800" fill="${GOLD2}">LISTING SCORE</text></g>`;
}

function captions(t, beats) {
  for (const b of beats) for (const g of b.groups) {
    const gs = g[0].s, ge = Math.max(g[g.length - 1].e, gs + 0.35);
    const next = b.groups[b.groups.indexOf(g) + 1];
    const end = next ? next[0].s : Math.min(b.end + 0.15, ge + 0.5);
    if (t < gs || t >= end) continue;
    const k = out(seg(t, gs, gs + 0.12));
    const parts = g.map((wd) => {
      const on = t >= wd.s && t < wd.e + 0.05, hot = /^[A-Z0-9+]{2,}[.:?!,]?$/.test(wd.w) || /^\d/.test(wd.w);
      return `<tspan fill="${on || hot ? "url(#goldText)" : "#FFFFFF"}">${esc(wd.w)}</tspan>`;
    }).join(" ");
    const size = g.map((x) => x.w).join(" ").length > 12 ? 92 : 108, y = 1530;
    return `<g transform="translate(540 ${y}) scale(${0.86 + 0.14 * back(seg(t, gs, gs + 0.18))}) translate(-540 ${-y})" opacity="${k}">
      <text x="540" y="${y + 8}" text-anchor="middle" font-family="${FONT}" font-size="${size}" fill="#000" opacity=".55" stroke="#000" stroke-width="22" stroke-linejoin="round">${esc(g.map((x) => x.w).join(" "))}</text>
      <text x="540" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${size}" letter-spacing="-1">${parts}</text></g>`;
  }
  return "";
}

const BEFORE = ["Ragi Cookies"], AFTER = ["Ragi Cookies 200 g, Millet", "Biscuits, No Maida, High", "Fibre Snack, Pack of 2"];

function frame(t, B, total) {
  const at = (i) => B[i].start;
  // punch-in on each beat start, settles fast; tiny shake on "Your listing is."
  const punch = B.reduce((a, b) => a + 0.07 * Math.exp(-Math.pow((t - b.start) / 0.09, 2) * 0.5) * (t >= b.start ? 1 : 0), 0);
  const shake = t > at(1) && t < at(1) + 0.4 ? 10 * Math.sin(t * 90) * (1 - seg(t, at(1), at(1) + 0.4)) : 0;
  const tint = t > at(1) && t < at(2) ? 0.5 * (1 - seg(t, at(1) + 0.3, at(2))) : 0;
  let scene = "";

  // beat 0: the product on its own, lit like a hero shot
  const p0 = 1 - seg(t, at(1) - 0.1, at(1) + 0.15);
  if (p0 > 0) scene += `<g opacity="${p0}"><circle cx="540" cy="760" r="520" fill="url(#spot)"/>${productBox(540, 800 + 30 * (1 - out(seg(t, 0, 0.6))), 1.25 * (0.9 + 0.1 * out(seg(t, 0, 0.6))), true)}
    ${sticker(540, 300, HOOK_STICKER, seg(t, 0.25, 0.6))}</g>`;

  // beats 1-5: the phone
  if (t >= at(1) - 0.05 && t < at(6) + 0.3) {
    const inK = back(seg(t, at(1), at(1) + 0.45)), exitK = inout(seg(t, at(6) - 0.05, at(6) + 0.3));
    const st = { title: BEFORE, typed: 1, caret: false, imgs: 4, aplus: 0, warm: false };
    // fix 1: title retypes
    if (t >= at(2)) { const k = seg(t, at(2) + 0.5, B[2].end - 0.2); st.title = k <= 0 ? BEFORE : AFTER; st.typed = k <= 0 ? 1 - seg(t, at(2) + 0.15, at(2) + 0.5) : k; st.caret = t < B[2].end && Math.floor(t * 4) % 2 === 0; if (k <= 0 && st.typed < 1) st.title = BEFORE; }
    // fix 2: image slots fill one by one, hero gets warm
    if (t >= at(3)) { st.imgs = 4 + Math.min(3, Math.floor(seg(t, at(3) + 0.4, B[3].end - 0.3) * 4)); st.warm = t > at(3) + 0.4; }
    // fix 3: A+ unfolds
    if (t >= at(4)) st.aplus = out(seg(t, at(4) + 0.5, at(4) + 1.2));
    // camera: zoom to the part being fixed
    let zoom = 1, fy = 0;
    if (t >= at(2) && t < at(5)) {
      const target = t < at(3) ? [1.45, -40] : t < at(4) ? [1.3, 250] : [1.35, -260];
      const k = inout(seg(t, t < at(3) ? at(2) : t < at(4) ? at(3) : at(4), (t < at(3) ? at(2) : t < at(4) ? at(3) : at(4)) + 0.45));
      const prev = t < at(3) ? [1, 0] : t < at(4) ? [1.45, -40] : [1.3, 250];
      zoom = lerp(prev[0], target[0], k); fy = lerp(prev[1], target[1], k);
    } else if (t >= at(5)) { const k = inout(seg(t, at(5), at(5) + 0.45)); zoom = lerp(1.35, 0.92, k); fy = lerp(-260, 0, k); }
    const sc = lerp(0.6, 0.98, inK) * zoom, cy = lerp(1500, 900, inK) + fy * zoom - 700 * exitK;
    const sweep = t >= at(5) ? -600 + 1800 * inout(seg(t, at(5) + 0.1, at(5) + 0.9)) : null;
    scene += `<g opacity="${1 - exitK}" transform="translate(540 ${cy}) rotate(${lerp(-10, -2, inK) + 2 * seg(t, at(5), at(5) + 0.5)}) scale(${sc})">${phone(st, sweep)}</g>`;
    // stickers per fix + result ring
    if (t >= at(1) && t < at(2)) scene += sticker(540, 260, "BEFORE", seg(t, at(1) + 0.1, at(1) + 0.4), RED, "#fff");
    [[2, "FIX 1 · TITLE"], [3, "FIX 2 · IMAGES"], [4, "FIX 3 · A+"]].forEach(([i, s]) => { if (t >= at(i) && t < at(i + 1)) scene += sticker(540, 190, s, seg(t, at(i) + 0.05, at(i) + 0.35)); });
    if (t >= at(5) && t < at(6)) {
      scene += sticker(540, 230, "AFTER", seg(t, at(5) + 0.05, at(5) + 0.35), GREEN);
      scene += ring(860, 1150, Math.round(lerp(41, 86, inout(seg(t, at(5) + 0.3, at(5) + 1.3)))), seg(t, at(5) + 0.2, at(5) + 0.5));
      scene += `<text x="200" y="1180" text-anchor="middle" font-family="${SANS}" font-size="24" font-weight="700" fill="#AFC0DA" opacity="${seg(t, at(5) + 0.4, at(5) + 0.7)}">Example listing</text>`;
    }
  }

  // beat 6: call to action
  if (t >= at(6)) {
    const k = seg(t, at(6), at(6) + 0.4);
    scene += `<g opacity="${k}"><g transform="translate(540 520) scale(${back(k)})">${studio.logoBadge(0, 0, 120, T)}</g>
      <g transform="translate(540 900) scale(${back(seg(t, at(6) + 0.2, at(6) + 0.6))})">
        <rect x="-430" y="-150" width="860" height="300" rx="44" fill="url(#goldGrad)"/>
        <text y="-62" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="800" fill="${INK}" letter-spacing="4">FREE · 2 MINUTES</text>
        <text y="28" text-anchor="middle" font-family="${FONT}" font-size="84" fill="${INK}">Comment “AUDIT”</text>
        <text y="92" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" fill="${INK}">martidigitalmedia.com/audit</text></g>
      <text x="540" y="1160" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" fill="#C9D4E6" opacity="${seg(t, at(6) + 0.6, at(6) + 1)}">Amazon · Flipkart · Blinkit · Zepto · Instamart</text></g>`;
  }

  const flash = Math.max(0, 1 - Math.abs(t - at(5) - 0.5) / 0.25) * 0.35;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${studio.defs(T)}<defs>
    <linearGradient id="base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NAVY2}"/><stop offset="1" stop-color="${NAVY}"/></linearGradient>
    <radialGradient id="poolA"><stop offset="0" stop-color="#2F6BFF" stop-opacity=".38"/><stop offset="1" stop-color="#2F6BFF" stop-opacity="0"/></radialGradient>
    <radialGradient id="poolB"><stop offset="0" stop-color="${GOLD}" stop-opacity=".22"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient>
    <radialGradient id="redwash" cx=".5" cy=".5" r=".75"><stop offset=".4" stop-color="${RED}" stop-opacity="0"/><stop offset="1" stop-color="${RED}" stop-opacity=".55"/></radialGradient>
    <radialGradient id="spot"><stop offset="0" stop-color="${GOLD2}" stop-opacity=".30"/><stop offset="1" stop-color="${GOLD2}" stop-opacity="0"/></radialGradient>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NAVY}" stop-opacity="0"/><stop offset=".35" stop-color="${NAVY}" stop-opacity=".85"/><stop offset="1" stop-color="${NAVY}" stop-opacity=".95"/></linearGradient>
    <radialGradient id="bok"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="shadow"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B6B85"/><stop offset=".5" stop-color="#1A2233"/><stop offset="1" stop-color="#7C8AA3"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#FFF6DD" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD2}"/><stop offset="1" stop-color="${GOLD}"/></linearGradient>
    <linearGradient id="goldText" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${GOLD2}"/><stop offset="1" stop-color="${GOLD}"/></linearGradient>
    <linearGradient id="prodA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF4E2"/><stop offset="1" stop-color="#F3D9B1"/></linearGradient>
    <linearGradient id="boxWarm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D99040"/><stop offset="1" stop-color="#B8701F"/></linearGradient>
    <linearGradient id="aplus" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7A3E10"/><stop offset="1" stop-color="#C9822F"/></linearGradient>
  </defs>${background(t, tint)}
  <g transform="translate(${540 + shake} ${H / 2}) scale(${1 + punch + 0.03 * t / total}) translate(-540 ${-H / 2})">${scene}</g>
  <rect y="1240" width="${W}" height="680" fill="url(#scrim)"/>
  ${captions(t, B)}
  <rect x="90" y="110" width="900" height="10" rx="5" fill="#fff" opacity=".15"/><rect x="90" y="110" width="${900 * Math.min(1, t / total)}" height="10" rx="5" fill="url(#goldGrad)"/>
  <text x="540" y="1840" text-anchor="middle" font-family="${SANS}" font-size="26" font-weight="800" fill="#fff" opacity=".6">@marti_digitalmedia</text>
  ${flash > 0 ? `<rect width="${W}" height="${H}" fill="#FFF6DD" opacity="${flash}"/>` : ""}</svg>`;
}

function mixAudio(dir, B, total, outFile) {
  const music = path.join(dir, "music.m4a");
  studio.beatTrack(music, total, B.map((b) => b.start).slice(1));
  if (process.argv.includes("--no-voice")) { fs.copyFileSync(music, outFile); return; }
  const args = ["-y", "-loglevel", "error"];
  B.forEach((b, i) => args.push("-i", path.join(dir, `line-${i}.wav`)));
  args.push("-i", music);
  const vs = B.map((b, i) => `[${i}]aresample=48000,adelay=${Math.round(b.start * 1000)}|${Math.round(b.start * 1000)}[v${i}]`).join(";");
  const filter = `${vs};${B.map((_, i) => `[v${i}]`).join("")}amix=inputs=${B.length}:normalize=0,volume=1.6,asplit=2[voice][vkey];` +
    `[${B.length}]volume=0.22[m];[m][vkey]sidechaincompress=threshold=0.04:ratio=8:attack=20:release=300[duck];` +
    `[duck][voice]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,apad,atrim=0:${total.toFixed(2)}[a]`;
  execFileSync("ffmpeg", [...args, "-filter_complex", filter, "-map", "[a]", "-ac", "2", "-c:a", "aac", "-b:a", "192k", outFile]);
}

(async () => {
  const pos = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const file = path.resolve(pos[0] || path.join(__dirname, "..", "samples", "cinematic", "listing-fixes-v2.mp4"));
  const voice = pos[1] || "am_michael";
  const dir = path.join(require("node:os").tmpdir(), "marti-reel2-" + path.basename(file, ".mp4"));
  fs.mkdirSync(dir, { recursive: true });
  const B = timeline(makeVoice(dir, voice));
  const total = B[B.length - 1].end + 1.6;
  const audio = path.join(dir, "mix.m4a");
  mixAudio(dir, B, total, audio);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-i", audio,
    "-vf", "noise=alls=4:allf=t,vignette=PI/5", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "7M", "-bufsize", "14M",
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-c:a", "copy", "-shortest", "-movflags", "+faststart", file], { stdio: ["pipe", "inherit", "inherit"] });
  const n = Math.round(total * FPS);
  for (let f = 0; f < n; f++) {
    const buf = await sharp(Buffer.from(frame(f / FPS, B, total))).raw().toBuffer();
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r, j) => ff.on("close", (c) => (c === 0 ? r() : j(new Error("ffmpeg " + c)))));
  console.log(`reel v2: ${file} ${total.toFixed(1)} s, ${n} frames, voice ${voice}`);
  console.log(JSON.stringify(B.map((b) => [b.start.toFixed(2), b.end.toFixed(2)])));
})().catch((e) => { console.error(e); process.exit(1); });
