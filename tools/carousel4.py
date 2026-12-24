"""Makes the v4 carousel slides for one or more posts (the founder-reel look).
  python tools/carousel4.py 2026-12-27-ig [...]        new slides in media/<id>/, and posts.json updated
  python tools/carousel4.py --try 2026-12-27-ig        only a preview in samples/v4/car/<id>/
The cover uses the hook of reel-scripts/v4/<id>.json; the slides come from the post's own card."""
import json, subprocess, sys, tempfile
from pathlib import Path
R = Path(__file__).resolve().parent.parent; sys.stdout.reconfigure(encoding="utf-8")
Q = R / "posts.json"; posts = json.loads(Q.read_text("utf-8")); preview = "--try" in sys.argv
for i in [a for a in sys.argv[1:] if not a.startswith("--")]:
    p = next(x for x in posts if x["id"] == i); c = p["card"]
    if p.get("posted"): sys.exit(f"{i} is already published")
    hook = p.get("cover") or json.loads((R / f"reel-scripts/v4/{i}.json").read_text("utf-8"))["scenes"][0]["lines"]   # "cover" in the post wins
    d = {"kicker": c["kicker"].capitalize(), "title": c["title"], "items": c["items"], "box": c.get("box"), "cover": hook}
    f = Path(tempfile.gettempdir()) / f"marti-car-{i}.json"; f.write_text(json.dumps(d, ensure_ascii=False), "utf-8")
    out = R / (f"samples/v4/car/{i}" if preview else f"media/{i}")
    if out.exists():
        for old in out.glob("slide-*.jpg"): old.unlink()
    print(i, subprocess.run(["node", "tools/reel4.mjs", "reel-pages/carousel.html", str(f), str(out), "--slides"], cwd=R, capture_output=True, text=True, check=True).stdout.strip())
    n = len(list(out.glob("slide-*.jpg")))
    if not 2 <= n <= 10: sys.exit(f"{i}: a carousel needs 2 to 10 slides, got {n}")
    if not preview:
        p["media"]["slides"] = [f"media/{i}/slide-{k + 1}.jpg" for k in range(n)]; p["image"] = p["media"]["slides"][0]
if not preview: Q.write_text(json.dumps(posts, ensure_ascii=False, indent=1) + "\n", "utf-8")
