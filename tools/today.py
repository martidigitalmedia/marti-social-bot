"""Lists what was made or changed on a day, project by project, so that day's reel shows real new work. Reads only.
  python tools/today.py [YYYY-MM-DD]"""
import datetime as dt, os, sys, time
from collections import defaultdict
P = os.path.expanduser("~/maruthi projects")
ROOTS = [P, os.path.expanduser("~/Desktop/Mart digital media new website"), os.path.expanduser("~/MartiStudio/out")]
SKIP = {"node_modules", ".git", ".next", ".venv", "venv", "dist", "build", "__pycache__", "archive", "sellbird", "media", "Marti-Backup-2026-11-09", "previous-version", "previous-version-2", "previous-version-3", "previous-version-4"}
KIND = {".html": "pages", ".tsx": "pages", ".css": "design", ".js": "features", ".mjs": "features", ".jpg": "pictures", ".png": "pictures", ".webp": "pictures", ".mp4": "videos", ".pdf": "PDFs"}
day = dt.date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else dt.date.today()
a = time.mktime(day.timetuple()); b = a + 86400; found = defaultdict(lambda: defaultdict(list)); t0 = time.time()
def walk(d, name, depth=0):
    if time.time() - t0 > 45: return
    try: items = list(os.scandir(d))
    except OSError: return
    for e in items:
        if e.is_dir(follow_symlinks=False):
            if e.name not in SKIP: walk(e.path, name or e.name, depth + 1)
        elif os.path.splitext(e.name)[1].lower() in KIND and a <= e.stat().st_mtime < b:
            found[name or os.path.basename(d)][KIND[os.path.splitext(e.name)[1].lower()]].append(e.name)
for r in ROOTS: walk(r, "" if r == P else os.path.basename(r) if "Desktop" in r else "Reels and posters")
print("Work done on", day.strftime("%d %b %Y"))
for n, k in sorted(found.items(), key=lambda x: -sum(map(len, x[1].values()))):
    print(f"- {n}: " + ", ".join(f"{len(v)} {t} ({', '.join(v[:3])}{'...' if len(v) > 3 else ''})" for t, v in k.items()))
if not found: print("- nothing new; use an older project or a seller tip instead")
