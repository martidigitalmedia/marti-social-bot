"""Queues one approved day reel on Instagram, Facebook and LinkedIn together, at its own time (6 AM unless --time=HH:MM).
  python tools/day-reel.py <day YYYY-MM-DD> <video.mp4> <caption.txt> [--time=06:00]     only checks, changes nothing
  add --approved                                                                     after the founder says yes to THIS reel
caption.txt: first line = title for LinkedIn, then an empty line, then the caption used word for word on all three platforms.
A client's work also needs the client's yes: the caption file must then have a line  client-ok: <who said yes, when>  (it is not published)."""
import datetime as dt, json, re, shutil, subprocess, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; ok = "--approved" in sys.argv; day, vid, cap = [a for a in sys.argv[1:] if not a.startswith("--")]
Q = R / "posts.json"; posts = json.loads(Q.read_text("utf-8")); T = next((a[7:] for a in sys.argv if a.startswith("--time=")), "06:00"); i = f"{day}-day" + ("" if T == "06:00" else "-" + T.replace(":", ""))
p = next((x for x in posts if x["id"] == i), None); bad = []
raw = Path(cap).read_text("utf-8").strip(); needs = re.search(r"(?m)^client-work: (.+)$", raw); yes = re.search(r"(?m)^client-ok: (.+)$", raw)
title, text = re.sub(r"(?m)^client-(work|ok): .*\n?", "", raw).strip().split("\n\n", 1); text = text.strip()
info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", vid], capture_output=True, text=True).stdout)
v = next(s for s in info["streams"] if s["codec_type"] == "video"); sec = float(info["format"]["duration"])
if p and p.get("done"): bad.append("that day reel is already published")
if dt.datetime.fromisoformat(f"{day}T{T}") < dt.datetime.now() + dt.timedelta(minutes=20): bad.append("that time is too close or already past")
if (v["width"], v["height"]) != (1080, 1920): bad.append("not 1080x1920")
if not any(s["codec_type"] == "audio" for s in info["streams"]): bad.append("no sound")
if not 12 <= sec <= 60: bad.append(f"{sec:.0f} seconds long")
if len(text) > 2000 or "[" in text or len(title) > 100: bad.append("caption too long or has brackets")
if len(re.findall(r"#\w+", text)) > 5: bad.append("more than 5 hashtags")
if "AI presenter" not in text: bad.append("the caption must say Mira is an AI presenter")
if needs and not yes: bad.append(f"shows {needs[1]}: their yes is not recorded yet")
now = dt.datetime.now()
if ok and any(abs((now - now.replace(hour=h, minute=m, second=0)).total_seconds()) < 2100 for h, m in ((6, 0), (7, 0), (9, 0), (12, 30), (16, 30), (18, 45))): bad.append("too close to a posting time, try again in half an hour")
print(f"{day} {T}  {title}\n{sec:.0f} s, {Path(vid).stat().st_size / 1e6:.0f} MB, slot {i}"); [print("  STOP:", b) for b in bad]
if bad: sys.exit(1)
if not ok: print("  Ready. Nothing changed. Add --approved after the founder's yes."); sys.exit(0)
out = R / f"media/{i}/reel.mp4"; tmp = out.with_suffix(".new.mp4"); out.parent.mkdir(exist_ok=True); kb = min(5200, int(18.2e6 * 8 / 1000 / sec - 200))
for n in (1, 2): subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", vid, "-c:v", "libx264", "-preset", "slow", "-b:v", f"{kb}k", "-maxrate", f"{int(kb * 1.5)}k", "-bufsize", f"{kb * 2}k", "-pass", str(n), "-passlogfile", str(R / "media" / "pass"), "-pix_fmt", "yuv420p", *(["-an", "-f", "null", "-"] if n == 1 else ["-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(tmp)])], check=True)
[f.unlink() for f in (R / "media").glob("pass*")]
if tmp.stat().st_size > 19_000_000: tmp.unlink(); sys.exit("still over 19 MB, nothing changed")
shutil.move(tmp, out); new = dict(id=i, date=day, platform="instagram", reel_only=True, time=T, theme=title, caption=text, ai_voice=True, reel_style="day", reel_title=title, reel_text=text, media={"reel": f"media/{i}/reel.mp4"})
posts = [x for x in posts if x["id"] != i] + [new]
Q.write_text(json.dumps(posts, ensure_ascii=False, indent=1) + "\n", "utf-8"); print("  In the queue. Now run: python bot/post.py check, then commit and push.")
