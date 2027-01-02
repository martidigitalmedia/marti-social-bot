"""Marti social bot: publishes the day's post from posts.json to Instagram, Facebook and LinkedIn.

Runs on GitHub Actions (free). Uses only the official APIs and access tokens stored as
GitHub secrets; it never sees a password. Standard library only, so nothing to install.

  python bot/post.py check                 validate posts.json and images
  python bot/post.py dry [--date 2026-11-16]   show what would be posted that day (no network)
  python bot/post.py preview               open a GitHub issue showing tomorrow's post(s)
  python bot/post.py post                  publish everything due now (7 AM and 6:45 PM IST slots; LinkedIn 9 AM)
  python bot/post.py report                collect Instagram insights and post the style-test report
  python bot/post.py whoami                test the tokens (prints account names only)

Instagram posts that have "media" (built by tools/build.cjs) are published as:
  evening before 6:45 PM: teaser story · day 7 AM: carousel + "new post" story · day 6:45 PM: myth-or-fact story
  next day 7 AM: quiz answer story · next day 6:45 PM: reel + free-audit story
So once posts run daily there are two feed posts a day: a new carousel early morning (7 AM, founder's pick:
people check their phone first thing) and a reel in the evening (6:45 PM, after work).
LinkedIn posts go out at 9 AM on weekdays, when professionals read LinkedIn.
With FB_PAGE_TOKEN set, every Instagram carousel/image and reel also goes to the Facebook Page
at the same slot, with the "new post" (7 AM) and free-audit (6:45 PM) stories as Page stories.
With LINKEDIN_TOKEN set, each carousel also goes to LinkedIn as a multi-image post at 12:30 PM (from 22 Dec 2026)
and each reel as a video at 6:45 PM (from 21 Dec 2026), at least 90 minutes apart.
Page stories and LinkedIn videos are extras: a failure is retried quietly (3 tries) and never turns a run red.

Environment (GitHub secrets): IG_TOKEN, LINKEDIN_TOKEN, FB_PAGE_TOKEN (optional), GITHUB_TOKEN (automatic in Actions).
Modes: check, dry, preview, post, report, whoami, leads (AUDIT comments; AUDIT_REPLIES=live to auto-answer).
Optional: IG_API_VERSION, LINKEDIN_VERSION, GITHUB_REPOSITORY, BOT_BRANCH.
LinkedIn company Page through Buffer: BUFFER_API_KEY (secret) + LINKEDIN_VIA_BUFFER=1 (variable), and optionally
BUFFER_CHANNEL_ID (variable). Without both, LinkedIn posts go out exactly as before. See "LinkedIn company Page" in SETUP.md.
"""
import argparse, base64, datetime as dt, hashlib, json, os, re, sys, time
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
SLOTS = {"am": (7, 0), "pm": (18, 45), "li": (9, 0), "noon": (12, 30)}  # IST. GitHub sometimes starts scheduled runs early, so
                            # the bot never publishes before the slot; later runs the same day pick it up.
STORY_WINDOW_H = 14         # a story missed by more than this many hours is dropped (it would be stale)
SHA = os.environ.get("GITHUB_SHA") or BRANCH
STATS = ROOT / "stats.json"
TEST_START = dt.date(2026, 12, 14)   # style test: weeks alternate classic (navy+gold) / topic colours
TEST_DECIDE = dt.date(2027, 1, 17)
STOP_LABEL = "stop"         # add this label to a preview issue to cancel that post


# ---------------------------------------------------------------- helpers
class ApiError(Exception):
    def __init__(self, status, body, url):
        super().__init__(f"HTTP {status} from {url.split('?')[0]}: {body[:400]}")
        self.status = status


class ProcessingError(ApiError):
    """Instagram accepted the upload but failed while processing it (e.g. 2207076). Usually a one-off on
    Meta's side or a slow first fetch from the CDN, so it counts as an API error the publish loop can retry."""
    def __init__(self, message):
        Exception.__init__(self, message)
        self.status = 0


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


def media_url(path):
    """Public URL Instagram downloads from. jsDelivr serves repo files with the right type (video/mp4),
    and pinning the commit means a re-rendered file is never served stale."""
    url = f"https://cdn.jsdelivr.net/gh/{REPO}@{SHA}/{path}"
    warm(url)
    return url


_WARM = set()


def warm(url, tries=12, every=5):
    """jsDelivr fetches a brand-new commit from GitHub on its first request, which can be slower than
    Instagram is willing to wait ("media could not be fetched"). Ask for the file ourselves first and
    wait until it is served as an image or video, so Instagram gets it from the cache straight away."""
    if url in _WARM or os.environ.get("NO_WARM"):
        return
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "marti-social-bot"})
            with urllib.request.urlopen(req, timeout=30) as r:
                kind = r.headers.get("Content-Type", "")
                r.read(1)
                if r.status == 200 and kind.startswith(("image/", "video/")):
                    _WARM.add(url)
                    return
        except (urllib.error.URLError, TimeoutError, OSError):
            pass
        time.sleep(every)
    print(f"  warning: {url.rsplit('/', 1)[-1]} still not served by the CDN after {tries * every}s; trying anyway")


def now_ist():
    return dt.datetime.now(IST)


def style_for(day):
    return "classic" if ((day - TEST_START).days // 7) % 2 == 0 else "topic"


def load_stats():
    return json.loads(STATS.read_text("utf-8")) if STATS.exists() else {"followers": {}}


def save_stats(st):
    STATS.write_text(json.dumps(st, ensure_ascii=False, indent=1) + "\n", "utf-8")


MAX_TAGS = 5  # Instagram has allowed at most 5 hashtags per post since Dec 2025; we use the same everywhere


def tags(p):
    """The post's hashtags, capped at 5. If there are too many, the brand tag goes first (it brings no discovery)."""
    t = [x for x in (p.get("hashtags") or "").split() if x.startswith("#")]
    if len(t) > MAX_TAGS:
        t = [x for x in t if x.lower() != "#martidigitalmedia"] or t
    return " ".join(t[:MAX_TAGS])


def ig_caption(p):
    return p["caption"] + ("\n\n" + tags(p) if tags(p) else "")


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
    if re.search(r"\[[^\]]*\]", p.get("caption", "") + p.get("reel_text", "")):
        out.append("caption still has [brackets] to fill in")
    if len(p.get("reel_text", "")) > 2100:
        out.append("reel_text too long")
    img = p.get("image")
    if img:
        if not (ROOT / img).exists():
            out.append(f"image file not found: {img}")
        if not img.lower().endswith((".jpg", ".jpeg")):
            out.append("image must be a .jpg (Instagram only accepts JPEG)")
    m = p.get("media")
    if m:
        files = list(m.get("slides", [])) + list(m.get("stories", {}).values()) + ([m["reel"]] if m.get("reel") else [])
        for f in files:
            if not (ROOT / f).exists():
                out.append(f"media file not found: {f}")
        if not p.get("reel_only") and not 2 <= len(m.get("slides", [])) <= 10:
            out.append("a carousel needs 2 to 10 slides")
        if m.get("reel") and not m["reel"].endswith(".mp4"):
            out.append("reel must be an .mp4")
    if p.get("reel_only"):
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", p.get("time", "")) or not (m or {}).get("reel") or not p.get("reel_text"):
            out.append("a day reel needs a time (HH:MM), a video and reel_text")
    elif p.get("platform") == "instagram":
        if not img:
            out.append("Instagram posts need an image")
        cap = ig_caption(p)
        if len(cap) > 2200:
            out.append(f"Instagram caption too long ({len(cap)}/2200)")
        if len(re.findall(r"(?<![&\w])#[A-Za-z]\w*", p["caption"])) + len(tags(p).split()) > MAX_TAGS:
            out.append(f"more than {MAX_TAGS} hashtags (Instagram's limit since Dec 2025)")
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
    upcoming = [p for p in posts if p["date"] >= today_ist().isoformat() and not p.get("posted") and not (p.get("done") or {}).get("reel")]
    last = max((p["date"] for p in posts), default="none")
    print(f"{len(posts)} posts, {bad} with problems. {len(upcoming)} still to publish; queue runs until {last}.")
    return bad == 0


# ---------------------------------------------------------------- Facebook Page
# A Page access token (FB_PAGE_TOKEN) with pages_manage_posts. A Page token made from a long-lived
# user token never expires. The Page is found from the token itself (/me), so no Page ID is needed.
FB_VER = os.environ.get("FB_API_VERSION", IG_VER)
FB = f"https://graph.facebook.com/{FB_VER}"
FB_ON = bool(os.environ.get("FB_PAGE_TOKEN"))
# LinkedIn through Buffer (free plan), which may post as the company Page. Both the key and the switch are needed.
BUFFER_KEY = os.environ.get("BUFFER_API_KEY", "").strip()
LI_VIA_BUFFER = bool(BUFFER_KEY) and os.environ.get("LINKEDIN_VIA_BUFFER", "").strip() == "1"
BUFFER_CHANNEL_ID = os.environ.get("BUFFER_CHANNEL_ID", "").strip()
LI_ON = LI_VIA_BUFFER or bool(os.environ.get("LINKEDIN_TOKEN"))
# LinkedIn's home is the company Page. Posting as the Page needs LinkedIn's Community Management API (scope
# w_organization_social). Until the repo variable LINKEDIN_COMPANY_READY is "1", posts keep going out from the
# founder's profile so LinkedIn never goes quiet (founder's call, 21 Dec 2026); after that, only the Page.
LI_ORG_ID = os.environ.get("LINKEDIN_ORG_ID", "145616099")  # linkedin.com/company/martidigitalmedia
LI_AUTHOR = f"urn:li:organization:{LI_ORG_ID}"
LI_COMPANY_READY = os.environ.get("LINKEDIN_COMPANY_READY", "").strip() == "1"
GROWTH_FROM = dt.date(2026, 12, 21)  # Facebook stories and the LinkedIn evening video start here (no back-filling)
LI_CAROUSEL_FROM = dt.date(2026, 12, 22)  # the Instagram carousel also goes to LinkedIn as a multi-image post
OPTIONAL = ("fb_story_", "li_video", "li_carousel")  # extras: a failure is retried quietly, never alerts or turns the run red
OPTIONAL_TRIES = 3
FB_PAGE_ID = os.environ.get("FB_PAGE_ID", "1584804184706365")  # Marti Digital Media
_PAGE = {}


def fb_page(token):
    """Works with a Page token (/me is the Page) or a system-user token (the Page comes from /me/accounts,
    with its own never-expiring Page token), so one system-user token can serve Instagram and Facebook."""
    if token not in _PAGE:
        try:
            _, _, acc = http("GET", f"{FB}/me/accounts?" + urllib.parse.urlencode({"fields": "id,name,access_token", "access_token": token}))
        except ApiError:
            acc = {}  # a Page token has no /accounts edge
        pages = [p for p in (acc.get("data") or []) if p.get("access_token")] if isinstance(acc, dict) else []
        if pages:
            pick = next((p for p in pages if p["id"] == FB_PAGE_ID), pages[0])
            _PAGE[token] = {"id": pick["id"], "name": pick.get("name"), "token": pick["access_token"]}
        else:
            _, _, me = http("GET", f"{FB}/me?" + urllib.parse.urlencode({"fields": "id,name", "access_token": token}))
            _PAGE[token] = {"id": me["id"], "name": me.get("name"), "token": token}
    return _PAGE[token]


def fb_post(token, path, params):
    pg = fb_page(token)
    _, _, r = http("POST", f"{FB}/{pg['id']}/{path}", data={**params, "access_token": pg["token"]})
    return r


def fb_publish(p, token, key):
    """Same content as Instagram: the carousel slides as one multi-photo post, the reel as a video."""
    m = p.get("media") or {}
    if key == "fb_feed":
        if m.get("slides"):
            ids = [fb_post(token, "photos", {"url": media_url(s), "published": "false"})["id"] for s in m["slides"]]
            data = {"message": ig_caption(p)}
            for i, x in enumerate(ids):
                data[f"attached_media[{i}]"] = json.dumps({"media_fbid": x})
            pid = fb_post(token, "feed", data)["id"]
        else:  # a single image goes out the same way, so it is a Page post with a photo, not just a photo upload
            x = fb_post(token, "photos", {"url": media_url(p["image"]), "published": "false"})["id"]
            pid = fb_post(token, "feed", {"message": ig_caption(p), "attached_media[0]": json.dumps({"media_fbid": x})})["id"]
        return pid, f"https://www.facebook.com/{pid}"
    if key == "fb_reel":
        vid = fb_post(token, "videos", {"file_url": media_url(m["reel"]), "description": reel_caption(p)})["id"]
        return vid, f"https://www.facebook.com/{vid}"
    if key.startswith("fb_story_"):  # Page story: upload the photo unpublished, then share it as a story
        photo = fb_post(token, "photos", {"url": media_url(m["stories"][key[9:]]), "published": "false"})["id"]
        r = fb_post(token, "photo_stories", {"photo_id": photo})
        return r.get("post_id") or photo, f"https://www.facebook.com/{fb_page(token)['id']}"
    raise ValueError(key)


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


_UID = {}


def ig_uid(token):
    if token not in _UID:
        me = ig_me(token)
        _UID[token] = me.get("user_id") or me.get("id")
    return _UID[token]


def ig_get(token, path, **params):
    _, _, r = http("GET", f"{ig_base(token)}/{path}?" + urllib.parse.urlencode({**params, "access_token": token}))
    return r


def ig_create(token, params):
    _, _, c = http("POST", f"{ig_base(token)}/{ig_uid(token)}/media", data={**params, "access_token": token})
    return c["id"]


def ig_wait(token, cid, tries=20, every=5):
    """Instagram downloads and processes media before it can be published (videos take longest)."""
    for _ in range(tries):
        s = ig_get(token, cid, fields="status_code,status")
        if s.get("status_code") == "FINISHED":
            return
        if s.get("status_code") in ("ERROR", "EXPIRED"):
            raise ProcessingError(f"Instagram could not process the media: {s}")
        time.sleep(every)
    raise RuntimeError("Instagram is still processing the media; will retry on the next run")


def ig_finish(token, cid, tries=20):
    ig_wait(token, cid, tries)
    _, _, r = http("POST", f"{ig_base(token)}/{ig_uid(token)}/media_publish", data={"creation_id": cid, "access_token": token})
    mid = r["id"]
    try:
        return mid, ig_get(token, mid, fields="permalink").get("permalink", "")
    except ApiError:
        return mid, ""


AI_NOTE = "Voiceover generated with AI."  # Meta asks for realistic AI-made audio to be disclosed


def ai_note(p):
    """What the caption says about AI. Reels where Mira is on screen (presenter: true) say so too."""
    return ("Presented by Mira, our AI presenter. " if p.get("presenter") else "") + AI_NOTE


def reel_caption(p, kit=False):
    """kit: ask for CHECKLIST instead of AUDIT. Instagram only, because Facebook comments can't be read yet."""
    if p.get("reel_text"):   # this reel has its own approved caption (e.g. the founder reel): use it word for word
        return p["reel_text"] + ("\n\n" + ai_note(p) if p.get("ai_voice") else "")
    first = p["caption"].split("\n\n")[0]
    return (first + "\n\nKnow a seller with this problem? Send them this reel."
            + "\n\nFollow for one seller fix every day."   # sends and follows are what bring new people
            + ("\n\nWant our free 20-point listing checklist? Comment CHECKLIST and we'll send it to you." if kit else
               "\n\nWant us to check your listings? Comment AUDIT and we'll send you the free audit link.")
            + ("\n\n" + ai_note(p) if p.get("ai_voice") else "")
            + ("\n\n" + tags(p) if tags(p) else ""))


def ig_create_ai(token, params, ai):
    """ig_create with Instagram's own AI label when the post shows or uses AI people/voice.
    Since 2 Dec 2026 realistic AI content without this label is not recommended to new people; the caption note is not enough."""
    if not ai:
        return ig_create(token, params)
    try:
        return ig_create(token, dict(params, is_ai_generated="true"))
    except ApiError as e:
        if "is_ai_generated" not in str(e) and "nvalid parameter" not in str(e):
            raise
        print("  WARNING: Instagram did not accept the AI label, publishing with the caption note only")
        return ig_create(token, params)


def ig_publish(p, token, key="feed"):
    m = p.get("media") or {}
    if key == "feed":
        if m.get("slides"):
            kids = [ig_create(token, {"image_url": media_url(s), "is_carousel_item": "true"}) for s in m["slides"]]
            for k in kids:
                ig_wait(token, k)
            cid = ig_create_ai(token, {"media_type": "CAROUSEL", "children": ",".join(kids), "caption": ig_caption(p)}, p.get("presenter") or p.get("ai_voice"))
        else:
            cid = ig_create(token, {"image_url": media_url(p["image"]), "caption": ig_caption(p)})
        return ig_finish(token, cid)
    if key == "reel":
        params = {"media_type": "REELS", "video_url": media_url(m["reel"]), "caption": reel_caption(p, KIT_ON), "share_to_feed": "true"}
        cid = ig_create_ai(token, params, p.get("ai_voice") or p.get("presenter"))
        return ig_finish(token, cid, tries=60)  # up to 5 minutes
    if key.startswith("story_"):
        cid = ig_create_ai(token, {"media_type": "STORIES", "image_url": media_url(m["stories"][key[6:]])}, p.get("presenter") or p.get("ai_voice"))
        return ig_finish(token, cid)
    raise ValueError(key)


# ---------------------------------------------------------------- Instagram insights (style test)
METRICS = {
    "feed": ["reach", "saved", "shares", "likes", "comments", "total_interactions", "views"],
    "reel": ["reach", "saved", "shares", "likes", "comments", "total_interactions", "views", "ig_reels_avg_watch_time"],
    "story": ["reach", "replies", "shares", "total_interactions", "views"],
}


def ig_insights(token, mid, names):
    def parse(r):
        out = {}
        for d in r.get("data", []):
            v = (d.get("values") or [{}])[0].get("value") if d.get("values") else (d.get("total_value") or {}).get("value")
            if isinstance(v, (int, float)):
                out[d["name"]] = v
        return out
    try:
        raw = ig_get(token, f"{mid}/insights", metric=",".join(names))
        got = parse(raw)
        if not got:
            print(f"  insights for {mid}: answer had no numbers: {json.dumps(raw)[:300]}")
        return got
    except ApiError as first:
        out, errs = {}, []
        for n in names:  # some metrics aren't available for every media type: ask one at a time
            try:
                out.update(parse(ig_get(token, f"{mid}/insights", metric=n)))
            except ApiError as e:
                errs.append(f"{n}: {str(e)[:160]}")
        if not out:  # say why, so a missing permission shows up in the run log
            print(f"  insights for {mid}: none readable. {str(first)[:300]}")
            for e in errs[:3]:
                print("   ", e)
        return out


def collect_audience(st, token, now):
    """For the morning meeting: did yesterday's posts reach people who don't follow us, and did they open our profile?
    Only numbers in stats.json. Each one is asked for separately and none may ever fail a run."""
    day = (now - dt.timedelta(days=1)).date(); a = dt.datetime.combine(day, dt.time(0), now.tzinfo); row = (st.get("audience") or {}).get(day.isoformat()) or {}
    if len(row) >= 3:
        return   # already have yesterday
    span = {"period": "day", "metric_type": "total_value", "since": int(a.timestamp()), "until": int((a + dt.timedelta(days=1)).timestamp())}
    for metric, extra in (("reach", {"breakdown": "follow_type"}), ("profile_views", {})):
        try:
            tv = (ig_get(token, f"{ig_uid(token)}/insights", metric=metric, **span, **extra).get("data") or [{}])[0].get("total_value") or {}
            if extra:
                for r in (tv.get("breakdowns") or [{}])[0].get("results") or []:
                    row[{"FOLLOWER": "reach_followers", "NON_FOLLOWER": "reach_new"}.get(r["dimension_values"][0], "reach_unknown")] = int(r["value"])
            elif isinstance(tv.get("value"), int):
                row[metric] = tv["value"]
        except Exception as e:
            print(f"  {metric}: not available:", type(e).__name__)
    if row:
        st.setdefault("audience", {})[day.isoformat()] = row
        save_stats(st)


def collect_metrics(posts, token):
    """Saves insights on each published item into posts.json, and today's follower count into stats.json.
    Story insights only exist for 24 hours, so they're read on every run while the story is live."""
    now = now_ist()
    got = 0
    for p in posts:
        if p.get("platform") != "instagram":
            continue
        for key, item in published_items(p):
            if key.startswith(("fb_", "li_")):
                continue
            at = dt.datetime.fromisoformat(item["at"])
            age_h = (now - at).total_seconds() / 3600
            kind = "story" if key.startswith("story_") else ("reel" if key == "reel" else "feed")
            prev = (p.get("metrics") or {}).get(key, {})
            if kind == "story" and age_h > 24:
                continue
            if kind != "story" and (age_h > 24 * 35 or age_h < 1):
                continue
            if kind != "story" and prev.get("at") and (now - dt.datetime.fromisoformat(prev["at"])).total_seconds() < 20 * 3600:
                continue
            vals = ig_insights(token, item["id"], METRICS[kind])
            if vals:
                p.setdefault("metrics", {})[key] = {**vals, "at": now.isoformat(timespec="minutes")}
                got += 1
    st = load_stats()
    try:
        st.setdefault("followers", {})[now.date().isoformat()] = ig_get(token, ig_uid(token), fields="followers_count")["followers_count"]
        save_stats(st)
    except (ApiError, KeyError) as e:
        print("  followers: not available:", str(e)[:200])
    try:   # the Facebook Page's followers too; only a number for the morning meeting, so it must never fail a run
        fb = os.environ.get("FB_PAGE_TOKEN")
        if fb:
            pg = fb_page(fb)
            _, _, r = http("GET", f"{FB}/{pg['id']}?" + urllib.parse.urlencode({"fields": "followers_count", "access_token": pg["token"]}))
            if isinstance(r, dict) and isinstance(r.get("followers_count"), int):
                st.setdefault("fb_followers", {})[now.date().isoformat()] = r["followers_count"]
                save_stats(st)
    except Exception as e:
        print("  Facebook followers: not available:", type(e).__name__)
    collect_audience(st, token, now)
    print(f"  insights updated for {got} item(s)")


# ---------------------------------------------------------------- LinkedIn (Posts API, member profile)
LI_RESERVED = re.compile(r"([\\|{}@\[\]()<>#*_~])")


def li_text(p):
    """LinkedIn's 'little text' format: reserved characters must be escaped; hashtags use a template."""
    text = LI_RESERVED.sub(r"\\\1", p["caption"])
    names = [t.lstrip("#") for t in tags(p).split()]
    if names:
        text += "\n\n" + " ".join("{hashtag|\\#|" + t + "}" for t in names)
    return text


def li_headers(token):
    return {"Authorization": f"Bearer {token}", "LinkedIn-Version": LI_VER, "X-Restli-Protocol-Version": "2.0.0"}


def li_me(token):
    _, _, me = http("GET", "https://api.linkedin.com/v2/userinfo", headers={"Authorization": f"Bearer {token}"})
    return me


def li_publish(p, token):
    if LI_VIA_BUFFER:
        alt = p.get("theme", "Marti Digital Media post")
        return buffer_publish(token, plain_text(p["caption"], tags(p)), images=[(p["image"], alt)] if p.get("image") else [])
    author = li_author(token)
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


LI_CTA = "Want a free check of your marketplace listings? Take the 2-minute audit"
LI_LINK = "https://martidigitalmedia.com/audit"
LI_COMMENT = "Free 2-minute marketplace audit, with the exact fixes to make first: " + LI_LINK


def li_social_caption(p, link=False):
    """The Instagram caption with LinkedIn's own call to action (LinkedIn comments are not watched by the AUDIT bot).
    Posts with a link in the text get less reach on LinkedIn, so the link goes in our first comment instead;
    link=True is the fallback text if that comment can't be made."""
    cap = re.sub(r"(Want us to check your listings\?|Not sure which plan fits\?)?\s*(Comment|DM us) AUDIT[^\n]*", "", p["caption"]).rstrip()
    return cap + "\n\n" + LI_CTA + (": " + LI_LINK if link else " (link in the first comment).")


def li_social_text(p, link=False):
    return li_text({"caption": li_social_caption(p, link), "hashtags": p.get("hashtags")})


def li_author(token):
    return LI_AUTHOR if LI_COMPANY_READY else f"urn:li:person:{li_me(token)['sub']}"


def li_link_comment(token, author, urn, fallback_text):
    """Put the audit link in the first comment. If LinkedIn refuses the comment, put the link in the post text
    instead, so the post never promises a link that isn't there. Never raises: the post itself is already live."""
    enc = urllib.parse.quote(urn, safe="")
    try:
        http("POST", f"https://api.linkedin.com/rest/socialActions/{enc}/comments", headers=li_headers(token),
             json_body={"actor": author, "object": urn, "message": {"text": LI_COMMENT}})
        return "comment"
    except Exception as e:  # noqa: BLE001
        print("  LinkedIn link comment failed, adding the link to the post text instead:", str(e)[:150])
    try:
        http("POST", f"https://api.linkedin.com/rest/posts/{enc}", headers=dict(li_headers(token), **{"X-RestLi-Method": "PARTIAL_UPDATE"}),
             json_body={"patch": {"$set": {"commentary": fallback_text}}})
        return "in text"
    except Exception as e:  # noqa: BLE001
        print("  LinkedIn post text update also failed:", str(e)[:150])
        return "missing"


def li_upload_image(token, author, path):
    _, _, init = http("POST", "https://api.linkedin.com/rest/images?action=initializeUpload",
                      headers=li_headers(token), json_body={"initializeUploadRequest": {"owner": author}})
    v = init["value"]
    http("PUT", v["uploadUrl"], raw=(ROOT / path).read_bytes(),
         headers={"Authorization": f"Bearer {token}", "Content-Type": "image/jpeg"})
    return v["image"]


def li_carousel_publish(p, token):
    """The Instagram carousel as a LinkedIn multi-image post (2-20 images), the same day at 12:30 PM."""
    if LI_VIA_BUFFER:
        return buffer_publish(token, plain_text(li_social_caption(p, link=True), tags(p)),
                              images=[(s, f"{p.get('theme', 'Marti Digital Media')}, slide {i + 1}")
                                      for i, s in enumerate(p["media"]["slides"][:20])])
    author = li_author(token)
    slides = p["media"]["slides"][:20]
    imgs = [{"id": li_upload_image(token, author, s), "altText": f"{p.get('theme', 'Marti Digital Media')}, slide {i + 1}"}
            for i, s in enumerate(slides)]
    body = {
        "author": author, "commentary": li_social_text(p), "visibility": "PUBLIC",
        "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
        "content": {"multiImage": {"images": imgs}},
        "lifecycleState": "PUBLISHED", "isReshareDisabledByAuthor": False,
    }
    _, h, _ = http("POST", "https://api.linkedin.com/rest/posts", headers=li_headers(token), json_body=body)
    urn = h.get("x-restli-id", "")
    if urn:
        li_link_comment(token, author, urn, li_social_text(p, link=True))
    return urn, f"https://www.linkedin.com/feed/update/{urn}/" if urn else ""


def li_video_parts(p, link=False):
    """(caption, hashtags) of the evening video, before any LinkedIn formatting."""
    note = "\n\n" + ai_note(p) if p.get("ai_voice") else ""
    if p.get("reel_text"):
        return p["reel_text"] + (f"\n\nFree audit: {LI_LINK}" if link else "") + note, None
    first = p["caption"].split("\n\n")[0]
    return first + "\n\n" + LI_CTA + (": " + LI_LINK if link else " (link in the first comment).") + note, p.get("hashtags")


def li_video_text(p, link=False):
    cap, names = li_video_parts(p, link)
    return li_text({"caption": cap, "hashtags": names})


def li_video_publish(p, token):
    """The Instagram reel as LinkedIn's evening post: upload the mp4 in parts, wait for processing, then post."""
    if LI_VIA_BUFFER:
        cap, names = li_video_parts(p, link=True)
        return buffer_publish(token, plain_text(cap, tags({"hashtags": names})), video=p["media"]["reel"],
                              title=p.get("reel_title") or p.get("theme", "Marti Digital Media"))
    author = li_author(token)
    data = (ROOT / p["media"]["reel"]).read_bytes()
    base = "https://api.linkedin.com/rest/videos"
    _, _, init = http("POST", f"{base}?action=initializeUpload", headers=li_headers(token), json_body={
        "initializeUploadRequest": {"owner": author, "fileSizeBytes": len(data), "uploadCaptions": False, "uploadThumbnail": False}})
    v = init["value"]
    parts = []
    for ins in v["uploadInstructions"]:
        _, h, _ = http("PUT", ins["uploadUrl"], raw=data[ins["firstByte"]:ins["lastByte"] + 1],
                       headers={"Content-Type": "application/octet-stream"})
        parts.append(h.get("ETag") or h.get("etag") or "")
    http("POST", f"{base}?action=finalizeUpload", headers=li_headers(token), json_body={
        "finalizeUploadRequest": {"video": v["video"], "uploadToken": v.get("uploadToken", ""), "uploadedPartIds": parts}})
    for _ in range(30):  # usually under a minute
        _, _, st = http("GET", f"{base}/{urllib.parse.quote(v['video'], safe='')}", headers=li_headers(token))
        if st.get("status") == "AVAILABLE":
            break
        if st.get("status") == "PROCESSING_FAILED":
            raise RuntimeError(f"LinkedIn could not process the video: {st}")
        time.sleep(10)
    body = {
        "author": author, "commentary": li_video_text(p), "visibility": "PUBLIC",
        "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
        "content": {"media": {"id": v["video"], "title": p.get("reel_title") or p.get("theme", "Marti Digital Media")}},
        "lifecycleState": "PUBLISHED", "isReshareDisabledByAuthor": False,
    }
    _, h, _ = http("POST", "https://api.linkedin.com/rest/posts", headers=li_headers(token), json_body=body)
    urn = h.get("x-restli-id", "")
    if urn:
        li_link_comment(token, author, urn, li_video_text(p, link=True))
    return urn, f"https://www.linkedin.com/feed/update/{urn}/" if urn else ""


# ---------------------------------------------------------------- LinkedIn company Page through Buffer
# developers.buffer.com: GraphQL at api.buffer.com, files at uploads.buffer.com. The key acts for one Buffer account.
# Scopes the key needs: account:read (find the Page), posts:read (what already went out), posts:write (publish),
# assets:write (upload), assets:read (wait for an upload). A key can't gain scopes later.
BUFFER_API = "https://api.buffer.com"
BUFFER_UPLOADS = "https://uploads.buffer.com/uploads"
BUFFER_PAGE_NAME = "Marti Digital Media"
BUFFER_LOOK_BACK = dt.timedelta(days=CATCH_UP_DAYS + 2)  # longer than a missed post is still retried
BUFFER_TEXT_MAX = 3000     # LinkedIn's limit, counted by Buffer in UTF-16 units
BUFFER_WAIT = (3, 5, 7, 10, 15, 20)           # seconds between checks until the post is live (one minute)
BUFFER_WAIT_VIDEO = BUFFER_WAIT + (30, 30, 30)
BUFFER_POST_FIELDS = "id text status externalLink error { message }"
_BUFFER_PAGE = {}


class BufferError(ApiError):
    """An error from Buffer. The message never holds the key: alerts are public GitHub issues."""
    def __init__(self, message, status=0):
        Exception.__init__(self, message)
        self.status = status


def plain_text(caption, hashtags=""):
    """Post text for Buffer: no LinkedIn escaping, ordinary #tags, and always within LinkedIn's limit."""
    size = lambda t: len(t.encode("utf-16-le")) // 2
    full = caption + ("\n\n" + hashtags if hashtags else "")
    if size(full) <= BUFFER_TEXT_MAX:
        return full
    while size(caption) > BUFFER_TEXT_MAX:
        caption = caption[:-2].rsplit(None, 1)[0].rstrip("…") + "…"
    return caption


def buffer_http(key, method, url, headers=None, **kw):
    try:
        return http(method, url, headers={"Authorization": f"Bearer {key}", "User-Agent": "social-bot", **(headers or {})}, **kw)
    except ApiError as e:
        raise BufferError(str(e).replace(key, "***"), e.status) from None
    except ValueError:   # Python quotes a header it can't send, and that header is the key
        raise BufferError("BUFFER_API_KEY has characters that can't be sent; copy it into the GitHub secret again", 401) from None


def buffer_query(key, query, **variables):
    _, _, r = buffer_http(key, "POST", BUFFER_API, json_body={"query": query, "variables": variables})
    errs = r.get("errors") if isinstance(r, dict) else None
    if errs:
        code = (errs[0].get("extensions") or {}).get("code", "")
        raise BufferError(f"Buffer: {errs[0].get('message', '')} {code}".strip()[:400].replace(key, "***"),
                          {"UNAUTHORIZED": 401, "FORBIDDEN": 403}.get(code, 0))
    if not isinstance(r, dict) or not r.get("data"):
        raise BufferError("Buffer sent an answer without data")
    return r["data"]


def buffer_channels(key):
    """Every channel connected to this Buffer account, each with the id of its organization."""
    orgs = buffer_query(key, "query { account { organizations { id } } }")["account"]["organizations"]
    out = []
    for o in orgs:
        d = buffer_query(key, "query Channels($input: ChannelsInput!) { channels(input: $input) "
                              "{ id name displayName service type serviceId isDisconnected isLocked } }",
                         input={"organizationId": o["id"]})
        out += [dict(c, org=o["id"]) for c in d["channels"]]
    return out


def buffer_is_marti(c):
    names = {(c.get(k) or "").strip().lower() for k in ("name", "displayName")}
    return BUFFER_PAGE_NAME.lower() in names or (c.get("serviceId") or "").split(":")[-1] == LI_ORG_ID


def buffer_page(key):
    """The one channel the bot may post to: Marti's LinkedIn *Page*. Anything else, a personal profile above all, is refused."""
    if key in _BUFFER_PAGE:
        return _BUFFER_PAGE[key]
    chans = buffer_channels(key)
    if BUFFER_CHANNEL_ID:
        c = next((c for c in chans if c["id"] == BUFFER_CHANNEL_ID), None)
        if not c:
            raise BufferError("Buffer has no channel with the id in BUFFER_CHANNEL_ID")
        if (c["service"], c["type"]) != ("linkedin", "page"):
            raise BufferError(f"BUFFER_CHANNEL_ID is a {c['service']} {c['type']}, not a LinkedIn Page; nothing was posted")
    else:
        found = [c for c in chans if (c["service"], c["type"]) == ("linkedin", "page") and buffer_is_marti(c)]
        if len(found) != 1:
            raise BufferError(f"Buffer has {len(found)} LinkedIn Pages named {BUFFER_PAGE_NAME}, the bot needs exactly one; nothing was posted")
        c = found[0]
    if c.get("isDisconnected") or c.get("isLocked"):
        raise BufferError("The LinkedIn Page is " + ("locked" if c.get("isLocked") else "disconnected") + " in Buffer; reconnect it at buffer.com")
    _BUFFER_PAGE[key] = c
    return c


def buffer_upload(key, org, path):
    """Sends one local file to Buffer (a single request, files up to 100 MB) and returns its asset id."""
    data = (ROOT / path).read_bytes()
    b64 = lambda t: base64.b64encode(t.encode()).decode()
    _, _, a = buffer_http(key, "POST", BUFFER_UPLOADS, raw=data, headers={
        "Tus-Resumable": "1.0.0", "Content-Type": "application/offset+octet-stream", "Upload-Length": str(len(data)),
        "Upload-Metadata": f"filename {b64(Path(path).name)},organizationId {b64(org)}"})
    if not isinstance(a, dict) or not a.get("id"):
        raise BufferError(f"Buffer did not return an id for {Path(path).name}")
    status = a.get("status")
    for pause in (5, 10, 20, 40, 60):
        if status != "processing":
            break
        time.sleep(pause)
        d = buffer_query(key, "query Assets($input: AssetsInput!) { assets(input: $input) { edges { node { id status } } } }",
                         input={"organizationId": org, "ids": [a["id"]]})
        status = next((e["node"]["status"] for e in d["assets"]["edges"] if e["node"]["id"] == a["id"]), "missing")
    if status != "ready":
        raise BufferError(f"Buffer could not prepare {Path(path).name} (status: {status})")
    return a["id"]


def buffer_recent(key, page):
    since = dt.datetime.now(dt.timezone.utc) - BUFFER_LOOK_BACK
    d = buffer_query(key, "query Recent($input: PostsInput!) { posts(first: 50, input: $input) { edges { node { " + BUFFER_POST_FIELDS + " } } } }",
                     input={"organizationId": page["org"], "sort": [{"field": "createdAt", "direction": "desc"}],
                            "filter": {"channelIds": [page["id"]], "startDate": since.strftime("%Y-%m-%dT%H:%M:%S.000Z")}})
    return [e["node"] for e in d["posts"]["edges"]]


def buffer_same(a, b):
    """The same post text, whatever Buffer did to spaces or links (it can shorten them)."""
    a, b = (re.sub(r"\s+", " ", re.sub(r"https?://\S+", "", t or "")).strip() for t in (a, b))
    return a == b


def buffer_settle(key, post, waits):
    """Waits a little until the post is live. Raises only when Buffer says it was not published; while it is still
    being sent (or Buffer can't be reached) the id counts as published, so a retry never posts it twice."""
    for pause in (0,) + tuple(waits):
        if pause:
            time.sleep(pause)
            try:
                post = buffer_query(key, "query Post($input: PostInput!) { post(input: $input) { " + BUFFER_POST_FIELDS + " } }",
                                    input={"id": post["id"]})["post"]
            except Exception as e:  # noqa: BLE001  the post exists, only this look at it failed
                print("  Buffer: could not check the post:", str(e)[:150])
                continue
        if post.get("status") == "error":
            raise BufferError("Buffer could not publish the post: " + ((post.get("error") or {}).get("message") or "no reason given")[:300])
        if post.get("status") in ("draft", "needs_approval"):
            raise BufferError(f"The post is waiting in Buffer ({post['status']}); publish or delete it at buffer.com")
        if post.get("status") == "sent" and (post.get("externalLink") or pause):
            return post["id"], post.get("externalLink") or ""
    print(f"  Buffer: post {post['id']} is accepted but not confirmed live yet; look at buffer.com if it doesn't appear")
    return post["id"], post.get("externalLink") or ""


def buffer_publish(key, text, images=(), video=None, title=""):
    """Publishes on the company Page now and returns (Buffer post id, public link). images: (path, alt text) pairs.
    createPost has no protection against repeats, so the bot first looks whether this text already went out: an answer
    lost on the way, or a run that stopped before saving, is then picked up instead of posted again."""
    page = buffer_page(key)
    waits = BUFFER_WAIT_VIDEO if video else BUFFER_WAIT
    before = next((x for x in buffer_recent(key, page) if x.get("status") != "error" and buffer_same(x.get("text"), text)), None)
    if before:
        print("  Buffer already has this post, not posting it again")
        return buffer_settle(key, before, waits)
    assets = [{"image": {"id": buffer_upload(key, page["org"], f), "metadata": {"altText": alt}}} for f, alt in images]
    if video:
        assets.append({"video": {"id": buffer_upload(key, page["org"], video), "metadata": {"title": title}}})
    r = buffer_query(key, "mutation Create($input: CreatePostInput!) { createPost(input: $input) { "
                          "... on PostActionSuccess { post { " + BUFFER_POST_FIELDS + " } } ... on MutationError { message } } }",
                     input={"channelId": page["id"], "text": text, "schedulingType": "automatic", "mode": "shareNow", "assets": assets})
    done = r.get("createPost") or {}
    if not (done.get("post") or {}).get("id"):
        raise BufferError("Buffer refused the post: " + (done.get("message") or "no reason given")[:300])
    return buffer_settle(key, done["post"], waits)


def buffer_status(key):
    """Read-only check for whoami and the weekly run: finds the Page and reads its recent posts. Never posts."""
    page = buffer_page(key)
    return f"{page.get('displayName') or page['name']} (LinkedIn Page, channel {page['id']}), {len(buffer_recent(key, page))} recent post(s)"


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
    due = [p for p in posts if p["date"] == tomorrow and not p.get("posted") and not p.get("reel_only")]
    if due:
        try:  # create the 'stop' label once; GitHub answers 422 when it already exists
            gh("POST", "/labels", {"name": STOP_LABEL, "color": "d73a4a", "description": "Cancel this post"})
        except ApiError:
            pass
    for p in due:
        if preview_issue(p):
            continue
        img = f"![post image]({image_url(p['image'])})\n\n" if p.get("image") else ""
        cap = ig_caption(p) if p["platform"] == "instagram" else p["caption"] + "\n\n" + tags(p)
        m = p.get("media") or {}
        extra = (f"Format: **carousel of {len(m['slides'])} slides** ({p.get('style', '')} style)"
                 + (", plus a **reel** the next evening (6:45 PM)" if m.get("reel") else "")
                 + (f" and {len(m.get('stories', {}))} stories" if m.get("stories") else "") + ".\n\n") if m else ""
        body = (f"**Goes live on {p['platform'].title() + (' and Facebook' if FB_ON and p['platform'] == 'instagram' else '')} tomorrow ({p['date']}) at about {'9 AM' if p['platform'] == 'linkedin' else '7 AM'} IST.**\n\n{extra}"
                f"Nothing to do if it looks right. To cancel it, add the label **`{STOP_LABEL}`** to this issue.\n\n"
                f"---\n\n{img}{cap}")
        gh("POST", "/issues", {"title": f"Tomorrow on {p['platform'].title()}: {p.get('theme', '')} [{p['id']}]",
                               "body": body, "labels": ["preview"]})
        print(f"  preview opened for {p['id']}")
    if not due:
        print("  nothing scheduled for tomorrow")
    upcoming = [p for p in posts if p["date"] > tomorrow and not p.get("reel_only")]
    if len(upcoming) < 3:
        alert("Content queue is running low",
              "Fewer than 3 posts are scheduled after tomorrow. The weekly AI writer should add more on Sunday; "
              "check that the Claude scheduled task is on and your PC was awake.")


# ---------------------------------------------------------------- publish
def jobs(p):
    """What gets published for a post, when: (key, date, slot)."""
    d = dt.date.fromisoformat(p["date"])
    m = p.get("media")
    one = dt.timedelta(days=1)
    if p.get("platform") != "instagram":
        return [("feed", d, "li")]
    if p.get("reel_only"):  # a day reel on its own: all three platforms, on its own date at its own time ("06:00")
        t = p["time"]
        return [("reel", d, t)] + ([("fb_reel", d, t)] if FB_ON else []) + ([("li_video", d, t)] if LI_ON else [])
    fb = [("fb_feed", d, "am")] if FB_ON else []
    if not m:
        return [("feed", d, "am")] + fb
    st = m.get("stories", {})
    out = [("feed", d, "am")] + fb
    if st.get("teaser"):
        out.append(("story_teaser", d - one, "pm"))
    if st.get("newpost"):
        out.append(("story_newpost", d, "am"))
    if st.get("quiz"):
        out.append(("story_quiz", d, "pm"))
    if m.get("reel"):  # the evening feed post of the next day
        out.append(("reel", d + one, "pm"))
        if FB_ON:
            out.append(("fb_reel", d + one, "pm"))
    if st.get("answer"):
        out.append(("story_answer", d + one, "am"))
    if st.get("cta"):  # the free-audit lead story, the evening after the post
        out.append(("story_cta", d + one, "pm"))
    # growth upgrade: the same stories on the Facebook Page, and the reel as LinkedIn's evening post
    if FB_ON and st.get("newpost") and d >= GROWTH_FROM:
        out.append(("fb_story_newpost", d, "am"))
    if FB_ON and st.get("cta") and d + one >= GROWTH_FROM:
        out.append(("fb_story_cta", d + one, "pm"))
    if LI_ON and m.get("reel") and d + one >= GROWTH_FROM:
        out.append(("li_video", d + one, "pm"))
    if LI_ON and len(m.get("slides", [])) >= 2 and d >= LI_CAROUSEL_FROM:
        out.append(("li_carousel", d, "noon"))
    return out


def state(p, key):
    return p.get("posted") if key == "feed" else (p.get("done") or {}).get(key)


def set_state(p, key, value):
    if key == "feed":
        p["posted"] = value
    else:
        p.setdefault("done", {})[key] = value


def published_items(p):
    return [(k, state(p, k)) for k, _, _ in jobs(p) if isinstance(state(p, k), dict) and state(p, k).get("id")]


def slot_time(day, slot):
    return dt.datetime.combine(day, dt.time(*(SLOTS.get(slot) or map(int, slot.split(":")))), IST)


def due_jobs(posts, now):
    """Jobs whose slot has started and that aren't done, oldest first."""
    out = []
    for p in posts:
        if p.get("skipped"):
            continue
        for key, day, slot in jobs(p):
            if state(p, key):
                continue
            start = slot_time(day, slot)
            if now < start:
                continue
            late_h = (now - start).total_seconds() / 3600
            if key.startswith(("story_", "fb_story_")):
                if late_h > STORY_WINDOW_H:
                    set_state(p, key, {"expired": now.isoformat(timespec="minutes")})
                    continue
                if key == "story_newpost" and not isinstance(p.get("posted"), dict):
                    continue  # wait for the carousel itself
                if key == "fb_story_newpost" and not (isinstance(state(p, "fb_feed"), dict) and state(p, "fb_feed").get("id")):
                    continue  # wait for the Facebook post itself
                if key == "story_answer" and not (isinstance(state(p, "story_quiz"), dict) and state(p, "story_quiz").get("id")):
                    if state(p, "story_quiz"):
                        set_state(p, key, {"expired": now.isoformat(timespec="minutes")})
                    continue  # no quiz went out, so no answer
            elif (now.date() - day).days > CATCH_UP_DAYS:
                continue
            out.append((start, p, key))
    out.sort(key=lambda x: (x[0], x[2] != "feed"))
    return [(p, key) for _, p, key in out]


def due_posts(posts, day):
    """Posts with something due on `day` (used by dry runs)."""
    now = dt.datetime.combine(day, dt.time(21, 0), IST)
    seen = []
    for p, _ in due_jobs([json.loads(json.dumps(x)) for x in posts], now):
        if p["id"] not in [s["id"] for s in seen]:
            seen.append(p)
    return seen


def transient(e):
    """Errors that mean 'Meta could not download the image/video yet' or 'try again', not a real problem."""
    t = str(e)
    return any(x in t for x in ("could not be fetched", "Only photo or video", "Missing or invalid image",
                                "2207052", "2207076", "Media upload has failed", "could not process the media", '"is_transient":true', "HTTP 500", "HTTP 502", "HTTP 503", "HTTP 504"))


def close_alert(title, note):
    for i in gh("GET", "/issues?state=open&labels=bot-alert&per_page=50") or []:
        if i["title"] == title:
            gh("POST", f"/issues/{i['number']}/comments", {"body": note})
            gh("PATCH", f"/issues/{i['number']}", {"state": "closed"})


def fb_selfcheck(posts, token):
    """Records how Facebook shows each post the bot made (published? a feed post or only a photo?) in stats.json,
    so problems can be seen without logging in to Facebook."""
    pg = fb_page(token)
    rows = []
    for p in posts[-25:]:
        for key in ("fb_feed", "fb_reel"):
            v = state(p, key)
            if not (isinstance(v, dict) and v.get("id")):
                continue
            row = {"post": p["id"], "key": key, "id": v["id"]}
            fields = "is_published,status_type,permalink_url,created_time" if key == "fb_feed" else "published,permalink_url,created_time"
            try:
                _, _, r = http("GET", f"{FB}/{v['id']}?" + urllib.parse.urlencode({"fields": fields, "access_token": pg["token"]}))
                row.update({k: r.get(k) for k in fields.split(",")})
            except ApiError as e:
                row["error"] = str(e)[:200]
            rows.append(row)
    try:
        _, _, r = http("GET", f"{FB}/{pg['id']}/posts?" + urllib.parse.urlencode({"fields": "id,created_time,status_type", "limit": 10, "access_token": pg["token"]}))
        timeline = [{k: x.get(k) for k in ("id", "created_time", "status_type")} for x in r.get("data", [])]
    except ApiError as e:
        timeline = {"error": str(e)[:200]}
    st = load_stats()
    st["facebook_check"] = {"at": now_ist().isoformat(timespec="minutes"), "items": rows, "page_timeline": timeline}
    save_stats(st)


LI_GAP_MIN = 90  # LinkedIn shows back-to-back posts to fewer people, so keep them apart when runs are late


def wait_seconds(posts, now, window_min=340):
    """Seconds until the next posting time that has something to publish, if it starts within window_min; else 0.
    A run that GitHub starts early waits for the slot instead of going home (23 Dec: a 6:44 AM run left, and the
    7 AM post went out at 12:29 PM)."""
    copy = json.loads(json.dumps(posts))   # due_jobs may mark old stories as expired; never do that to the real queue
    for t in sorted(slot_time(now.date(), s) for s in {*SLOTS, *(p["time"] for p in posts if p.get("reel_only"))}):
        if 0 < (t - now).total_seconds() <= window_min * 60:
            already = {(p["id"], k) for p, k in due_jobs(copy, now)}
            if {(p["id"], k) for p, k in due_jobs(copy, t)} - already:
                return int((t - now).total_seconds()) + 5
    return 0


def li_recent(posts, now):
    for q in posts:
        keys = ["feed"] if q.get("platform") == "linkedin" else ["li_video", "li_carousel"]
        for k in keys:
            v = state(q, k)
            if isinstance(v, dict) and v.get("id") and v.get("at"):
                try:
                    if 0 <= (now - dt.datetime.fromisoformat(v["at"])).total_seconds() < LI_GAP_MIN * 60:
                        return True
                except ValueError:
                    pass
    return False


def cmd_post(posts, now):
    tokens = {"instagram": os.environ.get("IG_TOKEN"), "linkedin": BUFFER_KEY if LI_VIA_BUFFER else os.environ.get("LINKEDIN_TOKEN"),
              "facebook": os.environ.get("FB_PAGE_TOKEN")}
    failed = 0
    checked, tried = {}, set()
    def next_jobs():  # re-checked after each pass, so the "new post" story follows its carousel in the same run
        return [(p, k) for p, k in due_jobs(posts, now) if (p["id"], k) not in tried]
    if not next_jobs():
        print(f"  nothing due at {now:%Y-%m-%d %H:%M} IST")
    for p, key in (j for _ in range(3) for j in next_jobs()):
        if (p["id"], key) in tried:
            continue
        tried.add((p["id"], key))
        if p["id"] not in checked:
            errs = problems(p)
            issue = preview_issue(p) if key == "feed" else None
            checked[p["id"]] = errs
            if errs:
                p["error"] = "; ".join(errs); failed += 1
                alert(f"Post {p['id']} was not published", f"Problems: {p['error']}. Fix posts.json and it will go out on the next run.")
            elif issue and any(l["name"] == STOP_LABEL for l in issue.get("labels", [])):
                p["skipped"] = now.isoformat(timespec="minutes")
                gh("PATCH", f"/issues/{issue['number']}", {"state": "closed"})
                print(f"  {p['id']}: skipped (stop label)")
        if checked[p["id"]] or p.get("skipped"):
            continue
        where = "facebook" if key.startswith("fb_") else ("linkedin" if key.startswith("li_") else p["platform"])
        if where == "linkedin" and li_recent(posts, now):
            print(f"  {p['id']} {key}: waiting, a LinkedIn post went out less than {LI_GAP_MIN} minutes ago")
            continue
        token = tokens[where]
        if not token:
            print(f"  {p['id']}: no {where} token yet, waiting")
            continue
        try:
            for attempt in range(3):  # a media-fetch hiccup is retried here, not left for a later run
                try:
                    if key == "li_video":
                        pid, link = li_video_publish(p, token)
                    elif key == "li_carousel":
                        pid, link = li_carousel_publish(p, token)
                    elif where == "facebook":
                        pid, link = fb_publish(p, token, key)
                    elif p["platform"] == "instagram":
                        pid, link = ig_publish(p, token, key)
                    else:
                        pid, link = li_publish(p, token)
                    break
                except ApiError as e:
                    if attempt == 2 or not transient(e):
                        raise
                    print(f"  {p['id']} {key}: media not reachable yet, retrying in 60s")
                    time.sleep(60)
            set_state(p, key, {"at": now_ist().isoformat(timespec="minutes"), "id": pid, "link": link})
            p.pop("error", None)
            print(f"  {p['id']} {key}: published {link or pid}")
            close_alert(f"Post {p['id']} ({key}) failed", f"Published on retry ✅ {link or pid}")
            if key == "feed":
                issue = preview_issue(p)
                if issue:
                    gh("POST", f"/issues/{issue['number']}/comments", {"body": f"Published ✅ {link}"})
                    gh("PATCH", f"/issues/{issue['number']}", {"state": "closed"})
        except Exception as e:  # keep going with the other jobs
            if key.startswith(OPTIONAL):  # an extra: retry quietly on later runs, give up after a few tries
                tries = p.setdefault("tries", {})
                tries[key] = tries.get(key, 0) + 1
                print(f"  {p['id']} {key}: skipped this run ({tries[key]}/{OPTIONAL_TRIES}): {str(e)[:300]}")
                if tries[key] >= OPTIONAL_TRIES:
                    set_state(p, key, {"gave_up": now.isoformat(timespec="minutes"), "why": str(e)[:300]})
                save(posts)
                continue
            failed += 1
            p["error"] = f"{key}: {str(e)[:500]}"
            print(f"  {p['id']} {key}: FAILED {e}")
            if isinstance(e, ApiError) and e.status in (401, 403):
                via = "Buffer (LinkedIn Page)" if where == "linkedin" and LI_VIA_BUFFER else where.title()
                alert(f"Reconnect {via}",
                      f"{via} rejected the access token (it may have expired). "
                      "Follow 'Reconnect a platform' in SETUP.md. The post will go out on the next run after that.")
            else:
                alert(f"Post {p['id']} ({key}) failed", f"```\n{str(e)[:1500]}\n```\nThe bot will retry on the next run.")
        save(posts)
    if tokens["facebook"]:
        try:
            fb_selfcheck(posts, tokens["facebook"])
        except Exception as e:  # a check must never stop posting
            print("  facebook check: skipped,", str(e)[:300])
    if tokens["instagram"]:
        try:
            collect_metrics(posts, tokens["instagram"])
            save(posts)
        except Exception as e:  # insights must never stop posting
            print("  insights: skipped,", str(e)[:300])
    return failed == 0


# ---------------------------------------------------------------- style test report
def _avg(rows, k):
    v = [r[k] for r in rows if isinstance(r.get(k), (int, float))]
    return (sum(v) / len(v)) if v else None


def _fmt(x, pct=False):
    if x is None:
        return "–"
    return f"{x * 100:.1f}%" if pct else (f"{x:,.0f}" if x >= 10 else f"{x:.1f}")


def cmd_report(posts):
    token = os.environ.get("IG_TOKEN")
    if token:
        try:
            collect_metrics(posts, token)
            save(posts)
        except Exception as e:
            print("  insights: skipped,", str(e)[:300])
    rows = {"classic": {"feed": [], "reel": [], "story": []}, "topic": {"feed": [], "reel": [], "story": []}}
    for p in posts:
        stl = p.get("style")
        if stl not in rows:
            continue
        for key, m in (p.get("metrics") or {}).items():
            kind = "story" if key.startswith("story_") else ("reel" if key == "reel" else "feed")
            r = dict(m)
            if r.get("reach"):
                r["eng"] = ((r.get("saved") or 0) + (r.get("shares") or 0)) / r["reach"]
            rows[stl][kind].append(r)
    fol = load_stats().get("followers", {})
    gain = {"classic": 0, "topic": 0}
    days = sorted(fol)
    for a, b in zip(days, days[1:]):
        d = dt.date.fromisoformat(b)
        if d >= TEST_START:
            gain[style_for(d)] += fol[b] - fol[a]
    names = {"classic": "Navy + gold", "topic": "Topic colours"}
    lines = ["| | " + " | ".join(names.values()) + " |", "|---|---|---|"]
    def row(label, kind, key, pct=False, count=False):
        vals = [str(len(rows[s][kind])) if count else _fmt(_avg(rows[s][kind], key), pct) for s in names]
        lines.append(f"| {label} | " + " | ".join(vals) + " |")
    row("Carousels measured", "feed", None, count=True)
    row("Carousel avg reach", "feed", "reach")
    row("Carousel avg saves", "feed", "saved")
    row("Carousel avg shares", "feed", "shares")
    row("Carousel (saves+shares) ÷ reach", "feed", "eng", pct=True)
    row("Reels measured", "reel", None, count=True)
    row("Reel avg views", "reel", "views")
    row("Reel avg reach", "reel", "reach")
    row("Reel (saves+shares) ÷ reach", "reel", "eng", pct=True)
    row("Stories measured", "story", None, count=True)
    row("Story avg reach", "story", "reach")
    row("Story avg replies", "story", "replies")
    lines.append("| New followers during its weeks | " + " | ".join(f"{gain[s]:+d}" for s in names) + " |")
    today = today_ist()
    week = today - dt.timedelta(days=today.weekday())
    nxt = style_for(week + dt.timedelta(days=7))  # the Monday after this week, whatever day the report runs
    body = ("**Instagram style test.** Weeks alternate between **navy + gold** and **topic colours**, "
            f"starting {TEST_START:%d %b %Y}. Decision day: **{TEST_DECIDE:%d %b %Y}**.\n\n" + "\n".join(lines) +
            f"\n\nNext week's style: **{names[nxt]}**.\n\n"
            "How to read it: the best single number is **(saves + shares) ÷ reach**, because it shows how useful people "
            "found the post regardless of how many saw it. With few followers the numbers jump around: only trust a "
            "difference that is large (about 1.5x or more) and holds for 2+ weeks.")
    if not any(rows[s][k] for s in rows for k in rows[s]):
        body += "\n\n_No insights yet. If this stays empty after a few posts, the Instagram token may lack the insights permission._"
    print(body)
    for i in gh("GET", "/issues?state=open&labels=style-test&per_page=20") or []:
        gh("PATCH", f"/issues/{i['number']}", {"state": "closed"})
    gh("POST", "/issues", {"title": f"Style test report: week of {week:%d %b %Y}", "body": body, "labels": ["style-test"]})
    return True


# ---------------------------------------------------------------- AUDIT leads (comments that ask for the free audit)
# Every 30 minutes: read comments on our recent Instagram and Facebook posts. A comment with the word AUDIT
# is a lead. Each lead opens a GitHub issue (GitHub emails the founder), so nobody waits more than ~30 min.
# AUDIT_REPLIES=live also answers it: a private DM with the audit link plus a short public reply.
# Anything else (the default, "draft") only alerts, with the suggested reply, and the founder answers by hand.
LEADS = ROOT / "leads.json"
HEALTH = ROOT / "health.json"


def note_health(bot, status):
    """Record each bot's last known state in health.json, but only rewrite the file when the state
    actually changes, so a bot that runs every 30 minutes doesn't make 48 commits a day."""
    d = json.loads(HEALTH.read_text("utf-8")) if HEALTH.exists() else {}
    if {k: v for k, v in (d.get(bot) or {}).items() if k != "since"} == status:
        return
    d[bot] = dict(status, since=now_ist().strftime("%Y-%m-%dT%H:%M+05:30"))
    HEALTH.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", "utf-8")
AUDIT_RE = re.compile(r"\baudit\b", re.I)
KIT_ON = True   # approved by the founder on 24 Dec 2026. False stops both the replies and the caption line
KIT_RE = re.compile(r"\bcheck\s?list\b", re.I)
KIT_URL = "https://cdn.jsdelivr.net/gh/martidigitalmedia/marti-social-bot@main/magnets/listing-checklist.pdf"
AUDIT_URL = "https://martidigitalmedia.com/audit"
LEAD_DAYS = 30              # look at comments on posts from the last 30 days
DM_TEXT = ("Hi{name}! Thanks for asking for the free audit. 🙌\n\n"
           "Here it is: " + AUDIT_URL + "\n"
           "10 quick questions, 2 minutes. You get your marketplace score across reach, listings, ads and "
           "operations, plus the exact fixes to make first.\n\n"
           "Any questions, just reply here.\nMaruthi, Marti Digital Media")
KIT_DM = ("Hi{name}! Here's your free listing checklist: 20 checks for any product page.\n\n" + KIT_URL + "\n\n"
          "We share one seller fix every day at @marti_digitalmedia, so follow along if it helps.\n\nMaruthi, Marti Digital Media")
KIT_PUBLIC_DM = "Thank you{name}! We've sent you a DM with the free checklist."
KIT_PUBLIC_LINK = "Thank you{name}! Here's the free checklist: " + KIT_URL
# Follow-ups (bot/followup.py): "check" only counts conversations, "live" writes to people. The MYAD offer and the
# closing questions below go out only when it is "live", after the founder approves the words.
FOLLOW = os.environ.get("FOLLOW_UPS", "check").lower()
AD_RE = re.compile(r"\bmy\s?ad\b", re.I)
AD_WEEK = 5                 # free ads a week: a promise we can keep
AD_DM = ("Hi{name}! Let's see your product in an ad. It's free for the first five shops each week.\n\n"
         "Send two things here:\n1. One clear photo of your product\n2. Your shop name\n\n"
         "We make it with AI, a person checks it, and it comes back to you here.\n\nMaruthi, Marti Digital Media")
AD_FULL = ("Hi{name}! You asked to see your product in an ad. This week's five free ones are taken, so you're on next week's list.\n\n"
           "Send one clear photo and your shop name here, and we'll start with you.\n\nMaruthi, Marti Digital Media")
AD_PUBLIC = "Thank you{name}! We've sent you a DM. Send us one product photo there."
AD_PUBLIC_LINK = "Thank you{name}! Please send us a DM with one product photo and your shop name."
ASK = {"audit": "\n\nOne quick question: what do you sell? One word is enough.",
       "kit": "\n\nOne quick question: where do you sell today? Amazon, your own website, or a shop?"}
PUBLIC_DM = "Thank you{name}! 🙏 We've sent you a DM with the free audit link."
PUBLIC_LINK = "Thank you{name}! 🙏 Here's your free audit (2 minutes): martidigitalmedia.com/audit"


def with_question(text, kind):
    """The easy question goes just above the name, so it is the last thing they read."""
    sign = "Maruthi, Marti Digital Media"
    return text.replace("Any questions, just reply here.\n", "").replace(sign, "").rstrip() + ASK[kind] + "\n\n" + sign


def wants(text):
    """What a comment asks for: "audit", "kit" (the free checklist) or None. AUDIT wins if both are there."""
    if FOLLOW == "live" and AD_RE.search(text or ""):
        return "ad"
    return "audit" if AUDIT_RE.search(text or "") else "kit" if KIT_ON and KIT_RE.search(text or "") else None


def load_leads():
    return json.loads(LEADS.read_text("utf-8")) if LEADS.exists() else {"seen": {}}


def save_leads(d):
    LEADS.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", "utf-8")


def _recent(ts):
    try:
        t = dt.datetime.strptime(ts[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=dt.timezone.utc)
    except (TypeError, ValueError):
        return True
    return (dt.datetime.now(dt.timezone.utc) - t).days <= LEAD_DAYS


def ig_audit_comments(token):
    """(comment, post link) for AUDIT comments on our recent Instagram posts that we haven't answered."""
    me = ig_me(token).get("username", "").lower()
    out = []
    media = ig_get(token, f"{IG_USER_ID if not token.startswith('IG') else 'me'}/media",
                   fields="id,permalink,timestamp,comments_count", limit=30).get("data", [])
    for m in media:
        if not m.get("comments_count") or not _recent(m.get("timestamp")):
            continue
        cs = ig_get(token, f"{m['id']}/comments", fields="id,text,username,timestamp,replies{username}", limit=50).get("data", [])
        for c in cs:
            if (c.get("username") or "").lower() == me or not wants(c.get("text")):
                continue
            if any((r.get("username") or "").lower() == me for r in (c.get("replies") or {}).get("data", [])):
                continue  # already answered (by hand or by us)
            out.append((c, m.get("permalink")))
    return out


def fb_audit_comments(token):
    """Comments on the Facebook posts the bot published (ids saved in posts.json). Reading the Page feed
    needs an extra Meta review, reading a post's own comments doesn't."""
    pg = fb_page(token)
    out = []
    for p in load():
        for key, v in (p.get("done") or {}).items():
            if key not in ("fb_feed", "fb_reel") or not isinstance(v, dict) or not v.get("id") or not _recent(v.get("at", "").replace("+05:30", "")):
                continue
            _, _, r = http("GET", f"{FB}/{v['id']}/comments?" + urllib.parse.urlencode({
                "fields": "id,message,from,created_time,comments{from}", "limit": 50, "access_token": pg["token"]}))
            for c in r.get("data", []):
                if (c.get("from") or {}).get("id") == pg["id"] or not wants(c.get("message")):
                    continue
                if any((x.get("from") or {}).get("id") == pg["id"] for x in (c.get("comments") or {}).get("data", [])):
                    continue
                out.append((c, v.get("link")))
    return out


def private_reply(token, comment_id, text):
    """Instagram and Facebook 'private reply': one DM to the person who commented. Needs the app's
    messaging permission to be live for the public; until then it fails and we fall back to a public reply."""
    pg = fb_page(token)
    http("POST", f"{FB}/{pg['id']}/messages", data={
        "recipient": json.dumps({"comment_id": comment_id}),
        "message": json.dumps({"text": text}), "access_token": pg["token"]})


def cmd_leads():
    live = os.environ.get("AUDIT_REPLIES", "draft").lower() == "live"
    book = load_leads()
    found = []
    ig_tok = os.environ.get("IG_TOKEN")
    fb_tok = os.environ.get("FB_PAGE_TOKEN") or (ig_tok if ig_tok and ig_tok.startswith("EAA") else None)
    health = {"instagram": "no token", "facebook": "no token", "mode": "live" if live else "draft"}
    if ig_tok:
        try:
            health["instagram"] = "ok"
            found += [("instagram", c["id"], c.get("username") or "", c.get("text") or "", link, c) for c, link in ig_audit_comments(ig_tok)]
        except ApiError as e:
            health["instagram"] = f"cannot read comments: {str(e)[:120]}"
            print("Instagram comments: could not read:", e)
    if fb_tok:
        try:
            health["facebook"] = "ok"
            found += [("facebook", c["id"], (c.get("from") or {}).get("name") or "", c.get("message") or "", link, c) for c, link in fb_audit_comments(fb_tok)]
        except ApiError as e:
            health["facebook"] = f"cannot read comments: {str(e)[:120]}"
            print("Facebook comments: could not read:", e)
    note_health("replier", health)
    new = [f for f in found if f[1] not in book["seen"]]
    print(f"AUDIT comments waiting: {len(found)}, new: {len(new)} ({'live replies' if live else 'draft: alert only'})")
    for net, cid, who, text, link, c in new:
        first = who.split()[0] if who and net == "facebook" else ""
        name = f" {first}" if first else (f" @{who}" if who else "")
        kind = wants(text)
        kit = kind == "kit"
        dm_text, pub_dm, pub_link = (KIT_DM, KIT_PUBLIC_DM, KIT_PUBLIC_LINK) if kit else (DM_TEXT, PUBLIC_DM, PUBLIC_LINK)
        word = {"kit": "CHECKLIST", "ad": "MYAD"}.get(kind, "AUDIT")
        if kind == "ad":
            monday = f"{today_ist() - dt.timedelta(days=today_ist().weekday()):%Y-%m-%d}"
            taken = sum(1 for v in book["seen"].values() if v.get("asked") == "ad" and v.get("at", "") >= monday)
            dm_text, pub_dm, pub_link = (AD_DM if taken < AD_WEEK else AD_FULL), AD_PUBLIC, AD_PUBLIC_LINK
        elif FOLLOW == "live":
            dm_text = with_question(dm_text, kind)
        entry = {"asked": {"kit": "checklist"}.get(kind, kind), "network": net, "who": who, "text": text, "post": link,
                 "at": now_ist().strftime("%Y-%m-%dT%H:%M+05:30"), "dm": None, "public": None}
        if live:
            tok = ig_tok if net == "instagram" else fb_tok
            try:
                private_reply(tok, cid, dm_text.format(name=f" {first}" if first else ""))
                entry["dm"] = "sent"
            except ApiError as e:
                entry["dm"] = f"failed: {str(e)[:150]}"
            public = (pub_dm if entry["dm"] == "sent" else pub_link).format(name=name)
            try:
                if net == "instagram":
                    http("POST", f"{ig_base(tok)}/{cid}/replies", data={"message": public, "access_token": tok})
                else:
                    pg = fb_page(tok)
                    http("POST", f"{FB}/{cid}/comments", data={"message": public, "access_token": pg["token"]})
                entry["public"] = public
            except ApiError as e:
                entry["public"] = f"failed: {str(e)[:150]}"
        # this repository is public: keep what was done, never who asked or what they wrote
        book["seen"][cid] = {k: v for k, v in entry.items() if k not in ("who", "text", "public")} | {"public": "sent" if entry["public"] and not str(entry["public"]).startswith("failed") else entry["public"]}
        status = (f"Answered automatically.\n- DM: {entry['dm']}\n- Public reply: {book['seen'][cid]['public']}" if live else
                  "**Not answered yet.** Reply within a few hours, a lead that waits goes cold. Suggested public reply:\n\n> "
                  + pub_link.format(name="") + "\n\nSuggested DM:\n\n> " + dm_text.format(name="").replace("\n", "\n> "))
        gh("POST", "/issues", {
            "title": f"New {word} lead on {net.title()}",
            "body": f"Someone commented {word} on {link}\n\nOpen the post, or our DMs, to see who it is and say hello yourself.\n\n{status}",
            "labels": ["lead"]})
        print(f"  lead: {net} {word.lower()} → dm={entry['dm']} public={'yes' if entry['public'] and not str(entry['public']).startswith('failed') else entry['public']}")
    if new:
        save_leads(book)
    if ig_tok and not ig_tok.startswith("IG"):
        try:
            follow_up(ig_tok, book)
        except ApiError as e:     # never let this stop the replies above
            print("Follow-ups: could not read conversations:", str(e)[:200])
            note_health("follow-ups", {"instagram": f"cannot read conversations: {str(e)[:120]}", "mode": FOLLOW})
    return True


def follow_up(token, book):
    """Carry on with people who answered our first DM. Rules and texts: bot/followup.py."""
    from followup import decide, when, NEXT, REMIND
    pg = fb_page(token)
    me = {pg["id"], str(IG_USER_ID)}
    _, _, r = http("GET", f"{FB}/{pg['id']}/conversations?" + urllib.parse.urlencode({
        "platform": "instagram", "fields": "id,updated_time,messages.limit(20){id,from,created_time,message}",
        "limit": 50, "access_token": pg["token"]}))
    now = dt.datetime.now(dt.timezone.utc)
    sent = book.setdefault("followed", {})
    count = {}
    for c in r.get("data", []):
        msgs = [{"from": "us" if str((m.get("from") or {}).get("id")) in me else (m.get("from") or {}).get("id"),
                 "at": when(m["created_time"]), "text": m.get("message")} for m in (c.get("messages") or {}).get("data", [])]
        act, kind = decide(msgs, "us", now)
        if kind is None:
            continue
        count[act or "finished"] = count.get(act or "finished", 0) + 1
        if act not in ("next", "remind") or FOLLOW != "live":
            continue
        key = hashlib.sha256(f"{c['id']}:{act}:{kind}".encode()).hexdigest()[:16]   # says nothing about who it is
        last = max(m["at"] for m in msgs if m["from"] != "us")
        if sent.get(key) and when(sent[key]) >= last:
            continue            # already sent for this answer, even if Instagram has not shown it yet
        to = next(m["from"] for m in msgs if m["from"] != "us")
        sent[key] = now.strftime("%Y-%m-%dT%H:%M:%S")
        save_leads(book)        # first write it down, then send: a crash can never send twice
        try:
            http("POST", f"{FB}/{pg['id']}/messages", data={
                "recipient": json.dumps({"id": to}), "messaging_type": "RESPONSE",
                "message": json.dumps({"text": (NEXT if act == "next" else REMIND)[kind]}), "access_token": pg["token"]})
            print(f"  follow-up sent: {act} ({kind})")
        except ApiError as e:
            print(f"  follow-up failed: {act} ({kind}):", str(e)[:150])
        if act == "next":
            gh("POST", "/issues", {"title": "Someone answered our Instagram message", "labels": ["lead"],
                                   "body": "A person who asked for something replied in our DMs. The bot has said thank you.\n\n"
                                           "Open Instagram messages and take it from here. Once you write, the bot stays quiet."})
    note_health("follow-ups", {"instagram": "ok", "mode": FOLLOW, "chats": count})
    print("Conversations from a keyword:", ", ".join(f"{k} {v}" for k, v in sorted(count.items())) or "none", f"({FOLLOW})")


def cmd_whoami():
    if os.environ.get("IG_TOKEN"):
        try:
            print("Instagram:", "@" + ig_me(os.environ["IG_TOKEN"]).get("username", "?"))
        except ApiError as e:
            print("Instagram: token problem:", e)
        tok = os.environ["IG_TOKEN"]
        if tok.startswith("EAA"):  # list what the token is allowed to do (never prints the token)
            try:
                d = ig_get(tok, "me/permissions").get("data", [])
                print("  permissions:", ", ".join(sorted(f"{p.get('permission')}({p.get('status')})" for p in d)) or "none listed")
            except ApiError as e:
                print("  could not read token permissions:", str(e)[:200])
    else:
        print("Instagram: no IG_TOKEN set")
    if os.environ.get("FB_PAGE_TOKEN"):
        try:
            print("Facebook Page:", fb_page(os.environ["FB_PAGE_TOKEN"]).get("name", "?"))
        except ApiError as e:
            print("Facebook: token problem:", e)
    else:
        print("Facebook: no FB_PAGE_TOKEN set (Instagram posts are not copied to the Page yet)")
    if os.environ.get("LINKEDIN_TOKEN"):
        try:
            print("LinkedIn:", li_me(os.environ["LINKEDIN_TOKEN"]).get("name", "?"))
        except ApiError as e:
            print("LinkedIn: token problem:", e)
    else:
        print("LinkedIn: no LINKEDIN_TOKEN set")
    if BUFFER_KEY:  # only looks, never posts; works before the switch is on, to test a new key
        try:
            print("Buffer:", buffer_status(BUFFER_KEY))
        except Exception as e:  # noqa: BLE001
            print("Buffer: problem:", str(e)[:300])
    elif os.environ.get("LINKEDIN_VIA_BUFFER", "").strip() == "1":
        print("Buffer: LINKEDIN_VIA_BUFFER is 1 but there is no BUFFER_API_KEY")
    print("LinkedIn posts go to:", "the company Page, through Buffer" if LI_VIA_BUFFER
          else "the company Page" if LI_COMPANY_READY else "the founder's profile")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["check", "dry", "preview", "post", "report", "whoami", "leads", "wait"])
    ap.add_argument("--date", help="pretend today is YYYY-MM-DD (dry runs)")
    ap.add_argument("--now", help="pretend the time is YYYY-MM-DDTHH:MM IST (testing)")
    a = ap.parse_args()
    posts = load()
    day = dt.date.fromisoformat(a.date) if a.date else today_ist()
    if a.mode == "check":
        sys.exit(0 if cmd_check(posts) else 1)
    if a.mode == "dry":
        due = due_posts(posts, day)
        print(f"Due on {day}: {len(due)}")
        now = dt.datetime.combine(day, dt.time(21, 0), IST)
        for p, key in due_jobs([json.loads(json.dumps(x)) for x in posts], now):
            print(f"  {p['id']} → {key}")
        for p in due:
            print(f"\n=== {p['id']} → {p['platform']} | image: {p.get('image') or 'none'}")
            print("problems: " + ("; ".join(problems(p)) or "none"))
            print(ig_caption(p) if p["platform"] == "instagram" else plain_text(p["caption"], tags(p)) if LI_VIA_BUFFER else li_text(p))
        return
    if a.mode == "wait":
        print(wait_seconds(posts, dt.datetime.fromisoformat(a.now).replace(tzinfo=IST) if a.now else now_ist()))
        return
    if a.mode == "whoami":
        return cmd_whoami()
    if a.mode == "leads":
        return cmd_leads()
    if a.mode == "preview":
        return cmd_preview(posts)
    if a.mode == "post":
        now = dt.datetime.fromisoformat(a.now).replace(tzinfo=IST) if a.now else now_ist()
        # a post that couldn't go out is retried on the next run and opens a bot-alert issue when it needs a person,
        # so the run itself stays green; a crash in the code still fails the run
        if not cmd_post(posts, now):
            print("Some jobs did not go out this run; they are retried automatically (see bot-alert issues if any).")
    if a.mode == "report":
        cmd_report(posts)


if __name__ == "__main__":
    main()
