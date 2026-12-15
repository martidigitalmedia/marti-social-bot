"""Marti social bot: publishes the day's post from posts.json to Instagram and LinkedIn.

Runs on GitHub Actions (free). Uses only the official APIs and access tokens stored as
GitHub secrets; it never sees a password. Standard library only, so nothing to install.

  python bot/post.py check                 validate posts.json and images
  python bot/post.py dry [--date 2026-11-16]   show what would be posted that day (no network)
  python bot/post.py preview               open a GitHub issue showing tomorrow's post(s)
  python bot/post.py post                  publish everything due today
  python bot/post.py whoami                test the tokens (prints account names only)

Environment (GitHub secrets): IG_TOKEN, LINKEDIN_TOKEN, GITHUB_TOKEN (automatic in Actions).
Optional: IG_API_VERSION, LINKEDIN_VERSION, GITHUB_REPOSITORY, BOT_BRANCH.
"""
import argparse, datetime as dt, json, os, re, sys, time
import urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUEUE = ROOT / "posts.json"
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
REPO = os.environ.get("GITHUB_REPOSITORY", "martidigitalmedia/marti-social-bot")
BRANCH = os.environ.get("BOT_BRANCH", "main")
IG_VER = os.environ.get("IG_API_VERSION", "v22.0")
LI_VER = os.environ.get("LINKEDIN_VERSION", "202608")
CATCH_UP_DAYS = 2           # a post missed by a late run is still published up to 2 days later
STOP_LABEL = "stop"         # add this label to a preview issue to cancel that post


# ---------------------------------------------------------------- helpers
class ApiError(Exception):
    def __init__(self, status, body, url):
        super().__init__(f"HTTP {status} from {url.split('?')[0]}: {body[:400]}")
        self.status = status


def http(method, url, *, data=None, json_body=None, headers=None, raw=None):
    """Small urllib wrapper. Returns (status, headers, parsed JSON or text)."""
    headers = dict(headers or {})
    body = None
    if json_body is not None:
        body = json.dumps(json_body).encode(); headers["Content-Type"] = "application/json"
    elif data is not None:
        body = urllib.parse.urlencode(data).encode(); headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif raw is not None:
        body = raw
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            text = r.read().decode("utf-8", "replace")
            try:
                return r.status, r.headers, json.loads(text) if text else {}
            except json.JSONDecodeError:
                return r.status, r.headers, text
    except urllib.error.HTTPError as e:
        raise ApiError(e.code, e.read().decode("utf-8", "replace"), url) from None


def today_ist():
    return dt.datetime.now(IST).date()


def load():
    return json.loads(QUEUE.read_text("utf-8"))


def save(posts):
    QUEUE.write_text(json.dumps(posts, ensure_ascii=False, indent=1) + "\n", "utf-8")


def image_url(path):
    return f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/{path}"


def ig_caption(p):
    return p["caption"] + ("\n\n" + p["hashtags"] if p.get("hashtags") else "")


# ---------------------------------------------------------------- checks
def problems(p):
    out = []
    for k in ("id", "date", "platform", "caption"):
        if not p.get(k):
            out.append(f"missing {k}")
    if p.get("platform") not in ("instagram", "linkedin"):
        out.append("platform must be instagram or linkedin")
    try:
        dt.date.fromisoformat(p.get("date", ""))
    except ValueError:
        out.append("date must be YYYY-MM-DD")
    if re.search(r"\[[^\]]*\]", p.get("caption", "")):
        out.append("caption still has [brackets] to fill in")
    img = p.get("image")
    if img:
        if not (ROOT / img).exists():
            out.append(f"image file not found: {img}")
        if not img.lower().endswith((".jpg", ".jpeg")):
            out.append("image must be a .jpg (Instagram only accepts JPEG)")
    if p.get("platform") == "instagram":
        if not img:
            out.append("Instagram posts need an image")
        cap = ig_caption(p)
        if len(cap) > 2200:
            out.append(f"Instagram caption too long ({len(cap)}/2200)")
        if cap.count("#") > 30:
            out.append("more than 30 hashtags")
    if p.get("platform") == "linkedin" and len(p.get("caption", "")) > 2900:
        out.append("LinkedIn post too long")
    return out


def cmd_check(posts):
    bad = 0
    ids = set()
    for p in posts:
        errs = problems(p)
        if p.get("id") in ids:
            errs.append("duplicate id")
        ids.add(p.get("id"))
        if errs:
            bad += 1
            print(f"  ✗ {p.get('id')}: " + "; ".join(errs))
    upcoming = [p for p in posts if p["date"] >= today_ist().isoformat() and not p.get("posted")]
    last = max((p["date"] for p in posts), default="none")
    print(f"{len(posts)} posts, {bad} with problems. {len(upcoming)} still to publish; queue runs until {last}.")
    return bad == 0


# ---------------------------------------------------------------- Instagram
# Two kinds of token work:
#  - Instagram Login tokens (start with "IG"): graph.instagram.com, account found via /me
#  - Meta "Unified login" system-user tokens (start with "EAA", never expire): graph.facebook.com,
#    account given by IG_USER_ID (the Instagram account's ID shown in the Meta app dashboard)
IG_USER_ID = os.environ.get("IG_USER_ID", "17841453350675107")  # @marti_digitalmedia


def ig_base(token):
    host = "graph.instagram.com" if token.startswith("IG") else "graph.facebook.com"
    return f"https://{host}/{IG_VER}"


def ig_me(token):
    if token.startswith("IG"):
        _, _, me = http("GET", f"{ig_base(token)}/me?" + urllib.parse.urlencode({"fields": "user_id,username", "access_token": token}))
        return me
    _, _, me = http("GET", f"{ig_base(token)}/{IG_USER_ID}?" + urllib.parse.urlencode({"fields": "id,username", "access_token": token}))
    return {"user_id": me.get("id"), "username": me.get("username")}


def ig_publish(p, token):
    me = ig_me(token)
    uid = me.get("user_id") or me.get("id")
    _, _, c = http("POST", f"{ig_base(token)}/{uid}/media",
                   data={"image_url": image_url(p["image"]), "caption": ig_caption(p), "access_token": token})
    cid = c["id"]
    for _ in range(20):  # Instagram processes the image before it can be published
        _, _, s = http("GET", f"{ig_base(token)}/{cid}?" + urllib.parse.urlencode({"fields": "status_code", "access_token": token}))
        if s.get("status_code") == "FINISHED":
            break
        if s.get("status_code") == "ERROR":
            raise RuntimeError(f"Instagram could not process the image: {s}")
        time.sleep(5)
    _, _, r = http("POST", f"{ig_base(token)}/{uid}/media_publish", data={"creation_id": cid, "access_token": token})
    mid = r["id"]
    try:
        _, _, l = http("GET", f"{ig_base(token)}/{mid}?" + urllib.parse.urlencode({"fields": "permalink", "access_token": token}))
        return mid, l.get("permalink", "")
    except ApiError:
        return mid, ""


# ---------------------------------------------------------------- LinkedIn (Posts API, member profile)
LI_RESERVED = re.compile(r"([\\|{}@\[\]()<>#*_~])")


def li_text(p):
    """LinkedIn's 'little text' format: reserved characters must be escaped; hashtags use a template."""
    text = LI_RESERVED.sub(r"\\\1", p["caption"])
    tags = [t.lstrip("#") for t in (p.get("hashtags") or "").split() if t.startswith("#")]
    if tags:
        text += "\n\n" + " ".join("{hashtag|\\#|" + t + "}" for t in tags)
    return text


def li_headers(token):
    return {"Authorization": f"Bearer {token}", "LinkedIn-Version": LI_VER, "X-Restli-Protocol-Version": "2.0.0"}


def li_me(token):
    _, _, me = http("GET", "https://api.linkedin.com/v2/userinfo", headers={"Authorization": f"Bearer {token}"})
    return me


def li_publish(p, token):
    author = f"urn:li:person:{li_me(token)['sub']}"
    body = {
        "author": author,
        "commentary": li_text(p),
        "visibility": "PUBLIC",
        "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
        "lifecycleState": "PUBLISHED",
        "isReshareDisabledByAuthor": False,
    }
    if p.get("image"):
        _, _, init = http("POST", "https://api.linkedin.com/rest/images?action=initializeUpload",
                          headers=li_headers(token), json_body={"initializeUploadRequest": {"owner": author}})
        v = init["value"]
        http("PUT", v["uploadUrl"], raw=(ROOT / p["image"]).read_bytes(),
             headers={"Authorization": f"Bearer {token}", "Content-Type": "image/jpeg"})
        body["content"] = {"media": {"id": v["image"], "altText": p.get("theme", "Marti Digital Media post")}}
    _, h, _ = http("POST", "https://api.linkedin.com/rest/posts", headers=li_headers(token), json_body=body)
    urn = h.get("x-restli-id", "")
    return urn, f"https://www.linkedin.com/feed/update/{urn}/" if urn else ""


# ---------------------------------------------------------------- GitHub issues (previews and alerts)
def gh(method, path, body=None):
    tok = os.environ.get("GITHUB_TOKEN")
    if not tok:
        print(f"  (no GITHUB_TOKEN: would {method} {path})")
        return None
    _, _, r = http(method, f"https://api.github.com/repos/{REPO}{path}", json_body=body,
                   headers={"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"})
    return r


def preview_issue(p):
    """The open preview issue for a post, if any."""
    r = gh("GET", "/issues?state=open&labels=preview&per_page=50") or []
    return next((i for i in r if f"[{p['id']}]" in i["title"]), None)


def alert(title, body):
    r = gh("GET", "/issues?state=open&labels=bot-alert&per_page=50") or []
    if any(i["title"] == title for i in r):
        return
    gh("POST", "/issues", {"title": title, "body": body, "labels": ["bot-alert"]})


def cmd_preview(posts):
    tomorrow = (today_ist() + dt.timedelta(days=1)).isoformat()
    due = [p for p in posts if p["date"] == tomorrow and not p.get("posted")]
    if due:
        try:  # create the 'stop' label once; GitHub answers 422 when it already exists
            gh("POST", "/labels", {"name": STOP_LABEL, "color": "d73a4a", "description": "Cancel this post"})
        except ApiError:
            pass
    for p in due:
        if preview_issue(p):
            continue
        img = f"![post image]({image_url(p['image'])})\n\n" if p.get("image") else ""
        cap = ig_caption(p) if p["platform"] == "instagram" else p["caption"] + "\n\n" + (p.get("hashtags") or "")
        body = (f"**Goes live on {p['platform'].title()} tomorrow ({p['date']}) at about 9 AM IST.**\n\n"
                f"Nothing to do if it looks right. To cancel it, add the label **`{STOP_LABEL}`** to this issue.\n\n"
                f"---\n\n{img}{cap}")
        gh("POST", "/issues", {"title": f"Tomorrow on {p['platform'].title()}: {p.get('theme', '')} [{p['id']}]",
                               "body": body, "labels": ["preview"]})
        print(f"  preview opened for {p['id']}")
    if not due:
        print("  nothing scheduled for tomorrow")
    upcoming = [p for p in posts if p["date"] > tomorrow]
    if len(upcoming) < 3:
        alert("Content queue is running low",
              "Fewer than 3 posts are scheduled after tomorrow. The weekly AI writer should add more on Sunday; "
              "check that the Claude scheduled task is on and your PC was awake.")


# ---------------------------------------------------------------- publish
def due_posts(posts, day):
    lo = (day - dt.timedelta(days=CATCH_UP_DAYS)).isoformat()
    return [p for p in posts if lo <= p["date"] <= day.isoformat() and not p.get("posted") and not p.get("skipped")]


def cmd_post(posts, day):
    tokens = {"instagram": os.environ.get("IG_TOKEN"), "linkedin": os.environ.get("LINKEDIN_TOKEN")}
    failed = 0
    for p in due_posts(posts, day):
        errs = problems(p)
        if errs:
            p["error"] = "; ".join(errs); failed += 1
            alert(f"Post {p['id']} was not published", f"Problems: {p['error']}. Fix posts.json and it will go out on the next run.")
            continue
        issue = preview_issue(p)
        if issue and any(l["name"] == STOP_LABEL for l in issue.get("labels", [])):
            p["skipped"] = dt.datetime.now(IST).isoformat(timespec="minutes")
            gh("PATCH", f"/issues/{issue['number']}", {"state": "closed"})
            print(f"  {p['id']}: skipped (stop label)")
            continue
        token = tokens[p["platform"]]
        if not token:
            print(f"  {p['id']}: no {p['platform']} token yet, waiting")
            continue
        try:
            pid, link = (ig_publish if p["platform"] == "instagram" else li_publish)(p, token)
            p["posted"] = {"at": dt.datetime.now(IST).isoformat(timespec="minutes"), "id": pid, "link": link}
            p.pop("error", None)
            print(f"  {p['id']}: published {link or pid}")
            if issue:
                gh("POST", f"/issues/{issue['number']}/comments", {"body": f"Published ✅ {link}"})
                gh("PATCH", f"/issues/{issue['number']}", {"state": "closed"})
        except Exception as e:  # keep going with the other platform
            failed += 1
            p["error"] = str(e)[:500]
            print(f"  {p['id']}: FAILED {e}")
            if isinstance(e, ApiError) and e.status in (401, 403):
                alert(f"Reconnect {p['platform'].title()}",
                      f"{p['platform'].title()} rejected the access token (it may have expired). "
                      "Follow 'Reconnect a platform' in SETUP.md. The post will go out on the next run after that.")
            else:
                alert(f"Post {p['id']} failed", f"```\n{str(e)[:1500]}\n```\nThe bot will retry on the next run.")
        save(posts)
    return failed == 0


def cmd_whoami():
    if os.environ.get("IG_TOKEN"):
        try:
            print("Instagram:", "@" + ig_me(os.environ["IG_TOKEN"]).get("username", "?"))
        except ApiError as e:
            print("Instagram: token problem:", e)
    else:
        print("Instagram: no IG_TOKEN set")
    if os.environ.get("LINKEDIN_TOKEN"):
        try:
            print("LinkedIn:", li_me(os.environ["LINKEDIN_TOKEN"]).get("name", "?"))
        except ApiError as e:
            print("LinkedIn: token problem:", e)
    else:
        print("LinkedIn: no LINKEDIN_TOKEN set")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["check", "dry", "preview", "post", "whoami"])
    ap.add_argument("--date", help="pretend today is YYYY-MM-DD (dry runs)")
    a = ap.parse_args()
    posts = load()
    day = dt.date.fromisoformat(a.date) if a.date else today_ist()
    if a.mode == "check":
        sys.exit(0 if cmd_check(posts) else 1)
    if a.mode == "dry":
        due = due_posts(posts, day)
        print(f"Due on {day}: {len(due)}")
        for p in due:
            print(f"\n=== {p['id']} → {p['platform']} | image: {p.get('image') or 'none'}")
            print("problems: " + ("; ".join(problems(p)) or "none"))
            print(ig_caption(p) if p["platform"] == "instagram" else li_text(p))
        return
    if a.mode == "whoami":
        return cmd_whoami()
    if a.mode == "preview":
        return cmd_preview(posts)
    if a.mode == "post":
        sys.exit(0 if cmd_post(posts, day) else 1)


if __name__ == "__main__":
    main()
