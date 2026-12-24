"""Checks a v4 reel against REEL-STANDARD.md, so a weak or unsafe reel never reaches the queue.
  python tools/check-reel.py reel-scripts/v4/<id>.json [reel.mp4]      exit code 0 = passes"""
import json, re, subprocess, sys
from pathlib import Path
VIS = {"search": "query", "reviews": "items", "title": "after", "list": "items", "chat": "items", "bill": "total", "compare": "items", "tiles": "note", "big": "big", "bars": "items", "year": "to"}
MADE_UP = ("search", "reviews", "title", "chat", "bill", "compare", "tiles", "bars")   # invented on screen, so they must say "Example"
BAD = r"guarantee|double your sales|100%|no\.? ?1 agency|best agency|only \d+ (slots|seats)|limited (slots|seats)|\bBMW\b|\[|\]|testimonial|our clients? (made|earned|grew)"


def texts(x):
    """Every word in a scene, without the JSON punctuation."""
    return [x] if isinstance(x, str) else [t for v in (x.values() if isinstance(x, dict) else x) for t in texts(v)] if isinstance(x, (dict, list)) else []


def check(s):
    e, sc = [], s.get("scenes", [])
    if len(sc) < 4 or len(sc) > 6: e.append("use 4 to 6 scenes: hook, 2 to 4 steps, follow")
    if not sc or sc[0].get("type") != "hook": e.append("scene 1 must be the hook")
    if not sc or sc[-1].get("type") != "cta": e.append("the last scene must be the follow card")
    for i, x in enumerate(sc, 1):
        n = f"scene {i}"; say, ln = x.get("say", ""), x.get("lines", [])
        if not say or not ln: e.append(f"{n}: needs both 'say' and 'lines'"); continue
        if len(say.split()) > (11 if i == 1 else 16): e.append(f"{n}: spoken line is too long ({len(say.split())} words)")
        if len(ln) > 3: e.append(f"{n}: 3 lines of text at most")
        for l in ln:
            if len(l.strip("*")) > 20: e.append(f"{n}: '{l}' is too long for a phone (20 characters at most)")
        if sum(l.startswith("*") for l in ln) != 1: e.append(f"{n}: exactly one *accent* line")
        if x.get("type") != "cta":
            v = x.get("visual")
            if v not in VIS: e.append(f"{n}: visual must be one of {', '.join(VIS)}")
            elif not x.get(VIS[v]): e.append(f"{n}: visual '{v}' needs '{VIS[v]}'")
            if (x.get("type") == "step" or v not in ("search",)) and v in MADE_UP and not re.match("example", x.get("note", ""), re.I): e.append(f"{n}: made-up {v} must carry a note starting with 'Example'")
        m = re.search(BAD, " ".join(texts(x)), re.I)
        if m: e.append(f"{n}: not allowed: '{m.group(0)}'")
    if sc and "follow" not in sc[-1].get("say", "").lower(): e.append("the last line must ask people to follow")
    return e


def check_video(f):
    e = []; p = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration,size:stream=codec_name,width,height", "-of", "json", f], capture_output=True, text=True).stdout or "{}")
    if not p.get("format"): return ["the video cannot be opened"]
    d, mb, v = float(p["format"]["duration"]), int(p["format"]["size"]) / 1e6, p["streams"][0]
    if not 12 <= d <= 32: e.append(f"{d:.0f} s long: keep it 12 to 32 s")
    if mb > 19: e.append(f"{mb:.0f} MB: must stay under 20 MB")
    if (v.get("width"), v.get("height")) != (1080, 1920): e.append("must be 1080 x 1920")
    if not any(s["codec_name"] == "aac" for s in p["streams"]): e.append("no sound")
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", f, "-af", "ebur128", "-vf", "blackdetect=d=0.5:pix_th=0.05", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", r)[-1])
    if not -16 <= lufs <= -12: e.append(f"loudness {lufs} LUFS: should be about -14")
    if "black_start" in r: e.append("has a black screen longer than half a second")
    return e


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    errs = check(json.loads(Path(sys.argv[1]).read_text("utf-8"))) + (check_video(sys.argv[2]) if len(sys.argv) > 2 else [])
    print("\n".join("- " + x for x in errs) or "passes the reel standard"); sys.exit(bool(errs))
