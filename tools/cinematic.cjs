// Cinematic reel prototype: "listing makeover" in our premium website style (depth, light, camera moves,
// line-mask type reveals), rendered frame by frame in code with sharp and ffmpeg. Free, no AI, no stock.
// The product is a clearly labelled EXAMPLE (same fictional "Ragi Cookies" as the listing checker).
// Usage: node tools/cinematic.cjs [out.mp4]
const path = require("node:path");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const sharp = require("sharp");
const studio = require("./studio.cjs");

const W = 1080, H = 1920, FPS = 30, DUR = 13;
const NAVY = "#071224", NAVY2 = "#0E2244", GOLD = "#F2B544", GOLD2 = "#FFE3A3", RED = "#FF6B6B", GREEN = "#4FE3A0", INK = "#0B1626";
const FONT = "Segoe UI Black, Segoe UI, Arial", SANS = "Segoe UI, Arial, sans-serif";
const T = studio.THEMES.gold;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };   // easeInOutCubic
const out = (x) => 1 - Math.pow(1 - clamp(x), 4);                                                         // easeOutQuart
const back = (x) => { x = clamp(x); const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a));

// ---- background: deep navy, two drifting light pools, slow bokeh particles (all gradients, no blur filters)
const DOTS = Array.from({ length: 26 }, (_, i) => ({ x: (i * 397) % W, y: (i * 733) % H, r: 6 + (i * 13) % 22, s: 0.3 + ((i * 7) % 10) / 10, o: 0.05 + ((i * 11) % 10) / 90 }));
function background(t) {
  const ax = 300 + 160 * Math.sin(t * 0.35), ay = 500 + 120 * Math.cos(t * 0.3);
  const bx = 820 + 140 * Math.cos(t * 0.27), by = 1450 + 160 * Math.sin(t * 0.33);
  const dots = DOTS.map((d) => `<circle cx="${(d.x + 8 * Math.sin(t * d.s + d.r)).toFixed(1)}" cy="${((d.y - t * 22 * d.s) % H + H) % H}" r="${d.r}" fill="url(#bok)" opacity="${d.o}"/>`).join("");
  return `<rect width="${W}" height="${H}" fill="url(#base)"/>
    <circle cx="${ax}" cy="${ay}" r="760" fill="url(#poolA)"/><circle cx="${bx}" cy="${by}" r="820" fill="url(#poolB)"/>${dots}`;
}

// ---- line-mask reveal: each line slides up from behind an invisible edge (like GSAP SplitText)
function lines(arr, x, y, size, t0, t, { align = "start", color = "#fff", gold = [], lh = 1.08 } = {}) {
  return arr.map((ln, i) => {
    const k = out(seg(t, t0 + i * 0.14, t0 + i * 0.14 + 0.7));
    const yy = y + i * size * lh, dy = (1 - k) * size * 1.1;
    const fill = gold.includes(i) ? "url(#goldText)" : color;
    return `<clipPath id="cl${i}${Math.round(y)}"><rect x="0" y="${yy - size * 0.95}" width="${W}" height="${size * 1.25}"/></clipPath>
      <g clip-path="url(#cl${i}${Math.round(y)})"><text x="${x}" y="${yy + dy}" text-anchor="${align}" font-family="${FONT}" font-size="${size}" font-weight="900" fill="${fill}" letter-spacing="-1">${ln}</text></g>`;
  }).join("");
}

// ---- the phone and the example listing (generic marketplace look, no real marketplace branding)
function listing(after, k, t) {
  const sx = 40, w = 440;
  const imgs = after ? 7 : 4;
  const title = after ? ["Ragi Cookies 200 g, Millet", "Biscuits, No Maida, High", "Fibre Healthy Snack, Pack of 2"] : ["Ragi Cookies"];
  let s = `<rect x="0" y="0" width="520" height="1040" rx="58" fill="#F4F6FA"/>
    <rect x="0" y="0" width="520" height="118" rx="58" fill="#E9EDF4"/><rect x="0" y="60" width="520" height="58" fill="#E9EDF4"/>
    <rect x="${sx}" y="64" width="${w}" height="34" rx="17" fill="#fff" stroke="#D5DBE6"/><text x="${sx + 24}" y="88" font-family="${SANS}" font-size="17" fill="#8A94A6">ragi cookies</text>
    <rect x="${sx}" y="140" width="${w}" height="${after ? 330 : 300}" rx="22" fill="${after ? "url(#prodA)" : "#DDE2EA"}"/>
    <g transform="translate(260 ${after ? 305 : 290})">
      <rect x="-80" y="-95" width="160" height="190" rx="18" fill="${after ? "#C9822F" : "#B9A58A"}"/>
      <rect x="-80" y="-95" width="160" height="56" rx="18" fill="${after ? "#8B4E17" : "#9C8A72"}"/>
      <text y="-58" text-anchor="middle" font-family="${FONT}" font-size="22" fill="#fff">RAGI</text>
      ${[[-40, 10], [30, 0], [-5, 55]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${after ? 30 : 26}" fill="${after ? "#6B3A12" : "#8C7A63"}"/><circle cx="${cx - 6}" cy="${cy - 6}" r="5" fill="#000" opacity=".25"/>`).join("")}
    </g>
    <g transform="translate(${260 - (imgs - 1) * 13} ${after ? 492 : 462})">${Array.from({ length: imgs }, (_, i) => `<circle cx="${i * 26}" r="7" fill="${i === 0 ? "#1E2A3D" : "#B5BDCB"}"/>`).join("")}</g>`;
  let y = after ? 540 : 510;
  title.forEach((ln, i) => { s += `<text x="${sx}" y="${y + i * 34}" font-family="${SANS}" font-size="27" font-weight="700" fill="#1E2A3D">${ln}</text>`; });
  y += title.length * 34 + 12;
  s += `<text x="${sx}" y="${y}" font-family="${SANS}" font-size="22" fill="#E5A50A">★★★★☆</text><text x="${sx + 118}" y="${y}" font-family="${SANS}" font-size="20" fill="#5B6679">3.9 (128 ratings)</text>`;
  y += 50;
  s += `<text x="${sx}" y="${y}" font-family="${FONT}" font-size="40" fill="#1E2A3D">₹249</text>`;
  y += 34;
  if (after) {
    s += `<rect x="${sx}" y="${y}" width="${w}" height="150" rx="18" fill="url(#aplus)"/>
      <text x="${sx + 26}" y="${y + 56}" font-family="${FONT}" font-size="26" fill="#fff">From the brand</text>
      <text x="${sx + 26}" y="${y + 94}" font-family="${SANS}" font-size="20" fill="#FFE9C7">Stone-ground ragi · Jaggery · No maida</text>
      <text x="${sx + 26}" y="${y + 124}" font-family="${SANS}" font-size="18" fill="#FFE9C7">Rich A+ content with comparison chart</text>`;
  } else {
    s += `<rect x="${sx}" y="${y}" width="${w}" height="150" rx="18" fill="#E3E7EE"/><text x="260" y="${y + 84}" text-anchor="middle" font-family="${SANS}" font-size="20" fill="#9AA3B2">No product description</text>`;
  }
  s += `<rect x="${sx}" y="940" width="${w}" height="62" rx="31" fill="#F7C948"/><text x="260" y="980" text-anchor="middle" font-family="${FONT}" font-size="24" fill="#1E2A3D">Add to cart</text>`;
  return s;
}

function phone(t, cx, cy, scale, rot, mix) {
  const sweep = -600 + 1700 * ease(seg(t, 5.7, 6.7));            // light sweep that "fixes" the listing
  const before = listing(false), after = listing(true);
  return `<g transform="translate(${cx} ${cy}) rotate(${rot}) scale(${scale})">
    <ellipse cx="30" cy="640" rx="380" ry="60" fill="url(#shadow)"/>
    <rect x="-290" y="-580" width="580" height="1160" rx="86" fill="#0A0F18"/>
    <rect x="-284" y="-574" width="568" height="1148" rx="80" fill="url(#rim)"/>
    <rect x="-276" y="-566" width="552" height="1132" rx="74" fill="#05080D"/>
    <g transform="translate(-260 -520)">
      <clipPath id="scr"><rect x="0" y="0" width="520" height="1040" rx="58"/></clipPath>
      <g clip-path="url(#scr)">
        <g opacity="${1 - mix}">${before}</g><g opacity="${mix}">${after}</g>
        <rect x="${sweep}" y="-200" width="160" height="1500" fill="url(#sweep)" transform="rotate(18 260 520)"/>
        <rect x="0" y="0" width="520" height="1040" fill="url(#glass)"/>
      </g>
    </g>
    <rect x="-62" y="-552" width="124" height="34" rx="17" fill="#05080D"/>
  </g>`;
}

function pin(t, t0, x, y, label, side) {
  const k = back(seg(t, t0, t0 + 0.45)), fade = 1 - seg(t, 5.6, 5.9);
  if (k <= 0 || fade <= 0) return "";
  const pulse = 1 + 0.12 * Math.sin((t - t0) * 7);
  const lx = side === "r" ? x + 70 : x - 70, anchor = side === "r" ? "start" : "end";
  const bw = label.length * 16 + 50, bx = side === "r" ? lx : lx - bw;
  return `<g opacity="${fade}"><circle cx="${x}" cy="${y}" r="${46 * pulse * k}" fill="${RED}" opacity=".22"/><circle cx="${x}" cy="${y}" r="${22 * k}" fill="${RED}"/>
    <text x="${x}" y="${y + 9}" text-anchor="middle" font-family="${FONT}" font-size="26" fill="#fff" opacity="${k}">!</text>
    <g opacity="${seg(t, t0 + 0.15, t0 + 0.4)}" transform="translate(${(1 - out(seg(t, t0 + 0.15, t0 + 0.5))) * (side === "r" ? -30 : 30)} 0)">
      <rect x="${bx}" y="${y - 34}" width="${bw}" height="68" rx="34" fill="${INK}" stroke="${RED}" stroke-width="3"/>
      <text x="${side === "r" ? lx + 24 : lx - 24}" y="${y + 11}" text-anchor="${anchor}" font-family="${SANS}" font-size="28" font-weight="800" fill="#fff">${label}</text></g></g>`;
}

function check(t, t0, x, y, label, side) {
  const k = back(seg(t, t0, t0 + 0.4)), fade = 1 - seg(t, 9.0, 9.3);
  if (k <= 0 || fade <= 0) return "";
  const lx = side === "r" ? x + 64 : x - 64, bw = label.length * 16 + 50, bx = side === "r" ? lx : lx - bw;
  return `<g opacity="${fade}"><circle cx="${x}" cy="${y}" r="${24 * k}" fill="${GREEN}"/><path d="M${x - 10} ${y} l7 8 l14 -16" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round" opacity="${k}"/>
    <g opacity="${seg(t, t0 + 0.1, t0 + 0.35)}"><rect x="${bx}" y="${y - 32}" width="${bw}" height="64" rx="32" fill="${INK}" stroke="${GREEN}" stroke-width="3"/>
    <text x="${side === "r" ? lx + 24 : lx - 24}" y="${y + 10}" text-anchor="${side === "r" ? "start" : "end"}" font-family="${SANS}" font-size="28" font-weight="800" fill="#fff">${label}</text></g></g>`;
}

function scoreRing(t, cx, cy) {
  const show = seg(t, 6.4, 6.8) * (1 - seg(t, 9.0, 9.3));
  if (show <= 0) return "";
  const v = Math.round(lerp(41, 86, ease(seg(t, 6.6, 8.2)))), C = 2 * Math.PI * 92;
  const col = v < 60 ? RED : v < 75 ? GOLD : GREEN;
  return `<g opacity="${show}" transform="translate(${cx} ${cy}) scale(${0.8 + 0.2 * back(seg(t, 6.4, 6.9))})">
    <circle r="120" fill="${INK}" opacity=".92"/><circle r="92" fill="none" stroke="#1D2D47" stroke-width="18"/>
    <circle r="92" fill="none" stroke="${col}" stroke-width="18" stroke-linecap="round" stroke-dasharray="${(C * v / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90)"/>
    <text y="22" text-anchor="middle" font-family="${FONT}" font-size="66" fill="#fff">${v}</text>
    <text y="160" text-anchor="middle" font-family="${SANS}" font-size="26" font-weight="800" fill="${GOLD2}">LISTING SCORE</text></g>`;
}

function frame(t) {
  // camera: slow push-in over the whole reel, slight drift
  const cam = 1 + 0.06 * (t / DUR), camX = 10 * Math.sin(t * 0.4);
  let s = background(t);
  let body = "";
  // 0-2.6 s hook
  const hookOut = seg(t, 2.4, 2.9);
  if (hookOut < 1) {
    body += `<g opacity="${1 - hookOut}" transform="translate(0 ${-120 * ease(hookOut)})">
      <g opacity="${seg(t, 0.05, 0.4)}"><rect x="90" y="560" width="330" height="56" rx="28" fill="url(#goldGrad)"/><text x="255" y="598" text-anchor="middle" font-family="${FONT}" font-size="26" fill="${INK}" letter-spacing="2">EXAMPLE LISTING</text></g>
      ${lines(["Your listing", "has 3 seconds", "to win the click."], 90, 760, 118, 0.25, t, { gold: [1] })}</g>`;
  }
  // 2.4-9.3 s phone
  const inK = out(seg(t, 2.5, 3.5)), exitK = ease(seg(t, 9.0, 9.8));
  if (inK > 0 && exitK < 1) {
    const mix = ease(seg(t, 5.9, 6.6));
    const sc = lerp(0.7, 1.02, inK) * (1 - 0.15 * exitK), rot = lerp(-12, -3, inK) + 3 * mix;
    const cy = lerp(1500, 1010, inK) - 900 * exitK;
    body += `<g opacity="${1 - exitK}">`;
    body += `<g opacity="${seg(t, 3.0, 3.4) * (1 - seg(t, 5.6, 5.9))}">${lines(["Before"], 540, 300, 96, 3.0, t, { align: "middle", color: RED })}</g>`;
    body += `<g opacity="${seg(t, 6.2, 6.5)}">${lines(["Same product.", "Better listing."], 540, 250, 92, 6.2, t, { align: "middle", gold: [1] })}</g>`;
    body += phone(t, 540 + camX, cy, sc, rot, mix);
    body += pin(t, 3.6, 352, 900, "Weak title", "l") + pin(t, 4.3, 760, 760, "Only 4 images", "r") + pin(t, 5.0, 352, 1260, "No A+ content", "l");
    body += check(t, 7.0, 352, 920, "Keyword title", "l") + check(t, 7.5, 760, 780, "7 images", "r") + check(t, 8.0, 352, 1300, "A+ added", "l");
    body += scoreRing(t, 880, 1480);
    body += `</g>`;
  }
  // 9.3-13 s end card
  const endK = seg(t, 9.4, 10.0);
  if (endK > 0) {
    body += `<g opacity="${endK}">
      <g transform="translate(540 600) scale(${back(seg(t, 9.4, 10.0))})">${studio.logoBadge(0, 0, 120, T)}</g>
      ${lines(["We fix listings", "like this."], 540, 900, 104, 9.7, t, { align: "middle", gold: [1] })}
      <g opacity="${seg(t, 10.5, 10.9)}" transform="translate(0 ${30 * (1 - out(seg(t, 10.5, 11.1)))})">
        <rect x="110" y="1170" width="860" height="250" rx="40" fill="url(#goldGrad)"/>
        <text x="540" y="1250" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="800" fill="${INK}" letter-spacing="3">FREE · 2 MINUTES</text>
        <text x="540" y="1330" text-anchor="middle" font-family="${FONT}" font-size="64" fill="${INK}">Comment “AUDIT”</text>
        <text x="540" y="1385" text-anchor="middle" font-family="${SANS}" font-size="28" font-weight="700" fill="${INK}">martidigitalmedia.com/audit</text></g>
      <text x="540" y="1560" text-anchor="middle" font-family="${SANS}" font-size="30" font-weight="700" fill="#C9D4E6" opacity="${seg(t, 11.0, 11.4)}">Amazon · Flipkart · Blinkit · Zepto · Instamart</text></g>`;
  }
  // flare on the end card + small brand handle
  const flare = Math.exp(-Math.pow((t - 9.55) / 0.25, 2));
  s += `<g transform="translate(${540 + camX} ${H / 2}) scale(${cam}) translate(-540 ${-H / 2})">${body}</g>
    <circle cx="540" cy="600" r="${700 * flare + 1}" fill="url(#flare)" opacity="${flare}"/>
    <text x="540" y="1800" text-anchor="middle" font-family="${SANS}" font-size="28" font-weight="800" fill="#fff" opacity=".7">@marti_digitalmedia</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${studio.defs(T)}<defs>
    <linearGradient id="base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NAVY2}"/><stop offset="1" stop-color="${NAVY}"/></linearGradient>
    <radialGradient id="poolA"><stop offset="0" stop-color="#2F6BFF" stop-opacity=".35"/><stop offset="1" stop-color="#2F6BFF" stop-opacity="0"/></radialGradient>
    <radialGradient id="poolB"><stop offset="0" stop-color="${GOLD}" stop-opacity=".22"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient>
    <radialGradient id="bok"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="shadow"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <radialGradient id="flare"><stop offset="0" stop-color="${GOLD2}" stop-opacity=".55"/><stop offset="1" stop-color="${GOLD2}" stop-opacity="0"/></radialGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B6B85"/><stop offset=".5" stop-color="#1A2233"/><stop offset="1" stop-color="#7C8AA3"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#FFF6DD" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD2}"/><stop offset="1" stop-color="${GOLD}"/></linearGradient>
    <linearGradient id="goldText" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${GOLD2}"/><stop offset=".6" stop-color="${GOLD}"/><stop offset="1" stop-color="#E89A2C"/></linearGradient>
    <linearGradient id="prodA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF4E2"/><stop offset="1" stop-color="#F3D9B1"/></linearGradient>
    <linearGradient id="aplus" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7A3E10"/><stop offset="1" stop-color="#C9822F"/></linearGradient>
  </defs>${s}</svg>`;
}

(async () => {
  const file = path.resolve(process.argv[2] || path.join(__dirname, "..", "samples", "cinematic", "listing-makeover.mp4"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const audio = file.replace(/\.mp4$/, ".m4a");
  studio.beatTrack(audio, DUR, [2.5, 5.9, 9.4]);
  // film grain + soft vignette, done by ffmpeg (fast), not per-frame SVG filters
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-",
    "-i", audio, "-vf", "noise=alls=4:allf=t,vignette=PI/5", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "7M", "-bufsize", "14M", "-pix_fmt", "yuv420p",
    "-profile:v", "high", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", file], { stdio: ["pipe", "inherit", "inherit"] });
  const n = DUR * FPS;
  for (let f = 0; f < n; f++) {
    const buf = await sharp(Buffer.from(frame(f / FPS))).raw().toBuffer();
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r, j) => ff.on("close", (c) => (c === 0 ? r() : j(new Error("ffmpeg " + c)))));
  fs.unlinkSync(audio);
  console.log("cinematic reel:", file, n, "frames");
})().catch((e) => { console.error(e); process.exit(1); });
