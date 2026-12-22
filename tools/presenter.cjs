// Marti's own illustrated host for reels: a woman at a podcast mic in a small studio, slides on the screen behind.
// She is drawn here from scratch (no stock footage, no real person's likeness), so she is free to use anywhere.
// set()  -> the still studio (rendered once per reel)
// host() -> her, for one moment in time: lip shapes follow the voice, she blinks, nods and points at the screen
const fs = require("node:fs");
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

const SKIN = "#C98B62", SKIN_D = "#A96A45", SKIN_L = "#DDA57C", HAIR = "#21150F", HAIR_L = "#5A3524", JACKET = "#F2B544", JACKET_D = "#CC8B1E", TOP = "#FFF8EC";
const SCREEN = { x: 84, y: 128, w: 912, h: 826 };
const DESK = 1482, HEAD = { x: 540, y: 1128, s: 1.1 };

const DEFS = `
  <linearGradient id="pWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101B36"/><stop offset=".6" stop-color="#1B2B55"/><stop offset="1" stop-color="#0B1428"/></linearGradient>
  <linearGradient id="pSlat" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8A5A34"/><stop offset=".5" stop-color="#A9713F"/><stop offset="1" stop-color="#5E3A20"/></linearGradient>
  <linearGradient id="pDeskTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9BE86"/><stop offset="1" stop-color="#B57F47"/></linearGradient>
  <linearGradient id="pDesk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16233F"/><stop offset="1" stop-color="#0A1120"/></linearGradient>
  <radialGradient id="pGold"><stop offset="0" stop-color="#FFD98A" stop-opacity=".75"/><stop offset="1" stop-color="#FFD98A" stop-opacity="0"/></radialGradient>
  <radialGradient id="pBlue"><stop offset="0" stop-color="#5B8CFF" stop-opacity=".55"/><stop offset="1" stop-color="#5B8CFF" stop-opacity="0"/></radialGradient>
  <linearGradient id="pSkin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${SKIN_L}"/><stop offset=".55" stop-color="${SKIN}"/><stop offset="1" stop-color="${SKIN_D}"/></linearGradient>
  <linearGradient id="pNeck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8E5636"/><stop offset=".6" stop-color="${SKIN}"/></linearGradient>
  <linearGradient id="pHair" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${HAIR_L}"/><stop offset=".35" stop-color="#2E1B12"/><stop offset="1" stop-color="${HAIR}"/></linearGradient>
  <linearGradient id="pJacket" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFCB63"/><stop offset=".5" stop-color="${JACKET}"/><stop offset="1" stop-color="${JACKET_D}"/></linearGradient>
  <linearGradient id="pMic" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2B2F38"/><stop offset=".35" stop-color="#6A7180"/><stop offset="1" stop-color="#15181E"/></linearGradient>
  <radialGradient id="pBlush"><stop offset="0" stop-color="#D9644A" stop-opacity=".38"/><stop offset="1" stop-color="#D9644A" stop-opacity="0"/></radialGradient>
  <linearGradient id="pLeaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5FBF7A"/><stop offset="1" stop-color="#1F6B45"/></linearGradient>`;

function leaf(x, y, len, rot, w = 26) {
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 0 C${-w} ${-len * 0.35} ${-w} ${-len * 0.75} 0 ${-len} C${w} ${-len * 0.75} ${w} ${-len * 0.35} 0 0Z" fill="url(#pLeaf)"/><path d="M0 0V${-len * 0.9}" stroke="#144D33" stroke-width="2.5" opacity=".6"/></g>`;
}

// the still studio: wall, slats, lamps, shelves, plant, products. pack(x, y, scale) draws the example product.
function set(pack) {
  let slats = "";
  for (let i = 0; i < 9; i++) slats += `<rect x="${-6 + i * 30}" y="0" width="20" height="1500" fill="url(#pSlat)"/><rect x="${836 + i * 30}" y="0" width="20" height="1500" fill="url(#pSlat)"/>`;
  const shelf = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="16" rx="4" fill="#E2B27A"/><rect x="${x}" y="${y + 16}" width="${w}" height="10" fill="#FFD98A" opacity=".55"/><ellipse cx="${x + w / 2}" cy="${y + 70}" rx="${w * 0.6}" ry="70" fill="url(#pGold)" opacity=".5"/>`;
  return `<defs>${DEFS}</defs><rect width="1080" height="1920" fill="url(#pWall)"/>${slats}
    <rect x="262" y="0" width="556" height="1500" fill="url(#pWall)"/><rect width="1080" height="1500" fill="#0A1226" opacity=".34"/>
    <ellipse cx="540" cy="1130" rx="430" ry="420" fill="url(#pBlue)"/><ellipse cx="60" cy="1030" rx="300" ry="330" fill="url(#pGold)" opacity=".6"/><ellipse cx="1030" cy="1030" rx="300" ry="330" fill="url(#pGold)" opacity=".6"/>
    <rect x="${SCREEN.x - 40}" y="${SCREEN.y - 40}" width="${SCREEN.w + 80}" height="${SCREEN.h + 80}" rx="60" fill="#7FA6FF" opacity=".16"/>
    <rect x="${SCREEN.x - 24}" y="${SCREEN.y - 24}" width="${SCREEN.w + 48}" height="${SCREEN.h + 48}" rx="46" fill="#9BBBFF" opacity=".28"/>
    <rect x="${SCREEN.x - 12}" y="${SCREEN.y - 12}" width="${SCREEN.w + 24}" height="${SCREEN.h + 24}" rx="38" fill="#05080F"/>
    ${shelf(20, 1210, 220)}${pack(82, 1146, 0.29)}${pack(168, 1158, 0.23)}
    <g transform="translate(222 1210)"><path d="M-22 -46 h44 l-7 46 h-30z" fill="#F4EFE6"/>${leaf(0, -44, 62, -24, 14)}${leaf(0, -44, 74, 4, 14)}${leaf(0, -44, 58, 30, 14)}</g>
    ${shelf(846, 1210, 214)}
    <g><rect x="862" y="1090" width="22" height="120" rx="3" fill="#FF5A1F"/><rect x="887" y="1104" width="26" height="106" rx="3" fill="#F4EFE6"/><rect x="916" y="1084" width="20" height="126" rx="3" fill="#2F6BFF"/><rect x="939" y="1112" width="24" height="98" rx="3" fill="#F2B544"/></g>
    <g transform="translate(1012 1210)"><rect x="-30" y="-10" width="60" height="10" rx="4" fill="#C9CFDB"/><path d="M0 -10V-70" stroke="#C9CFDB" stroke-width="6"/><path d="M-40 -66 L-24 -124 H24 L40 -66Z" fill="#FFE9BF"/><ellipse cx="0" cy="-60" rx="120" ry="90" fill="url(#pGold)"/></g>
    <g transform="translate(34 1500)">${leaf(0, 0, 250, -14, 40)}${leaf(0, 0, 300, 10, 42)}${leaf(20, 0, 230, 34, 36)}${leaf(-10, 0, 200, -36, 34)}</g>`;
}

// the desk in front of her (still)
function desk(pack) {
  return `<rect x="-60" y="${DESK - 10}" width="1200" height="34" fill="url(#pDeskTop)"/><rect x="-60" y="${DESK + 24}" width="1200" height="900" fill="url(#pDesk)"/>
    <rect x="-60" y="${DESK + 24}" width="1200" height="26" fill="#000" opacity=".28"/><rect x="-60" y="${DESK + 176}" width="1200" height="5" fill="#F2B544" opacity=".7"/>
    <ellipse cx="985" cy="${DESK + 4}" rx="76" ry="10" fill="#000" opacity=".25"/>${pack(985, DESK - 76, 0.37)}
    <g transform="translate(150 ${DESK - 2})"><ellipse cx="4" cy="4" rx="52" ry="8" fill="#000" opacity=".25"/><path d="M-36 -78 h72 l-6 78 h-60z" fill="#F4EFE6"/><path d="M36 -64 c34 0 30 44 -3 44" fill="none" stroke="#F4EFE6" stroke-width="10"/><rect x="-35" y="-52" width="69" height="15" fill="#F2B544"/></g>`;
}

// ------------------------------------------------------------ voice -> mouth
function envelope(wav, fps) {  // loudness of a 16-bit PCM wav, per video frame, 0..1
  const b = fs.readFileSync(wav); let p = 12, rate = 24000, ch = 1, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString("ascii", p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === "fmt ") { ch = b.readUInt16LE(p + 10); rate = b.readUInt32LE(p + 12); if (b.readUInt16LE(p + 22) !== 16) throw new Error("16-bit wav expected"); }
    if (id === "data") { data = b.subarray(p + 8, Math.min(b.length, p + 8 + n)); break; }
    p += 8 + n + (n % 2);
  }
  const step = Math.round(rate / fps) * ch, total = Math.floor(data.length / 2), out = [];
  for (let i = 0; i < total; i += step) { let s = 0, c = 0; for (let j = i; j < Math.min(total, i + step); j++) { const v = data.readInt16LE(j * 2) / 32768; s += v * v; c++; } out.push(Math.sqrt(s / (c || 1))); }
  const top = [...out].sort((a, c) => a - c)[Math.floor(out.length * 0.92)] || 1;
  return out.map((v) => clamp(v / top));
}

const LIP = { a: [1, 0.1], e: [0.6, 0.6], i: [0.45, 0.8], o: [0.8, -0.7], u: [0.45, -0.9], w: [0.35, -1], y: [0.4, 0.6], m: [0, 0], b: [0, 0], p: [0, 0], f: [0.18, 0.2], v: [0.18, 0.2] };
function mouthAt(t, b, env, fps) {  // openness follows the loudness, shape follows the letter being spoken
  const at = (x) => { const f = (x - b.start) * fps, i = Math.floor(f); return lerp(env[i] || 0, env[i + 1] || 0, f - i); };
  const loud = t < b.start - 0.05 || t > b.end + 0.1 ? 0 : (at(t - 0.02) + at(t + 0.02) + at(t)) / 3;
  const shape = (x) => { const w = b.spoken.find((q) => x >= q.s && x < q.e); if (!w) return [0.4, 0]; const l = w.w.toLowerCase().replace(/[^a-z]/g, "") || "a"; return LIP[l[Math.floor(((x - w.s) / (w.e - w.s)) * l.length)]] || [0.4, 0.2]; };
  let o = 0, wd = 0; for (const d of [-0.05, -0.025, 0, 0.025, 0.05]) { const s = shape(t + d); o += s[0] / 5; wd += s[1] / 5; }
  return { open: clamp(loud * (0.35 + 0.8 * o)), wide: loud > 0.08 ? wd : 0.35 };
}

// ------------------------------------------------------------ her
function mouth(m) {
  const hw = 29 + 6 * m.wide, oh = 25 * m.open, up = 1 - 0.5 * m.open, c = -5 * up;
  const top = `M${-hw} ${c - 2} C${-hw * 0.55} -9 -8 -12 0 -8 C8 -12 ${hw * 0.55} -9 ${hw} ${c}`;
  let s = `<path d="${top} C${hw * 0.6} ${13 + oh} ${-hw * 0.6} ${13 + oh} ${-hw} ${c}Z" fill="#B3483F"/>`;
  if (oh > 1.5) {
    const iw = hw * 0.82, inner = `M${-iw} ${c + 1} C${-iw * 0.4} -4 ${iw * 0.4} -4 ${iw} ${c + 1} C${iw * 0.6} ${4 + oh * 1.05} ${-iw * 0.6} ${4 + oh * 1.05} ${-iw} ${c + 1}Z`;
    s += `<clipPath id="pIn"><path d="${inner}"/></clipPath><path d="${inner}" fill="#4A1414"/><g clip-path="url(#pIn)"><rect x="${-iw * 0.8}" y="-8" width="${iw * 1.6}" height="${8 + Math.min(7, oh * 0.45)}" rx="4" fill="#FFFDF8"/><ellipse cx="0" cy="${8 + oh}" rx="${iw * 0.6}" ry="${oh * 0.4}" fill="#D0605A"/></g>`;
  } else s += `<path d="M${-hw + 1} ${c} C${-hw * 0.5} 2 ${hw * 0.5} 2 ${hw - 1} ${c}" fill="none" stroke="#7C2A26" stroke-width="3" stroke-linecap="round"/>`;
  return s + `<path d="M${-hw * 0.35} ${8 + oh * 0.72} Q0 ${11 + oh * 0.78} ${hw * 0.35} ${8 + oh * 0.72}" stroke="#E28A7C" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".7"/>`;
}

function eye(x, open, gx, gy, id) {
  const flip = x < 0 ? -1 : 1, h = 16.5 * open, shape = `M-24 3 C-14 ${3 - h * 1.25} 10 ${1 - h * 1.35} 25 -3 C14 ${3 + h * 0.72} -12 ${3 + h * 0.8} -24 3Z`;
  return `<g transform="translate(${x} -2) scale(${flip} 1)"><clipPath id="${id}"><path d="${shape}"/></clipPath><path d="${shape}" fill="#FFFDFA"/>
    <g clip-path="url(#${id})"><circle cx="${gx * flip + 1}" cy="${gy - 1}" r="12.5" fill="#3B2012"/><circle cx="${gx * flip + 1}" cy="${gy - 1}" r="6" fill="#0C0604"/><circle cx="${gx * flip + 5 * flip}" cy="${gy - 6}" r="3.6" fill="#fff"/><path d="M-26 ${-h - 2} H28 V${-h * 0.45} H-26Z" fill="#5A2E1A" opacity=".18"/></g>
    <path d="M-25 4 C-14 ${3 - h * 1.25} 10 ${1 - h * 1.35} 25 -3 L33 -10" fill="none" stroke="#1A0E09" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-20 ${-9 - h * 0.5} C-8 ${-13 - h * 0.62} 12 ${-14 - h * 0.6} 27 ${-13 - h * 0.2}" fill="none" stroke="#8A4F31" stroke-width="2.5" stroke-linecap="round" opacity=".7"/></g>`;
}

// a hand seen palm-out, fingers up; point 0 = open palm, 1 = index finger only
function hand(x, y, rot, side, point, s = 1) {
  const f = [[-21, 40], [-7, 47], [7, 44], [20, 33]].map(([fx, len], i) => {
    const l = i === 0 ? len + 6 * point : lerp(len, 10, point), spread = (fx / 21) * 9;
    return `<path d="M${fx} -38 L${fx + spread * (l / 40)} ${-40 - l}" stroke="${SKIN_D}" stroke-width="18" stroke-linecap="round"/><path d="M${fx} -38 L${fx + spread * (l / 40)} ${-40 - l}" stroke="${SKIN}" stroke-width="14.5" stroke-linecap="round"/>`;
  }).join("");
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${side * s} ${s})">${f}<path d="M22 -14 Q42 -24 ${lerp(48, 34, point)} ${lerp(-48, -34, point)}" stroke="${SKIN_D}" stroke-width="19" stroke-linecap="round" fill="none"/><path d="M22 -14 Q42 -24 ${lerp(48, 34, point)} ${lerp(-48, -34, point)}" stroke="${SKIN}" stroke-width="15.5" stroke-linecap="round" fill="none"/>
    <path d="M-28 -44 C-32 -14 -22 10 -16 20 H16 C26 6 32 -18 28 -42 C18 -50 -20 -50 -28 -44Z" fill="url(#pSkin)"/><path d="M-16 -18 Q2 -30 20 -20" stroke="${SKIN_D}" stroke-width="2.5" fill="none" opacity=".55" stroke-linecap="round"/></g>`;
}

function arm(side, wx, wy, rot, point) {  // a forearm that comes up from behind the desk
  const ex = side * 238, ey = 440;
  return `<path d="M${ex} ${ey} L${wx} ${wy}" stroke="${JACKET_D}" stroke-width="88" stroke-linecap="butt"/><path d="M${ex - 4} ${ey} L${wx - 3} ${wy}" stroke="url(#pJacket)" stroke-width="78" stroke-linecap="butt"/>
    <g transform="translate(${wx} ${wy}) rotate(${rot})"><rect x="-46" y="-6" width="92" height="22" rx="10" fill="${JACKET_D}"/><rect x="-30" y="-16" width="60" height="18" rx="8" fill="${TOP}"/></g>${hand(wx + 14 * Math.sin((rot * Math.PI) / 180), wy - 26, rot, side, point, 1.08)}`;
}

// st: { mouth, blink 0..1 (1 = shut), brow 0..1, look -1..1, point 0..1, talk 0..1, lead 0..1 (which hand talks) }
function host(t, st) {
  const sway = Math.sin(t * 1.15) * 5 + Math.sin(t * 0.53) * 4, tilt = Math.sin(t * 0.9) * 1.6 + Math.sin(t * 2.3) * 0.7 * st.talk + st.point * 1.6, nod = Math.sin(t * 5.1) * 2.2 * st.talk + st.mouth.open * 2.5;
  const breath = Math.sin(t * 1.7) * 2, gx = st.look * 5, gy = -st.point * 4, brow = -8 * st.brow;
  // her left (screen right) hand talks; her right (screen left) hand points up to the slides
  const tk = st.talk, wob = Math.sin(t * 3.3) * 16 * tk, wob2 = Math.cos(t * 2.7) * 14 * tk;
  const R = { x: lerp(205 + wob, 214, st.point), y: lerp(540, lerp(306 + wob2, 214, st.point), Math.max(tk * lerp(0.12, 1, st.lead), st.point)), r: lerp(24 + wob * 0.7, 16, st.point) };
  const L = { x: -206 - wob * 0.8, y: lerp(540, 326 - wob, tk * lerp(1, 0.12, st.lead) * (1 - st.point)), r: -26 + wob2 * 0.7 };
  return `<g transform="translate(${HEAD.x + sway * 0.6} ${HEAD.y}) scale(${HEAD.s})">
    <g transform="translate(${sway * 0.4} ${nod}) rotate(${tilt} 0 150)"><path d="M-6 -162 C-96 -166 -134 -92 -130 -6 C-128 60 -152 96 -146 168 C-142 222 -112 252 -78 246 C-30 238 30 238 78 246 C114 252 144 220 146 168 C150 96 128 60 130 -6 C134 -96 92 -160 -6 -162Z" fill="url(#pHair)"/></g>
    <g transform="translate(0 ${breath})">
      <path d="M-44 96 C-42 150 -52 172 -92 190 L0 268 L92 190 C52 172 42 150 44 96Z" fill="url(#pNeck)"/>
      <path d="M-70 184 C-40 214 -18 236 0 252 C18 236 40 214 70 184 L120 210 L110 420 H-110 L-120 210Z" fill="${TOP}"/><path d="M-62 182 C-44 214 -20 238 0 246 C20 238 44 214 62 182 C50 174 46 166 45 150 C20 176 -20 176 -45 150 C-46 166 -50 174 -62 182Z" fill="${SKIN}"/>
      <path d="M-34 190 Q0 226 34 190" fill="none" stroke="#E8B44A" stroke-width="3.5"/><circle cx="0" cy="211" r="6" fill="#F2B544" stroke="#B87A12" stroke-width="1.5"/>
      <path d="M-78 172 C-150 192 -214 206 -238 262 C-254 306 -260 370 -262 430 H-34 C-40 350 -58 262 -78 172Z" fill="url(#pJacket)"/><path d="M78 172 C150 192 214 206 238 262 C254 306 260 370 262 430 H34 C40 350 58 262 78 172Z" fill="url(#pJacket)"/>
      <path d="M-78 172 C-104 184 -118 200 -126 214 L-96 258 L-118 276 L-36 424 C-40 340 -56 250 -78 172Z" fill="#FFD67E" stroke="${JACKET_D}" stroke-width="3" stroke-linejoin="round"/><path d="M78 172 C104 184 118 200 126 214 L96 258 L118 276 L36 424 C40 340 56 250 78 172Z" fill="#F7C25A" stroke="${JACKET_D}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M-196 300 C-190 350 -190 390 -192 430 M196 300 C190 350 190 390 192 430" stroke="${JACKET_D}" stroke-width="4" fill="none" opacity=".7"/></g>
    <g transform="translate(${sway * 0.4} ${nod}) rotate(${tilt} 0 150)">
      <path d="M-92 -8 c-16 -8 -22 34 -4 44 z M92 -8 c16 -8 22 34 4 44 z" fill="${SKIN_D}"/>
      <path d="M-90 -30 C-94 28 -82 74 -50 106 C-30 126 -14 133 0 133 C14 133 30 126 50 106 C82 74 94 28 90 -30 C88 -102 52 -138 0 -138 C-52 -138 -88 -102 -90 -30Z" fill="url(#pSkin)"/>
      <path d="M50 106 C82 74 94 28 90 -30 C89 -60 82 -84 70 -102 C82 -30 74 56 10 132 C24 130 36 120 50 106Z" fill="${SKIN_D}" opacity=".28"/>
      <ellipse cx="-56" cy="46" rx="30" ry="22" fill="url(#pBlush)"/><ellipse cx="56" cy="46" rx="30" ry="22" fill="url(#pBlush)"/>
      ${eye(-41, 1 - st.blink, gx, gy, "pE1")}${eye(41, 1 - st.blink, gx, gy, "pE2")}
      <g transform="translate(0 ${brow})" fill="#24140D"><path d="M-70 -36 C-58 -50 -36 -52 -18 -42 C-18 -38 -19 -35 -21 -34 C-36 -42 -54 -42 -70 -36Z"/><path d="M70 -36 C58 -50 36 -52 18 -42 C18 -38 19 -35 21 -34 C36 -42 54 -42 70 -36Z"/></g>
      <path d="M5 -14 C8 10 12 24 15 34 C16 42 8 45 0 45 C-7 45 -13 43 -14 37" fill="none" stroke="${SKIN_D}" stroke-width="4" stroke-linecap="round" opacity=".8"/><path d="M-2 -10 C-3 8 -4 20 -3 30" stroke="#F1C09A" stroke-width="6" stroke-linecap="round" opacity=".5" fill="none"/>
      <g transform="translate(0 78)">${mouth(st.mouth)}</g>
      <path d="M14 -140 C-20 -120 -70 -92 -84 -30 C-92 8 -92 40 -106 86 C-128 60 -136 10 -130 -34 C-124 -110 -78 -166 -4 -166 C76 -168 126 -112 130 -34 C134 14 126 60 106 88 C94 42 94 8 88 -28 C80 -78 52 -112 14 -140Z" fill="url(#pHair)"/>
      <path d="M6 -150 C-44 -134 -92 -98 -106 -36 M22 -148 C66 -130 100 -94 110 -34 M-20 -156 C-70 -138 -112 -96 -120 -30" stroke="#8A5638" stroke-width="3.5" fill="none" opacity=".45" stroke-linecap="round"/>
      <circle cx="-97" cy="52" r="7" fill="#F2B544"/><circle cx="97" cy="52" r="7" fill="#F2B544"/><path d="M-97 60v16 M97 60v16" stroke="#F2B544" stroke-width="3.5"/><circle cx="-97" cy="82" r="6" fill="#FFE3A3"/><circle cx="97" cy="82" r="6" fill="#FFE3A3"/></g>
    <g>${arm(-1, L.x, L.y, L.r, 0)}${arm(1, R.x, R.y, R.r, st.point)}</g></g>`;
}

function mic(t) {  // podcast mic on a boom arm; stays below the mouth so the lips are always visible
  const w = Math.sin(t * 1.1) * 0.6;
  return `<g transform="rotate(${w} 300 1480)"><path d="M300 1486 L268 1392 L420 1356" fill="none" stroke="#0D1017" stroke-width="17" stroke-linejoin="round" stroke-linecap="round"/><path d="M300 1486 L268 1392 L420 1356" fill="none" stroke="#565D6B" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="268" cy="1392" r="13" fill="#F2B544"/><rect x="276" y="1470" width="48" height="18" rx="6" fill="#0D1017"/>
    <g transform="translate(462 1340) rotate(24)"><rect x="-40" y="-34" width="80" height="104" rx="30" fill="url(#pMic)"/><rect x="-46" y="-74" width="92" height="74" rx="37" fill="#1A1E26"/>${[-60, -48, -36, -24, -12].map((y) => `<path d="M-38 ${y}H38" stroke="#4B5261" stroke-width="3" opacity=".8"/>`).join("")}
      <rect x="-42" y="0" width="84" height="9" fill="#F2B544"/><path d="M-26 -62 C-34 -46 -34 -26 -28 -14" stroke="#8C95A6" stroke-width="5" fill="none" stroke-linecap="round" opacity=".7"/><circle cx="0" cy="40" r="7" fill="#3EE29B"/></g></g>`;
}

const blinkAt = (t) => { let b = 0; for (let i = 0, at = 1.1; at < t + 1 && i < 60; i++) { b = Math.max(b, 1 - Math.abs(t - at) / 0.085); at += 2.1 + ((i * 7919) % 17) / 9; } return clamp(b); };

module.exports = { DEFS, SCREEN, DESK, HEAD, set, desk, host, mic, envelope, mouthAt, blinkAt, ease };
