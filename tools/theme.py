"""The 7 AM carousel and the stories of a queued post, in the advert-reel theme. Same words, new look.
  python tools/theme.py --try 2027-01-01-ig [...]      preview in samples/theme/<id>/
  python tools/theme.py 2027-01-01-ig [...]            replaces the pictures in media/<id>/ that are not published yet
Needs reel-pages/mira (Mira's cut-outs, kept on this PC only) and internet for the fonts."""
import concurrent.futures, datetime as dt, json, shutil, subprocess, sys, tempfile
from pathlib import Path
R = Path(__file__).resolve().parent.parent; sys.stdout.reconfigure(encoding="utf-8")
Q = R / "posts.json"; posts = json.loads(Q.read_text("utf-8")); preview = "--try" in sys.argv; ORDER = "qkrisqhrp"
def make(i):
    p = next(x for x in posts if x["id"] == i); c = p["card"]; done = p.get("done", {}); st = p["media"].get("stories", {})
    n = (dt.date.fromisoformat(p["date"]) - dt.date(2026, 12, 31)).days; look = p.get("look") or ORDER[n % 9]; out = R / (f"samples/theme/{i}" if preview else f"media/{i}")
    items = ([{"tag": "The formula", "text": c["box"], "accent": 1}] if c.get("box") else []) + c["items"]; d = {"look": look, "seq": [k for k in "siqkhrpj" if k != look]}
    hook = p.get("cover")
    if not hook:
        f = R / f"reel-scripts/v4/{i}.json"; hook = json.loads(f.read_text("utf-8"))["scenes"][0]["lines"] if f.exists() else [c["title"]]
    if not p.get("posted"): d["slides"] = {"kicker": c["kicker"].capitalize(), "title": c["title"], "items": items, "cover": hook}
    left = [k for k in st if not (done.get("story_" + k) and k != "newpost") and not (k in ("newpost", "teaser") and p.get("posted"))]; S = {}
    if "teaser" in left:
        num = 0; T = []
        for x in items:
            bad = x["tag"].upper() in ("MYTH", "✕"); num += 0 if x.get("accent") else 1
            T.append({"text": x["text"], "bad": bad, "badge": "=" if x.get("accent") else "✕" if bad else "✓" if x["tag"].upper() in ("FACT", "✓") else str(num)})
        S["teaser"] = {"title": c["title"], "items": T, "ask": f"Can you guess <i>#{len(T)}?</i>" if items[-1]["tag"].isdigit() else "Find out <i>tomorrow.</i>"}
    if p.get("story_quiz") and ("quiz" in left or "answer" in left): S["quiz"] = p["story_quiz"]
    if "cta" in left: S["cta"] = 1
    tmp = Path(tempfile.mkdtemp())
    def draw(d):
        f = tmp / "in.json"; f.write_text(json.dumps(d, ensure_ascii=False), "utf-8"); return subprocess.run(["node", "tools/reel4.mjs", "reel-pages/theme.html", str(f), str(tmp / "o"), "--slides"], cwd=R, capture_output=True, text=True, check=True)
    draw({**d, "stories": S})
    if "newpost" in left: draw({"look": look, "seq": d["seq"], "stories": {"newpost": (tmp / "o/slide-1.jpg").as_uri()}})
    out.mkdir(parents=True, exist_ok=True); new = sorted(x.name for x in (tmp / "o").glob("*.jpg")); slides = [x for x in new if x.startswith("slide")]
    if "slides" in d:
        if len(slides) != len(items) + 2 or len(slides) > 10: sys.exit(f"{i}: wrong number of slides, nothing changed")
        for old in out.glob("slide-*.jpg"): old.unlink()
    for x in new:
        if x.startswith("slide") or x[6:-4] in left: shutil.copy(tmp / "o" / x, out / x)
    print(i, "look", look, "|", len(slides), "slides | stories:", ", ".join(left)); shutil.rmtree(tmp)
    if not preview and "slides" in d: p["media"]["slides"] = [f"media/{i}/slide-{k + 1}.jpg" for k in range(len(slides))]; p["image"] = p["media"]["slides"][0]; p["look"] = look
with concurrent.futures.ThreadPoolExecutor(3) as ex: list(ex.map(make, [a for a in sys.argv[1:] if not a.startswith("--")]))
if not preview: Q.write_text(json.dumps(posts, ensure_ascii=False, indent=1) + "\n", "utf-8")
