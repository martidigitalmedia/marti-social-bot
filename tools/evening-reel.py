"""Puts a new video into an evening (6:45 PM) reel that is already in the queue. Its caption stays; it gains the line that Mira is an AI presenter.
  python tools/evening-reel.py <post id, e.g. 2027-01-01-ig> <video.mp4>              only checks
  add --approved                                                                      after the founder's yes
The evening reel of an entry goes out on the day AFTER its date."""
import datetime as dt, json, shutil, subprocess, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; i, vid = [a for a in sys.argv[1:] if not a.startswith("--")]; ok = "--approved" in sys.argv
Q = R / "posts.json"; posts = json.loads(Q.read_text("utf-8")); p = next(x for x in posts if x["id"] == i); bad = []; done = p.get("done", {})
info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", vid], capture_output=True, text=True).stdout)
v = next(s for s in info["streams"] if s["codec_type"] == "video"); sec = float(info["format"]["duration"])
if any(k in done for k in ("reel", "fb_reel", "li_video")): bad.append("this reel is already published")
out_at = dt.datetime.combine(dt.date.fromisoformat(p["date"]) + dt.timedelta(1), dt.time(18, 45))
if out_at < dt.datetime.now() + dt.timedelta(minutes=30): bad.append("that time is too close or already past")
if (v["width"], v["height"]) != (1080, 1920): bad.append("not 1080x1920")
if not any(s["codec_type"] == "audio" for s in info["streams"]): bad.append("no sound")
if not 12 <= sec <= 60: bad.append(f"{sec:.0f} seconds long")
print(f"{i} goes out {out_at:%d %b %H:%M}: {sec:.0f} s"); [print("  STOP:", b) for b in bad]
if bad: sys.exit(1)
if not ok: print("  Ready. Nothing changed."); sys.exit(0)
out = R / p["media"]["reel"]; tmp = out.with_suffix(".new.mp4"); log = str(out.parent / "pass"); kb = min(5200, int(18.2e6 * 8 / 1000 / sec - 200))
for n in (1, 2): subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", vid, "-c:v", "libx264", "-preset", "slow", "-b:v", f"{kb}k", "-maxrate", f"{int(kb * 1.5)}k", "-bufsize", f"{kb * 2}k", "-pass", str(n), "-passlogfile", log, "-pix_fmt", "yuv420p", *(["-an", "-f", "null", "-"] if n == 1 else ["-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(tmp)])], check=True)
[f.unlink() for f in out.parent.glob("pass*")]
if tmp.stat().st_size > 19_000_000: tmp.unlink(); sys.exit("still over 19 MB, nothing changed")
shutil.move(tmp, out); p.update(ai_voice=True, presenter=True, reel_style="mira"); p.pop("reel_script", None)
Q.write_text(json.dumps(posts, ensure_ascii=False, indent=1) + "\n", "utf-8"); print("  In the queue. Now run: python bot/post.py check, then commit and push.")
