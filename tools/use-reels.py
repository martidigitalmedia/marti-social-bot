"""Puts finished v4 reels into the queue, but only the ones that pass the checker and aren't published yet.
  python tools/use-reels.py <folder with <id>.mp4> <id> [<id> ...]      add --dry to only look"""
import json, shutil, subprocess, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; dry = "--dry" in sys.argv; src, *ids = [a for a in sys.argv[1:] if a != "--dry"]
Q = R / "posts.json"; posts = json.loads(Q.read_text("utf-8")); by = {p["id"]: p for p in posts}; bad = 0
for i in ids:
    p, v, s = by.get(i), R / src / f"{i}.mp4", f"reel-scripts/v4/{i}.json"
    why = "not in the queue" if not p else "its reel is already published" if (p.get("done") or {}).get("reel") else "no video" if not v.exists() else ""
    if not why:
        r = subprocess.run([sys.executable, "tools/check-reel.py", s, str(v)], cwd=R, capture_output=True, text=True, encoding="utf-8")
        why = "" if r.returncode == 0 else (r.stdout + r.stderr).strip()[-300:]
    if not why and v.stat().st_size > 19_000_000: why = "over 19 MB"
    if why: bad += 1; print(f"SKIPPED {i}: {why}"); continue
    print(f"ok {i} ({v.stat().st_size / 1e6:.1f} MB)")
    if not dry:
        shutil.copy2(v, R / f"media/{i}/reel.mp4"); p["media"]["reel"] = f"media/{i}/reel.mp4"; p.update(ai_voice=True, reel_style="v4", reel_script=s)
if not dry: Q.write_text(json.dumps(posts, ensure_ascii=False, indent=1) + "\n", "utf-8")
sys.exit(1 if bad else 0)
