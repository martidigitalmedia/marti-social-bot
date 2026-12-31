// Reel engine v4: films a web page frame by frame, so a reel can use real light, glass, blur and 3D (like our premium website).
// Uses its own hidden Edge window with a throwaway profile; it never touches anyone's open browser. Free, no tokens.
//   node tools/reel4.mjs <page.html> <work dir | script.json> <out.mp4> [--still=0,1.5,3]
// With a script.json (the daily reels) the voice is made here from each scene's "say".
//   node tools/reel4.mjs reel-pages/carousel.html <carousel.json> <folder> --slides      makes slide-1.jpg, slide-2.jpg ...
// The page provides window.setup(timing) -> total seconds, and window.seek(t). The work dir holds line-N.wav.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn, execFileSync } from "node:child_process"; import { pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const sharp = createRequire(import.meta.url)("sharp");
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
let [page, dir, out] = process.argv.slice(2, 5).map((p) => path.resolve(p)); const still = process.argv.find((a) => a.startsWith("--still=")), slides = process.argv.includes("--slides"), secs = +(process.argv.find((a) => a.startsWith("--secs=")) || "").slice(7) || 0;   // --secs=1 films only the first second (a quick test)
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1")).replace(/%20/g, " "), W = 1080, H = 1920, FPS = 30;
const busy = () => { const m = Math.floor(Date.now() / 60000 + 330) % 1440; return [420, 540, 750, 1125].some((x) => m >= x - 5 && m < x + 35); };   // posting comes first
const postingFirst = async () => { while (busy()) await new Promise((r) => setTimeout(r, 30000)); };
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));

let script = null;
if (slides) script = JSON.parse(fs.readFileSync(dir, "utf8"));
else if (dir.endsWith(".json")) {
  script = JSON.parse(fs.readFileSync(dir, "utf8")); const base = path.basename(dir, ".json"); dir = path.join(os.tmpdir(), "marti-reel4-" + base); fs.mkdirSync(dir, { recursive: true });
  const lines = JSON.stringify(script.scenes.map((s) => s.say)), f = path.join(dir, "lines.json");
  if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== lines) { fs.readdirSync(dir).filter((x) => x.startsWith("line-")).forEach((x) => fs.rmSync(path.join(dir, x))); fs.writeFileSync(f, lines); execFileSync("python", [path.join(here, "voice.py"), f, dir, script.voice || "af_heart"], { stdio: ["ignore", "ignore", "ignore"] }); }
}
const durs = []; if (!slides) for (let i = 0; fs.existsSync(path.join(dir, `line-${i}.wav`)); i++) {
  const o = path.join(dir, `cut-${i}.wav`), sil = "silenceremove=start_periods=1:start_threshold=-42dB";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(dir, `line-${i}.wav`), "-af", `${sil},areverse,${sil},areverse,atempo=1.03`, "-ar", "48000", o]);
  durs.push(+execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", o]).toString());
}
if (!still && !slides) await postingFirst();
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "marti-reel4-"));
const br = spawn(edge, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${prof}`, "--no-first-run", "--disable-extensions", "--allow-file-access-from-files", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1500,2300", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-background-timer-throttling", "--disable-features=CalculateNativeWinOcclusion", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const ws = await new Promise((ok, no) => { let s = ""; br.stderr.on("data", (d) => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); setTimeout(() => no(new Error("Edge did not start: " + s.slice(-300))), 25000); });
const sock = new WebSocket(ws); await new Promise((r) => (sock.onopen = r)); let id = 0; const wait = new Map();
sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } };
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const n = ++id, k = setTimeout(() => { wait.delete(n); no(new Error("The hidden browser stopped answering (" + method + ")")); }, 45000); wait.set(n, [(v) => { clearTimeout(k); ok(v); }, (e) => { clearTimeout(k); no(e); }]); sock.send(JSON.stringify({ id: n, method, params, sessionId })); });
const run = async (s, expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, s); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
let total, info;
const open = async () => {
  const { targetId } = await send("Target.createTarget", { url: "about:blank", newWindow: true }), { sessionId: s } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false }, s); await send("Emulation.setFocusEmulationEnabled", { enabled: true }, s); await send("Page.enable", {}, s);
  await send("Page.navigate", { url: pathToFileURL(page) + "?dir=" + encodeURIComponent(pathToFileURL(dir).href) }, s);
  for (let i = 0; i < 80 && !(await run(s, "document.readyState==='complete' && !!window.setup").catch(() => 0)); i++) await new Promise((r) => setTimeout(r, 150));
  info = await run(s, `(async()=>{const r=await setup(${JSON.stringify(durs)},${JSON.stringify(script)});const ff=[...document.fonts].filter(f=>/U\\+0+-0*FF/i.test(f.unicodeRange));await Promise.all(ff.map(f=>f.load().catch(()=>0)));await document.fonts.ready;if(!ff.length||ff.some(f=>f.status==='error')||!ff.some(f=>f.status==='loaded'))throw new Error('The fonts did not load (is the internet on?). Nothing was made, so no reel goes out in the wrong font.');await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));return r})()`); total = info.total; return s;
};
const shot = async (s, t) => { await run(s, `seek(${t.toFixed(4)});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))`); return Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 96, clip: { x: 0, y: 0, width: W, height: H, scale: 1 }, captureBeyondViewport: false }, s)).data, "base64"); };
try {
  if (slides) {   // a carousel: one 1080 x 1350 JPEG per slide
    const s = await open(); fs.mkdirSync(out, { recursive: true });
    for (let i = 0; i < info.slides; i++) { await shot(s, i); const b = await shot(s, i); const f = info.files?.[i] || { name: `slide-${i + 1}.jpg`, h: 1350 }; await sharp(b).extract({ left: 0, top: 0, width: 1080, height: f.h }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toFile(path.join(out, f.name)); }
    console.log(`${info.slides} slides in ${out}`);
  } else if (still) {
    const s = await open(), T = still.slice(8).split(",").map(Number), c = Math.min(6, T.length), ims = [];
    for (const t of T) ims.push({ input: await sharp(await shot(s, t)).resize(still.includes("full") ? 1080 : 360).toBuffer(), left: (ims.length % c) * 360, top: Math.floor(ims.length / c) * 640 });
    await sharp({ create: { width: 360 * c, height: 640 * Math.ceil(T.length / c), channels: 3, background: "#888" } }).composite(ims).jpeg({ quality: 88 }).toFile(script ? out.replace(/\.mp4$/, "-sheet.jpg") : path.join(dir, "sheet.jpg")); console.log(JSON.stringify(info));
  } else {
    const tabs = await Promise.all([1, 2, 3, 4].map(open)); fs.writeFileSync(path.join(dir, "events.json"), JSON.stringify(info));
    execFileSync("python", [path.join(here, "reel4-sound.py"), dir], { stdio: "inherit" });
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-", "-i", path.join(dir, "mix.wav"), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000", "-vf", "scale=in_range=pc:out_range=tv,noise=alls=4:allf=t,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-maxrate", "6M", "-bufsize", "12M", "-profile:v", "high", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "192k", "-t", (secs || total).toFixed(3), "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
    const n = Math.round((secs || total) * FPS), t0 = Date.now(), done = new Map(); let next = 0, wrote = 0, chain = Promise.resolve();
    const flush = () => (chain = chain.then(async () => { while (done.has(wrote)) { const b = done.get(wrote); done.delete(wrote++); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once("drain", r)); } }));
    await Promise.all(tabs.map(async (s) => { while (next < n) { const f = next++; if (f % 15 === 0) await postingFirst(); while (f - wrote > 40) await new Promise((r) => setTimeout(r, 20)); done.set(f, await shot(s, f / FPS)); flush(); if (f && f % 60 === 0) console.log(`frame ${f} of ${n}, ${Math.round((Date.now() - t0) / 1000)} s`); } }));
    await chain; ff.stdin.end(); await new Promise((r, j) => ff.on("close", (c) => (c ? j(new Error("ffmpeg " + c)) : r()))); console.log("done", out, total.toFixed(1), "s,", n, "frames");
  }
} finally { await send("Browser.close").catch(() => {}); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} process.exit(process.exitCode || 0); }, 800); }
