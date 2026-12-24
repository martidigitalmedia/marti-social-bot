"""Backup trigger: if GitHub's scheduler is late, ask it for a run. Free, no tokens, no AI.

Windows Task Scheduler runs this every 10 minutes while the PC is on (task "Marti posting backup").
It reads the live queue from GitHub. When a posting time is up to 25 minutes away and no run is ready for it, it
starts one early; that run waits on GitHub and posts on the minute (24 Dec: 7 AM went out at 7:11). If a post is more than 5 minutes late it pushes an empty commit to the
branch tick-post, which starts the posting bot; if the AUDIT replier has not run for 35 minutes, tick-leads does
the same for it. It never publishes anything itself, and it never touches the main branch or the working files.

  python tools/tick.py          one check (what the scheduled task runs)
  python tools/tick.py --dry    show what it would do, change nothing
"""
import datetime as dt, json, os, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCAL = ROOT / ".tick"               # gitignored: state and log
LATE_MIN, AGAIN_MIN, LEADS_MIN, EARLY_MIN = 5, 25, 35, 25
API = "https://api.github.com/repos/martidigitalmedia/marti-social-bot"
ENV = dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never")   # never pop up a sign-in window
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def git(*a):
    p = subprocess.Popen(["git", "-C", str(ROOT), *a], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         env=ENV, creationflags=NO_WINDOW)
    try:
        out, err = p.communicate(timeout=150)
    except subprocess.TimeoutExpired:   # stop git and the helpers it started, or they would hang around for good
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True, creationflags=NO_WINDOW)
        raise RuntimeError(f"git {a[0]} took too long")
    if p.returncode:
        raise RuntimeError(f"git {a[0]}: {err.decode('utf-8', 'replace').strip()[:300]}")
    return out.decode("utf-8").strip()


def log(msg):
    LOCAL.mkdir(exist_ok=True)
    f = LOCAL / "tick.log"
    old = f.read_text(encoding="utf-8").splitlines()[-400:] if f.exists() else []
    f.write_text("\n".join(old + [f"{dt.datetime.now():%Y-%m-%d %H:%M} {msg}"]) + "\n", encoding="utf-8")
    if sys.stdout:
        print(msg)


def late_jobs(posts, now):
    os.environ.setdefault("FB_PAGE_TOKEN", "present")    # only tells the bot's rules that these channels are on
    os.environ.setdefault("LINKEDIN_TOKEN", "present")
    sys.path.insert(0, str(ROOT / "bot"))
    import post
    cut = now - dt.timedelta(minutes=LATE_MIN)
    jobs = [(p, k) for p, k in post.due_jobs(posts, cut)]
    if post.li_recent(posts, now):   # the bot is keeping LinkedIn posts 90 minutes apart on purpose
        jobs = [(p, k) for p, k in jobs if not (k.startswith("li_") or p.get("platform") == "linkedin")]
    return [f"{p['id']}/{k}" for p, k in jobs]


def coming_up(posts, now):
    """Minutes to the next posting time that has something to publish, if it is close; else 0. Never early: the run waits."""
    import post   # late_jobs has already set it up
    return post.wait_seconds(posts, now, EARLY_MIN) / 60


def get(url):
    err = None
    for _ in range(3):   # a slow or busy PC must not make a check fail at the first try
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "marti-tick"}), timeout=45))
        except Exception as e:
            err = e
    raise err


def live_queue():
    """Two small web requests instead of a git fetch, which timed out whenever the PC was busy (22 Dec)."""
    sha = get(f"{API}/commits/main")["sha"]
    return get(f"https://raw.githubusercontent.com/martidigitalmedia/marti-social-bot/{sha}/posts.json")


def last_run_age(workflow):
    runs = get(f"{API}/actions/workflows/{workflow}/runs?per_page=1")["workflow_runs"]
    if not runs:
        return 1e9
    t = dt.datetime.fromisoformat(runs[0]["created_at"].replace("Z", "+00:00"))
    return (dt.datetime.now(dt.timezone.utc) - t).total_seconds() / 60


def tick(branch, why):
    c = git("commit-tree", "origin/main^{tree}", "-p", "origin/main", "-m", f"tick: {why[:150]}")
    git("push", "--quiet", "--force", "origin", f"{c}:refs/heads/{branch}")


def main():
    dry = "--dry" in sys.argv
    posts = live_queue()
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30)))
    late = late_jobs(posts, now)
    if late:
        age = last_run_age("post.yml")
        if age < AGAIN_MIN:
            log(f"late: {', '.join(late)}; a run started {age:.0f} min ago, waiting")
        else:
            if not dry:
                tick("tick-post", ", ".join(late))
            log(f"{'would start' if dry else 'started'} the posting bot for {', '.join(late)}")
    elif (left := coming_up(posts, now)) and (age := last_run_age("post.yml")) >= AGAIN_MIN:
        if not dry:
            tick("tick-post", f"posting time in {left:.0f} min")
        log(f"{'would start' if dry else 'started'} the posting bot early: posting time in {left:.0f} min")
    elif dry:
        log("nothing late")
    age = last_run_age("leads.yml")
    if age > LEADS_MIN:
        if not dry:
            tick("tick-leads", f"last run {age:.0f} min ago")
        log(f"{'would start' if dry else 'started'} the replier (last run {age:.0f} min ago)")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:   # offline, asleep mid-run...: the next check in 10 minutes tries again
        log(f"skipped: {str(e)[:300]}")
