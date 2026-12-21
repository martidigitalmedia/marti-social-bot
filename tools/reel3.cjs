// Reel v3: a scene kit. A script JSON lists scenes (hook, item, myth, fact, flow, split, cta); each has one
// spoken line (free, offline Kokoro voice). The look is "kinetic editorial": huge type that slams in word by
// word as it is spoken, highlighter swipes on key words, hand-drawn annotations, whip wipes between scenes,
// and designed sound effects. Two themes (paper, night), so reels in a row don't look alike.
// The hook text is on screen from frame 1. Free, no tokens, no stock.
// Usage: node tools/reel3.cjs script.json out.mp4 [voice] [--no-voice]
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn, execFileSync } = require("node:child_process");
const sharp = require("sharp");
const studio = require("./studio.cjs");

const W = 1080, H = 1920, FPS = 30, GAP = 0.2;
const BLACK = "Segoe UI Black, Segoe UI, Arial", SANS = "Segoe UI, Arial, sans-serif", SERIF = "Georgia, serif", HAND = "Segoe Print, Segoe UI, cursive";
const THEMES = {
  paper: { bg: "#F4EFE6", bg2: "#EAE1D0", ink: "#15110D", sub: "#6B6152", grid: "#15110D", gridO: 0.055, mark: "#FFD84D", markInk: "#15110D",
           accent: "#FF5A1F", card: "#FFFFFF", cardLine: "#E3D9C6", soft: "#F1ECE3", good: "#0F9D58", bad: "#E5383B", blob: "#FFB36B", wipe: "#15110D" },
  night: { bg: "#090D17", bg2: "#0F1830", ink: "#F6F2EA", sub: "#9AA6BC", grid: "#FFFFFF", gridO: 0.04, mark: "#F2B544", markInk: "#090D17",
           accent: "#F2B544", card: "#131C30", cardLine: "#26324B", soft: "#1A2540", good: "#3EE29B", bad: "#FF5A5F", blob: "#2F6BFF", wipe: "#F2B544" },
};
const BRAND = studio.THEMES.gold;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const out = (x) => 1 - Math.pow(1 - clamp(x), 4);
const inout = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const back = (x) => { x = clamp(x); const c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, k) => a + (b - a) * k;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Segoe UI Black widths, measured once by tools/measure-font.cjs, so words sit exactly where they would in a sentence
const FW = JSON.parse(fs.readFileSync(path.join(__dirname, "font-widths.json"), "utf8"));
const tw = (s, size, ls = 0) => [...s].reduce((a, c) => a + (FW[c] ?? 0.62) * size + ls, 0);
const LS = -2;
const isMark = (w, marks) => /^[A-Z0-9₹+]{2,}[.:?!,]?$/.test(w) || marks.includes(w.replace(/[^\w₹+]/g, ""));

// ------------------------------------------------------------ script, voice, timing
const pos = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const S = JSON.parse(fs.readFileSync(pos[0], "utf8"));
const C = THEMES[S.theme] || THEMES.paper;
const KINDS = ["hook", "item", "myth", "fact", "flow", "split", "cta"];
if (!Array.isArray(S.scenes) || S.scenes.length < 3 || S.scenes.some((s) => !KINDS.includes(s.type) || !s.say)) throw new Error("each scene needs a known type and a say line");

function makeVoice(dir, voice) {
  if (process.argv.includes("--no-voice")) return S.scenes.map((s) => +(0.35 + s.say.split(/\s+/).length / 2.7).toFixed(2));
  const lines = path.join(dir, "lines.json");
  fs.writeFileSync(lines, JSON.stringify(S.scenes.map((s) => s.say)));
  const r = execFileSync("python", [path.join(__dirname, "voice.py"), lines, dir, voice], { encoding: "utf8" });
  return JSON.parse(r.trim().split("\n").pop()).durations;
}

function timeline(durs) {
  let t = 0.05;
  return S.scenes.map((s, i) => {
    const show = s.show || s.say;
    const b = { ...s, show, i, start: t, dur: durs[i], end: t + durs[i], marks: s.mark || [] };
    t = b.end + GAP + (s.type === "hook" ? 0.15 : 0);
    const words = show.split(/\s+/), weight = words.map((w) => w.replace(/[^\w+₹]/g, "").length + 2);
    const sum = weight.reduce((a, c) => a + c, 0), speak = b.dur - 0.1;
    let acc = 0;
    b.words = words.map((w, k) => { const ws = b.start + 0.05 + speak * (acc / sum); acc += weight[k]; return { w, s: ws, e: b.start + 0.05 + speak * (acc / sum) }; });
    b.groups = []; let g = [];
    for (const wd of b.words) {
      const len = g.map((x) => x.w).join(" ").length + wd.w.length;
      if (g.length && (g.length >= 4 || len > 22)) { b.groups.push(g); g = []; }
      g.push(wd);
      if (/[.:?!,]$/.test(wd.w)) { b.groups.push(g); g = []; }
    }
    if (g.length) b.groups.push(g);
    return b;
  });
}

// ------------------------------------------------------------ type
function wrap(words, maxW, size) {
  const lines = [[]]; let x = 0;
  for (const wd of words) {
    const w = tw(wd.w, size, LS), sp = tw(" ", size, LS);
    if (lines[lines.length - 1].length && x + sp + w > maxW) { lines.push([]); x = 0; }
    const L = lines[lines.length - 1];
    L.push({ ...wd, x: L.length ? x + sp : 0, width: w });
    x = L.length > 1 ? x + sp + w : w;
  }
  return lines;
}

function fit(words, maxW, maxLines, sizes) {
  for (const size of sizes) { const lines = wrap(words, maxW, size); if (lines.length <= maxLines) return { size, lines }; }
  const size = sizes[sizes.length - 1];
  return { size, lines: wrap(words, maxW, size) };
}

// words slam in as they are spoken; marked words get a highlighter swipe. lead: how early a word may show.
function kinetic(t, words, marks, cx, top, maxW, sizes, maxLines, lead = 0.12, color = C.ink, all = false) {
  const { size, lines } = fit(words, maxW, maxLines, sizes), lh = size * 1.04;
  let s = "";
  lines.forEach((L, li) => {
    const lw = L.length ? L[L.length - 1].x + L[L.length - 1].width : 0, x0 = cx - lw / 2, y = top + size * 0.85 + li * lh;
    for (const wd of L) {
      const k = all ? 1 : seg(t, wd.s - lead, wd.s - lead + 0.16);
      if (k <= 0) continue;
      const bump = all ? 0.1 * Math.exp(-Math.pow((t - wd.s) / 0.08, 2)) : 0;
      const mx = x0 + wd.x + wd.width / 2, my = y - size * 0.32, sc = lerp(1.45, 1, out(k)) + bump, m = isMark(wd.w, marks);
      let mk = 0;
      if (m) {
        mk = all ? out(seg(t, wd.s - 0.05, wd.s + 0.25)) : out(seg(t, wd.s, wd.s + 0.28));
        s += `<rect x="${x0 + wd.x - 12}" y="${y - size * 0.8}" width="${(wd.width + 24) * mk}" height="${size * 0.96}" rx="10" fill="${C.mark}" transform="rotate(-1.5 ${mx} ${my})"/>`;
      }
      s += `<text x="${mx}" y="${y}" text-anchor="middle" font-family="${BLACK}" font-size="${size}" letter-spacing="${LS}" fill="${m && mk > 0.4 ? C.markInk : color}"
        opacity="${clamp(k * 2.5)}" transform="translate(${mx} ${my}) scale(${sc}) translate(${-mx} ${-my})">${esc(wd.w)}</text>`;
    }
  });
  return { svg: s, height: lines.length * lh };
}

function caption(t, b) {  // karaoke line under illustrated scenes
  for (let gi = 0; gi < b.groups.length; gi++) {
    const g = b.groups[gi], gs = g[0].s, next = b.groups[gi + 1];
    const end = next ? next[0].s : Math.min(b.end + 0.25, g[g.length - 1].e + 0.6);
    if (t < gs - 0.05 || t >= end) continue;
    const size = 66, words = g.map((x) => x.w), full = words.join(" ");
    let x = 540 - (tw(full, size) + 10 * (g.length - 1)) / 2, s = "";
    const k = out(seg(t, gs - 0.05, gs + 0.1));
    for (const wd of g) {
      const w = tw(wd.w, size), on = t >= wd.s && t < wd.e + 0.05;
      if (on) s += `<rect x="${x - 10}" y="${1508}" width="${w + 20}" height="${size * 0.95}" rx="12" fill="${C.mark}"/>`;
      s += `<text x="${x + w / 2}" y="1568" text-anchor="middle" font-family="${BLACK}" font-size="${size}" fill="${on ? C.markInk : C.ink}">${esc(wd.w)}</text>`;
      x += w + tw(" ", size) + 10;
    }
    return `<g opacity="${k}" transform="translate(0 ${12 * (1 - k)})">${s}</g>`;
  }
  return "";
}

// ------------------------------------------------------------ props
function productBox(cx, cy, s, warm) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})">
    <rect x="-170" y="-210" width="340" height="420" rx="34" fill="${warm ? "url(#boxWarm)" : "#B9A58A"}"/>
    <rect x="-170" y="-210" width="340" height="120" rx="34" fill="${warm ? "#7A3E10" : "#9C8A72"}"/><rect x="-170" y="-130" width="340" height="40" fill="${warm ? "#7A3E10" : "#9C8A72"}"/>
    <text y="-130" text-anchor="middle" font-family="${BLACK}" font-size="54" fill="#fff" letter-spacing="4">RAGI</text>
    <text y="-98" text-anchor="middle" font-family="${SANS}" font-size="22" font-weight="700" fill="#FFE9C7">COOKIES · 200 g</text>
    ${[[-70, 10], [60, -10], [-10, 100], [90, 110]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="52" fill="${warm ? "#6B3A12" : "#8C7A63"}"/><circle cx="${x - 12}" cy="${y - 12}" r="9" fill="#000" opacity=".22"/>`).join("")}
    <rect x="-170" y="-210" width="340" height="420" rx="34" fill="url(#glass)"/></g>`;
}

const card = (x, y, w, h, extra = "") => `<rect x="${x + 10}" y="${y + 18}" width="${w}" height="${h}" rx="36" fill="#000" opacity=".12"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="36" fill="${C.card}" stroke="${C.cardLine}" stroke-width="3" ${extra}/>`;
const bar = (x, y, w, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="18" rx="9" fill="${C.sub}" opacity="${0.25 * o}"/>`;
const stars = (x, y, n = 4) => `<text x="${x}" y="${y}" font-family="${SANS}" font-size="28" fill="#E5A50A">${"★".repeat(n)}${"☆".repeat(5 - n)}</text>`;
const note = (x, y, text, k, rot = -4, col = C.accent, size = 46) =>
  `<g opacity="${clamp(k * 2)}" transform="translate(${x} ${y}) rotate(${rot}) scale(${lerp(0.8, 1, out(k))})"><text text-anchor="middle" font-family="${HAND}" font-size="${size}" font-weight="700" fill="${col}">${esc(text)}</text></g>`;
function circleDraw(cx, cy, rx, ry, k, col = C.bad) {  // a hand-drawn ring that draws itself
  const L = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2) * 1.08;
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" transform="rotate(-6 ${cx} ${cy})"
    stroke-dasharray="${(L * clamp(k)).toFixed(1)} ${L.toFixed(1)}" opacity="${k > 0 ? 1 : 0}"/>`;
}
function stamp(x, y, text, k, col, rot = -8) {
  if (k <= 0) return "";
  const w = tw(text, 64) + 80, sc = lerp(2.2, 1, out(k));
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${sc})" opacity="${clamp(k * 3)}"><rect x="${-w / 2}" y="-58" width="${w}" height="104" rx="14" fill="none" stroke="${col}" stroke-width="9"/>
    <text y="20" text-anchor="middle" font-family="${BLACK}" font-size="64" fill="${col}" letter-spacing="3">${esc(text)}</text></g>`;
}
function sticker(x, y, text, k, fill = C.accent, ink = "#fff") {
  const w = tw(text, 36) + 70;
  return `<g transform="translate(${x} ${y}) rotate(-3) scale(${back(k)})" opacity="${clamp(k * 3)}"><rect x="${-w / 2 + 6}" y="-36" width="${w}" height="74" rx="37" fill="#000" opacity=".18"/>
    <rect x="${-w / 2}" y="-42" width="${w}" height="74" rx="37" fill="${fill}"/><text y="8" text-anchor="middle" font-family="${BLACK}" font-size="36" fill="${ink}" letter-spacing="2">${esc(text)}</text></g>`;
}

// the example listing as a card; st = { detailed, photos }
function listingCard(x, y, st) {
  const w = 820;
  let s = card(x, y, w, 560);
  s += `<rect x="${x + 40}" y="${y + 40}" width="300" height="300" rx="24" fill="${st.detailed ? "url(#prodA)" : C.soft}"/>${productBox(x + 190, y + 190, 0.5, st.detailed)}`;
  const title = st.detailed ? ["Ragi Cookies 200 g,", "Millet Biscuits,", "No Maida, Pack of 2"] : ["Ragi Cookies"];
  title.forEach((ln, i) => { s += `<text x="${x + 380}" y="${y + 90 + i * 46}" font-family="${BLACK}" font-size="38" fill="${C.ink}">${esc(ln)}</text>`; });
  const ty = y + 90 + title.length * 46;
  s += stars(x + 380, ty + 4, 4) + `<text x="${x + 540}" y="${ty + 2}" font-family="${SANS}" font-size="24" fill="${C.sub}">3.9 (128)</text>`;
  s += `<text x="${x + 380}" y="${ty + 70}" font-family="${BLACK}" font-size="52" fill="${C.ink}">₹249</text>`;
  for (let i = 0; i < 6; i++) {
    const fx = x + 40 + i * 128, filled = i < st.photos;
    s += filled ? `<rect x="${fx}" y="${y + 380}" width="108" height="108" rx="16" fill="${st.detailed ? "url(#prodA)" : C.soft}"/>${productBox(fx + 54, y + 434, 0.16, st.detailed)}`
                : `<rect x="${fx}" y="${y + 380}" width="108" height="108" rx="16" fill="none" stroke="${C.sub}" stroke-opacity=".45" stroke-width="3" stroke-dasharray="10 9"/>`;
  }
  return s;
}

// ------------------------------------------------------------ scenes (each draws itself for its own time window)
const SCENES = {
  hook(t, b) {
    const top = 560, r = kinetic(t, b.words, b.marks, 540, top, 920, [190, 170, 150, 134, 120], 4, 0.25, C.ink, true);
    return (b.sticker ? sticker(540, 380, b.sticker, seg(t, 0, 0.3) || 1) : "") + r.svg;
  },
  item(t, b) {
    const k = seg(t, b.start - 0.1, b.start + 0.35);
    let s = `<text x="540" y="360" text-anchor="middle" font-family="${SERIF}" font-style="italic" font-weight="700" font-size="230" fill="none" stroke="${C.accent}" stroke-width="5"
      opacity="${clamp(k * 2)}" transform="translate(0 ${40 * (1 - out(k))})">${String(b.n).padStart(2, "0")}</text>`;
    const hw = (b.headline || "").split(/\s+/).map((w, i) => ({ w, s: b.start + 0.05 + i * 0.07 }));
    s += kinetic(t, hw, b.marks, 540, 380, 940, [88, 78, 68], 2, 0.1).svg;
    return s + VIS[b.visual || "title"](t, b, 600);
  },
  myth(t, b) { return claim(t, b, "MYTH", C.bad, true); },
  fact(t, b) { return claim(t, b, "FACT", C.good, false); },
  flow(t, b) {
    const k = seg(t, b.start - 0.1, b.start + 0.4), nodes = [["Ad click", 470], ["Your listing", 830], ["Order", 1190]];
    let s = "", dots = "";
    nodes.forEach(([label, y], i) => {
      const nk = out(seg(t, b.start + i * 0.25, b.start + i * 0.25 + 0.35));
      const hot = i === 1;
      s += `<g opacity="${nk}" transform="translate(540 ${y}) scale(${lerp(0.7, 1, back(nk))})"><rect x="-300" y="-80" width="600" height="160" rx="80" fill="${hot ? C.mark : C.card}" stroke="${C.cardLine}" stroke-width="3"/>
        <text y="22" text-anchor="middle" font-family="${BLACK}" font-size="62" fill="${hot ? C.markInk : C.ink}">${label}</text></g>`;
      if (i < 2) s += `<path d="M540 ${y + 90} L540 ${y + 270}" stroke="${C.sub}" stroke-opacity=".5" stroke-width="6" stroke-dasharray="4 14" stroke-linecap="round" opacity="${nk}"/>`;
    });
    // shoppers flow down; most leak out at the listing
    for (let i = 0; i < 26; i++) {
      const t0 = b.start + 0.6 + i * 0.16, p = (t - t0) / 1.6;
      if (p < 0 || p > 1.4) continue;
      const leak = i % 5 !== 0;
      let x = 540 + ((i * 37) % 60) - 30, y;
      if (p < 0.5) y = lerp(560, 830, p / 0.5);
      else if (leak) { const q = (p - 0.5) / 0.9; x += (i % 2 ? 1 : -1) * 420 * q; y = 830 + 520 * q * q; }
      else y = lerp(830, 1100, (p - 0.5) / 0.5);
      if (!leak && p > 1) continue;
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="${leak && p > 0.5 ? C.bad : C.accent}" opacity="${leak && p > 0.5 ? clamp(1.4 - p) : 1}"/>`;
    }
    s = dots + s;
    s += note(860, 1010, "leaks here", seg(t, b.start + 1.2, b.start + 1.5), 6, C.bad);
    return `<g opacity="${clamp(k * 2)}">${s}</g>`;
  },
  split(t, b) {
    const k = out(seg(t, b.start - 0.1, b.start + 0.35)), wipe = inout(seg(t, b.start + 0.5, b.start + 1.6)), x = 130, y = 640;
    const edge = lerp(x - 20, x + 840, wipe);
    let s = `<g opacity="${k}" transform="translate(0 ${60 * (1 - k)})">
      <clipPath id="beforeClip"><rect x="${edge}" y="0" width="${W}" height="${H}"/></clipPath><clipPath id="afterClip"><rect x="0" y="0" width="${edge}" height="${H}"/></clipPath>
      <g clip-path="url(#beforeClip)">${listingCard(x, y, { detailed: false, photos: 1 })}</g>
      <g clip-path="url(#afterClip)">${listingCard(x, y, { detailed: true, photos: 6 })}</g>
      ${wipe > 0 && wipe < 1 ? `<rect x="${edge - 4}" y="${y - 40}" width="8" height="640" rx="4" fill="${C.accent}"/><circle cx="${edge}" cy="${y + 280}" r="34" fill="${C.accent}"/><text x="${edge}" y="${y + 292}" text-anchor="middle" font-family="${BLACK}" font-size="30" fill="#fff">‹›</text>` : ""}
      ${sticker(310, 520, "BEFORE", 1 - wipe > 0.5 ? 1 : 0.0001, C.bad)}${sticker(770, 520, "AFTER", seg(t, b.start + 1.2, b.start + 1.5), C.good)}
      <text x="540" y="1270" text-anchor="middle" font-family="${SANS}" font-size="26" font-weight="700" fill="${C.sub}">Example listing</text></g>`;
    return s;
  },
  cta(t, b) {
    const night = S.theme === "night", k = seg(t, b.start - 0.1, b.start + 0.35);
    let s = `<g opacity="${clamp(k * 2)}"><g transform="translate(540 470) scale(${back(k)})">${studio.logoBadge(0, 0, 110, BRAND)}</g>
      <g transform="translate(540 820) scale(${back(seg(t, b.start + 0.15, b.start + 0.5))})">
        <rect x="-440" y="-170" width="880" height="330" rx="48" fill="${night ? "url(#ctaGold)" : "#0B1626"}"/>
        <text y="-80" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="800" fill="${night ? "#0B1626" : "#FFE3A3"}" letter-spacing="4">FREE · 2 MINUTES</text>
        <text y="16" text-anchor="middle" font-family="${BLACK}" font-size="88" fill="${night ? "#0B1626" : "#F2B544"}">Comment “AUDIT”</text>
        <text y="88" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" fill="${night ? "#0B1626" : "#C9D4E6"}">martidigitalmedia.com/audit</text></g>`;
    if (b.follow) s += `<g transform="translate(540 1130) scale(${back(seg(t, b.start + 0.9, b.start + 1.25))})" opacity="${seg(t, b.start + 0.9, b.start + 1.05)}">
        <rect x="-330" y="-56" width="660" height="112" rx="56" fill="${C.mark}"/><text y="16" text-anchor="middle" font-family="${BLACK}" font-size="46" fill="${C.markInk}">${esc(b.follow)}</text></g>`;
    return s + `<text x="540" y="1290" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" fill="${C.sub}" opacity="${seg(t, b.start + 0.5, b.start + 0.9)}">Amazon · Flipkart · Blinkit · Zepto · Instamart</text></g>`;
  },
};

function claim(t, b, label, col, strike) {
  const k = seg(t, b.start - 0.1, b.start + 0.3), words = (b.statement || "").split(/\s+/).map((w, i) => ({ w, s: b.start + 0.45 + i * 0.09 }));
  const r = kinetic(t, words, b.marks, 540, 760, 820, [96, 86, 76], 4, 0.1);
  let s = `<g opacity="${clamp(k * 2)}" transform="translate(0 ${50 * (1 - out(k))})">${card(110, 620, 860, Math.max(380, r.height + 260))}</g>`;
  s += stamp(540, 520, label, seg(t, b.start, b.start + 0.25), col, label === "MYTH" ? -8 : 6) + r.svg;
  if (strike) {
    const sk = out(seg(t, b.end - 0.6, b.end - 0.2)), y = 760 + r.height / 2 + 20;
    s += `<path d="M170 ${y + 30} L${170 + 740 * sk} ${y - 30}" stroke="${col}" stroke-width="16" stroke-linecap="round" opacity="${sk > 0 ? 1 : 0}"/>`;
  } else {
    const ck = out(seg(t, b.start + 0.25, b.start + 0.6));
    s += `<path d="M770 600 l40 44 l84 -96" fill="none" stroke="${col}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${200 * ck} 200"/>`;
  }
  return s;
}

// illustrations for "item" scenes, drawn in a box starting at y0
const VIS = {
  title(t, b, y0) {
    const k = out(seg(t, b.start, b.start + 0.4)), x = 130;
    let s = `<g opacity="${k}" transform="translate(0 ${70 * (1 - k)})">${card(x, y0, 820, 760)}
      <rect x="${x + 40}" y="${y0 + 40}" width="740" height="80" rx="40" fill="${C.soft}"/><text x="${x + 80}" y="${y0 + 92}" font-family="${SANS}" font-size="32" fill="${C.sub}">ragi cookies</text>`;
    [0, 1].forEach((r) => {
      const ry = y0 + 170 + r * 290, ours = r === 1;
      s += `<rect x="${x + 40}" y="${ry}" width="220" height="220" rx="20" fill="${C.soft}"/>${ours ? productBox(x + 150, ry + 110, 0.36, false) : ""}`;
      if (ours) s += `<text x="${x + 300}" y="${ry + 60}" font-family="${BLACK}" font-size="46" fill="${C.ink}">Ragi Cookies</text>${stars(x + 300, ry + 112)}<text x="${x + 300}" y="${ry + 180}" font-family="${BLACK}" font-size="52" fill="${C.ink}">₹249</text>`;
      else s += bar(x + 300, ry + 30, 420) + bar(x + 300, ry + 66, 360) + bar(x + 300, ry + 102, 250) + bar(x + 300, ry + 170, 140, 1.6);
    });
    s += `</g>` + circleDraw(x + 450, y0 + 500, 200, 64, seg(t, b.start + 0.7, b.start + 1.2));
    s += note(x + 560, y0 + 820, "size? flavour? pack of?", seg(t, b.start + 1.1, b.start + 1.4), -3);
    return s;
  },
  images(t, b, y0) {
    const k = out(seg(t, b.start, b.start + 0.4)), x = 130;
    let s = `<g opacity="${k}" transform="translate(0 ${70 * (1 - k)})">${card(x, y0, 820, 760)}
      <rect x="${x + 40}" y="${y0 + 40}" width="740" height="440" rx="24" fill="${C.soft}"/>${productBox(540, y0 + 260, 0.75, false)}`;
    for (let i = 0; i < 5; i++) {
      const fx = x + 40 + i * 152, pk = out(seg(t, b.start + 0.5 + i * 0.12, b.start + 0.7 + i * 0.12));
      s += i === 0 ? `<rect x="${fx}" y="${y0 + 520}" width="132" height="132" rx="16" fill="${C.soft}" stroke="${C.ink}" stroke-width="4"/>${productBox(fx + 66, y0 + 586, 0.2, false)}`
        : `<g opacity="${pk}" transform="translate(${fx + 66} ${y0 + 586}) scale(${lerp(0.6, 1, back(pk))}) translate(${-fx - 66} ${-y0 - 586})"><rect x="${fx}" y="${y0 + 520}" width="132" height="132" rx="16" fill="none" stroke="${C.bad}" stroke-width="4" stroke-dasharray="12 10"/>
          <path d="M${fx + 46} ${y0 + 566} l40 40 M${fx + 86} ${y0 + 566} l-40 40" stroke="${C.bad}" stroke-width="6" stroke-linecap="round"/></g>`;
    }
    s += `</g>` + note(540, y0 + 830, "1 photo. 4 empty slots.", seg(t, b.start + 1.2, b.start + 1.5), -3);
    return s;
  },
  qa(t, b, y0) {
    const qs = b.questions || ["Is it sugar-free?", "How many in a pack?", "Safe for kids?"];
    let s = "";
    qs.forEach((q, i) => {
      const pk = seg(t, b.start + 0.3 + i * 0.45, b.start + 0.6 + i * 0.45), right = i % 2 === 1, w = tw(q, 50) + 90, x = right ? 950 - w : 130, y = y0 + 40 + i * 190;
      if (pk <= 0) return;
      s += `<g opacity="${clamp(pk * 3)}" transform="translate(${x + w / 2} ${y + 60}) scale(${back(pk)}) translate(${-x - w / 2} ${-y - 60})">
        <rect x="${x + 6}" y="${y + 12}" width="${w}" height="120" rx="60" fill="#000" opacity=".1"/><rect x="${x}" y="${y}" width="${w}" height="120" rx="60" fill="${right ? C.mark : C.card}" stroke="${C.cardLine}" stroke-width="3"/>
        <text x="${x + w / 2}" y="${y + 77}" text-anchor="middle" font-family="${BLACK}" font-size="50" fill="${right ? C.markInk : C.ink}">${esc(q)}</text></g>`;
    });
    return s + stamp(540, y0 + 700, b.stampText || "NOT IN THE LISTING", seg(t, b.start + 0.4 + qs.length * 0.45, b.start + 0.6 + qs.length * 0.45), C.bad, -6);
  },
};

// ------------------------------------------------------------ frame
const GRID = Array.from({ length: 40 }, (_, i) => i);
function background(t) {
  const bx = 300 + 200 * Math.sin(t * 0.35), by = 600 + 160 * Math.cos(t * 0.3), off = (t * 14) % 72;
  return `<rect width="${W}" height="${H}" fill="url(#base)"/><circle cx="${bx}" cy="${by}" r="760" fill="url(#blob)"/>
    <g stroke="${C.grid}" stroke-opacity="${C.gridO}" stroke-width="2">${GRID.map((i) => `<path d="M${i * 72 - off} 0V${H}"/>`).join("")}${GRID.map((i) => `<path d="M0 ${i * 72 - off}H${W}"/>`).join("")}</g>`;
}

function frame(t, B, total) {
  const cur = B.reduce((a, b, i) => (t >= b.start - 0.1 ? i : a), 0);
  // whip wipe: a band crosses the screen; the scene swaps while it covers the middle
  let wipe = "";
  for (let i = 1; i < B.length; i++) {
    const p = seg(t, B[i].start - 0.32, B[i].start + 0.06);
    if (p > 0 && p < 1) { const x = lerp(-1500, 1500, inout(p)); wipe = `<polygon points="${x - 300},-100 ${x + 1150},-100 ${x + 700},${H + 100} ${x - 750},${H + 100}" fill="${i % 2 ? C.wipe : C.accent}"/>`; }
  }
  const b = B[cur], punch = 0.06 * Math.exp(-Math.pow((t - b.start) / 0.12, 2)) * (t >= b.start ? 1 : 0), drift = 0.025 * seg(t, b.start, b.end + 0.4);
  const scene = SCENES[b.type](t, b);
  const cap = ["item", "flow", "split"].includes(b.type) ? caption(t, b) : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${studio.defs(BRAND)}<defs>
    <linearGradient id="base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.bg}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient>
    <linearGradient id="ctaGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE3A3"/><stop offset="1" stop-color="#F2B544"/></linearGradient>
    <radialGradient id="blob"><stop offset="0" stop-color="${C.blob}" stop-opacity=".30"/><stop offset="1" stop-color="${C.blob}" stop-opacity="0"/></radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="prodA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF4E2"/><stop offset="1" stop-color="#F3D9B1"/></linearGradient>
    <linearGradient id="boxWarm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D99040"/><stop offset="1" stop-color="#B8701F"/></linearGradient>
  </defs>${background(t)}
  <g transform="translate(540 ${H / 2}) scale(${1 + punch + drift}) translate(-540 ${-H / 2})">${scene}</g>${cap}
  <rect x="90" y="96" width="900" height="8" rx="4" fill="${C.ink}" opacity=".12"/><rect x="90" y="96" width="${900 * Math.min(1, t / total)}" height="8" rx="4" fill="${C.accent}"/>
  <text x="540" y="1850" text-anchor="middle" font-family="${SANS}" font-size="26" font-weight="800" fill="${C.ink}" opacity=".45">@marti_digitalmedia</text>${wipe}</svg>`;
}

// ------------------------------------------------------------ sound: voice + beat + designed effects
function sfxFiles(dir) {
  const mk = (name, filter) => { const f = path.join(dir, name + ".wav"); if (!fs.existsSync(f)) execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", filter, "-ar", "48000", "-ac", "2", f]); return f; };
  return {
    whoosh: mk("whoosh", "anoisesrc=d=0.42:c=pink:a=0.6,highpass=f=500,lowpass=f=5000,afade=t=in:d=0.22:curve=exp,afade=t=out:st=0.22:d=0.2,volume=0.55"),
    pop: mk("pop", "sine=f=880:d=0.08,afade=t=out:d=0.08:curve=exp,volume=0.45"),
    thump: mk("thump", "sine=f=58:d=0.38,afade=t=out:d=0.38:curve=exp,volume=1.6"),
  };
}

function sfxEvents(B) {
  const ev = [];
  B.forEach((b, i) => {
    if (i > 0) ev.push(["whoosh", b.start - 0.3]);
    if (b.type === "myth" || b.type === "fact") ev.push(["thump", b.start]);
    if (b.type === "item") { ev.push(["thump", b.start + 0.02]); if (b.visual === "qa") (b.questions || [0, 0, 0]).forEach((_, k) => ev.push(["pop", b.start + 0.3 + k * 0.45])); }
    if (b.type === "item" && b.visual === "qa") ev.push(["thump", b.start + 0.4 + (b.questions || [0, 0, 0]).length * 0.45]);
    if (b.type === "split") ev.push(["whoosh", b.start + 0.5]);
    if (b.type === "cta") ev.push(["pop", b.start + 0.15], ["pop", b.start + 0.9]);
  });
  return ev.filter(([, at]) => at >= 0);
}

function mixAudio(dir, B, total, outFile) {
  const music = path.join(dir, "music.m4a");
  studio.beatTrack(music, total, B.map((b) => b.start).slice(1));
  const fx = sfxFiles(dir), ev = sfxEvents(B), noVoice = process.argv.includes("--no-voice");
  const ins = [], parts = [], labels = [];
  if (!noVoice) B.forEach((b, i) => { ins.push(path.join(dir, `line-${i}.wav`)); parts.push(`[${ins.length - 1}]aresample=48000,adelay=${Math.round(b.start * 1000)}:all=1[v${i}]`); labels.push(`[v${i}]`); });
  ins.push(music); const mi = ins.length - 1;
  ev.forEach(([name, at], k) => { ins.push(fx[name]); parts.push(`[${ins.length - 1}]adelay=${Math.round(at * 1000)}:all=1,volume=0.7[f${k}]`); });
  const args = ["-y", "-loglevel", "error"]; ins.forEach((f) => args.push("-i", f));
  let filter = parts.join(";") + ";";
  const fxLabels = ev.map((_, k) => `[f${k}]`).join("");
  if (noVoice) filter += `[${mi}]volume=0.3[m];[m]${fxLabels}amix=inputs=${1 + ev.length}:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,apad,atrim=0:${total.toFixed(2)}[a]`;
  else filter += `${labels.join("")}amix=inputs=${B.length}:normalize=0,volume=1.6,asplit=2[voice][vkey];[${mi}]volume=0.2[m];[m][vkey]sidechaincompress=threshold=0.04:ratio=8:attack=20:release=300[duck];` +
    `[duck][voice]${fxLabels}amix=inputs=${2 + ev.length}:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,apad,atrim=0:${total.toFixed(2)}[a]`;
  execFileSync("ffmpeg", [...args, "-filter_complex", filter, "-map", "[a]", "-ac", "2", "-c:a", "aac", "-b:a", "192k", outFile]);
}

(async () => {
  const file = path.resolve(pos[1] || "reel3.mp4"), voice = pos[2] || S.voice || "af_heart";
  const dir = path.join(os.tmpdir(), "marti-reel3-" + path.basename(file, ".mp4"));
  fs.mkdirSync(dir, { recursive: true });
  const B = timeline(makeVoice(dir, voice));
  const total = B[B.length - 1].end + 1.5;
  const audio = path.join(dir, "mix.m4a");
  mixAudio(dir, B, total, audio);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-i", audio,
    "-vf", `noise=alls=4:allf=t,vignette=PI/${S.theme === "night" ? 6 : 9}`, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "7M", "-bufsize", "14M",
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-c:a", "copy", "-shortest", "-movflags", "+faststart", file], { stdio: ["pipe", "inherit", "inherit"] });
  const n = Math.round(total * FPS);
  for (let f = 0; f < n; f++) {
    const buf = await sharp(Buffer.from(frame(f / FPS, B, total))).raw().toBuffer();
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r, j) => ff.on("close", (c) => (c === 0 ? r() : j(new Error("ffmpeg " + c)))));
  console.log(`reel v3: ${file} ${total.toFixed(1)} s, ${n} frames, voice ${voice}, theme ${S.theme || "paper"}`);
  console.log(JSON.stringify(B.map((b) => [b.type, b.start.toFixed(2), b.end.toFixed(2)])));
})().catch((e) => { console.error(e); process.exit(1); });
