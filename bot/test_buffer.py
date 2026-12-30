"""Tests for posting to the LinkedIn company Page through Buffer. No network: every request is answered here.

  python bot/test_buffer.py
"""
import base64, contextlib, datetime as dt, importlib, io, json, os, sys, tempfile, unittest, urllib.error, urllib.request
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
KEY = "buf_test_key_not_real"
PAGE = {"id": "chan1", "name": "martidigitalmedia", "displayName": "Marti Digital Media", "service": "linkedin", "type": "page",
        "serviceId": "145616099", "isDisconnected": False, "isLocked": False}
PROFILE = dict(PAGE, id="chan2", type="profile", serviceId="abc")
LINK = "https://www.linkedin.com/feed/update/urn:li:share:1/"
NOW = dt.datetime(2026, 12, 30, 21, 0, tzinfo=dt.timezone(dt.timedelta(hours=5, minutes=30)))


def load(**env):
    clean = {k: v for k, v in os.environ.items() if not k.startswith(("LINKEDIN_", "BUFFER_", "IG_", "FB_", "GITHUB_", "GH_"))}
    with mock.patch.dict(os.environ, {**clean, **env}, clear=True):
        import post
        return importlib.reload(post)


class FakeBuffer:
    """Answers like api.buffer.com and uploads.buffer.com, and remembers every request."""
    def __init__(self, post, channels=(PAGE,), statuses=("sending", "sent"), recent=(), create=None, asset="ready"):
        self.post, self.channels, self.recent, self.create, self.asset = post, list(channels), list(recent), create, asset
        self.statuses, self.calls, self.created, self.uploads = list(statuses), [], [], []

    def __call__(self, method, url, *, json_body=None, headers=None, raw=None, data=None):
        self.calls.append((method, url))
        assert headers["Authorization"] == "Bearer " + KEY
        if url == "https://uploads.buffer.com/uploads":
            assert headers["Upload-Length"] == str(len(raw)) and headers["Tus-Resumable"] == "1.0.0"
            meta = dict(x.split(" ") for x in headers["Upload-Metadata"].split(","))
            assert base64.b64decode(meta["organizationId"]) == b"org1"
            self.uploads.append(base64.b64decode(meta["filename"]).decode())
            return 201, {}, {"id": f"asset{len(self.uploads)}", "status": self.asset}
        assert url == "https://api.buffer.com", url
        q, v = json_body["query"], json_body["variables"].get("input")
        return 200, {}, {"data": self.answer(q, v)}

    def node(self, status):
        return {"id": "post1", "text": "x", "status": status, "externalLink": LINK if status == "sent" else None,
                "error": {"message": "LinkedIn said no"} if status == "error" else None}

    def answer(self, q, v):
        if "organizations" in q:
            return {"account": {"organizations": [{"id": "org1"}]}}
        if "channels(" in q:
            return {"channels": [dict(c) for c in self.channels]}
        if "posts(" in q:
            assert v["filter"]["channelIds"] == ["chan1"] and v["organizationId"] == "org1"
            return {"posts": {"edges": [{"node": n} for n in self.recent]}}
        if "assets(" in q:
            return {"assets": {"edges": [{"node": {"id": v["ids"][0], "status": "ready"}}]}}
        if "createPost(" in q:
            self.created.append(v)
            if self.create:
                return self.create(self, v)
            return {"createPost": {"post": self.node(self.statuses.pop(0))}}
        if "post(" in q:
            s = self.statuses.pop(0) if len(self.statuses) > 1 else self.statuses[0]
            if isinstance(s, Exception):
                raise s
            return {"post": self.node(s)}
        raise AssertionError("unknown query " + q)


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        for n in ("a.jpg", "b.jpg", "r.mp4"):
            (Path(self.tmp.name) / n).write_bytes(n.encode() * 5)
        self.on()
        no_net = mock.patch("urllib.request.urlopen", side_effect=AssertionError("network used in a test"))
        no_net.start(); self.addCleanup(no_net.stop)

    def on(self, **env):
        self.post = load(**{"BUFFER_API_KEY": KEY, "LINKEDIN_VIA_BUFFER": "1", **env})
        self.post.ROOT = Path(self.tmp.name)
        self.post.time = mock.Mock(sleep=mock.Mock())

    def fake(self, **k):
        self.post.http = f = FakeBuffer(self.post, **k)
        return f

    def quiet(self, fn, *a):
        self.out = io.StringIO()
        with contextlib.redirect_stdout(self.out):
            return fn(*a)

    TEXT = {"id": "t", "platform": "linkedin", "date": "2026-12-30", "theme": "Prices", "caption": "Sell (more) #1 {now}", "hashtags": "#Amazon #Flipkart"}
    IG = {"id": "i", "platform": "instagram", "date": "2026-12-30", "theme": "Prices", "caption": "Line one.\n\nTwo.\n\nComment AUDIT for a check",
          "hashtags": "#Amazon", "image": "a.jpg", "media": {"slides": ["a.jpg", "b.jpg"], "reel": "r.mp4"}, "reel_title": "Reel title"}


class Publish(Base):
    def test_text(self):
        f = self.fake()
        self.assertEqual(self.quiet(self.post.li_publish, self.TEXT, KEY), ("post1", LINK))
        self.assertEqual(f.created, [{"channelId": "chan1", "text": "Sell (more) #1 {now}\n\n#Amazon #Flipkart",
                                      "schedulingType": "automatic", "mode": "shareNow", "assets": []}])
        self.assertEqual({u for _, u in f.calls}, {"https://api.buffer.com"})

    def test_single_image(self):
        f = self.fake()
        self.quiet(self.post.li_publish, dict(self.TEXT, image="a.jpg"), KEY)
        self.assertEqual(f.created[0]["assets"], [{"image": {"id": "asset1", "metadata": {"altText": "Prices"}}}])

    def test_carousel(self):
        f = self.fake()
        self.assertEqual(self.quiet(self.post.li_carousel_publish, self.IG, KEY), ("post1", LINK))
        self.assertEqual(f.uploads, ["a.jpg", "b.jpg"])
        self.assertEqual([a["image"]["metadata"]["altText"] for a in f.created[0]["assets"]], ["Prices, slide 1", "Prices, slide 2"])
        t = f.created[0]["text"]
        self.assertIn("https://martidigitalmedia.com/audit", t)
        for bad in ("first comment", "Comment AUDIT", "{hashtag", "\\"):
            self.assertNotIn(bad, t)
        self.assertTrue(t.endswith("#Amazon"))

    def test_video(self):
        f = self.fake(asset="processing")
        self.quiet(self.post.li_video_publish, dict(self.IG, ai_voice=True, reel_text="My (reel) #tag"), KEY)
        self.assertEqual(f.created[0]["assets"], [{"video": {"id": "asset1", "metadata": {"title": "Reel title"}}}])
        self.assertEqual(f.created[0]["text"], "My (reel) #tag\n\nFree audit: https://martidigitalmedia.com/audit\n\n" + self.post.AI_NOTE)
        f = self.fake()
        self.quiet(self.post.li_video_publish, dict(self.IG, ai_voice=True), KEY)
        self.assertIn(self.post.AI_NOTE + "\n\n#Amazon", f.created[0]["text"])

    def test_text_limit(self):
        t = self.post.plain_text("word 😀 " * 600, "#a")
        self.assertLessEqual(len(t.encode("utf-16-le")) // 2, 3000)
        self.assertGreater(len(t), 2000)

    def test_still_sending_is_not_an_error(self):
        for statuses in (["sending", "sending"], ["sending", OSError("offline")]):
            f = self.fake(statuses=statuses)
            self.assertEqual(self.quiet(self.post.li_publish, self.TEXT, KEY), ("post1", ""))
            self.assertEqual(len(f.created), 1)

    def test_errors_raise(self):
        self.fake(statuses=["sending", "error"])
        with self.assertRaisesRegex(self.post.ApiError, "LinkedIn said no"):
            self.quiet(self.post.li_publish, self.TEXT, KEY)
        self.fake(create=lambda f, v: {"createPost": {"message": "Limit reached"}})
        with self.assertRaisesRegex(self.post.ApiError, "Limit reached"):
            self.quiet(self.post.li_publish, self.TEXT, KEY)
        self.post.http = lambda *a, **k: (200, {}, {"errors": [{"message": "Not authorized", "extensions": {"code": "UNAUTHORIZED"}}]})
        self.post._BUFFER_PAGE.clear()
        with self.assertRaises(self.post.ApiError) as e:
            self.quiet(self.post.li_publish, self.TEXT, KEY)
        self.assertEqual(e.exception.status, 401)

    def test_never_posts_the_same_text_again(self):
        for status in ("sent", "sending", "scheduled"):
            f = self.fake(recent=[{"id": "old", "text": "Sell (more)  #1 {now}\n#Amazon #Flipkart", "status": status, "externalLink": LINK}])
            self.quiet(self.post.li_publish, self.TEXT, KEY)
            self.assertEqual((f.created, f.uploads), ([], []))
        f = self.fake(recent=[{"id": "old", "text": self.post.plain_text(self.TEXT["caption"], self.TEXT["hashtags"]), "status": "error"}])
        self.quiet(self.post.li_publish, self.TEXT, KEY)
        self.assertEqual(len(f.created), 1)


class Channel(Base):
    def refused(self, channels, why):
        f = self.fake(channels=channels)
        with self.assertRaisesRegex(self.post.ApiError, why):
            self.quiet(self.post.li_publish, self.TEXT, KEY)
        self.assertEqual((f.created, f.uploads), ([], []))

    def test_refused(self):
        self.refused([PROFILE], "0 LinkedIn Pages")
        self.refused([dict(PAGE, displayName="Other", serviceId="9")], "0 LinkedIn Pages")
        self.refused([dict(PAGE, service="facebook")], "0 LinkedIn Pages")
        self.refused([PAGE, dict(PAGE, id="chan9")], "2 LinkedIn Pages")
        self.refused([dict(PAGE, isDisconnected=True)], "disconnected")
        self.refused([dict(PAGE, isLocked=True)], "locked")
        self.on(BUFFER_CHANNEL_ID="chan2")
        self.refused([PAGE, PROFILE], "not a LinkedIn Page")
        self.on(BUFFER_CHANNEL_ID="gone")
        self.refused([PAGE], "no channel")

    def test_chosen_id(self):
        self.on(BUFFER_CHANNEL_ID="chan1")
        f = self.fake(channels=[PROFILE, dict(PAGE, displayName="Renamed", serviceId="9")])
        self.quiet(self.post.li_publish, self.TEXT, KEY)
        self.assertEqual(f.created[0]["channelId"], "chan1")

    def test_whoami_only_looks(self):
        self.on(LINKEDIN_VIA_BUFFER="")   # a new key can be checked before the switch is on
        f = self.fake()
        self.quiet(self.post.cmd_whoami)
        self.assertIn("Buffer: Marti Digital Media (LinkedIn Page, channel chan1), 0 recent", self.out.getvalue())
        self.assertIn("LinkedIn posts go to: the founder's profile", self.out.getvalue())
        self.assertEqual((f.created, f.uploads), ([], []))
        self.assertNotIn(KEY, self.out.getvalue())


class Loop(Base):
    """The whole posting run."""
    def run_bot(self, posts, times=1):
        self.post.save = lambda p: None
        self.post.gh = lambda *a, **k: []
        self.post.alert = lambda *a: self.alerts.append(a)
        self.post.now_ist = lambda: NOW
        self.alerts = []
        for _ in range(times):
            self.quiet(self.post.cmd_post, posts, NOW)

    def items(self, **k):
        return [json.loads(json.dumps(dict(self.IG, posted={"at": "2026-12-30T07:00+05:30", "id": "1"}, **k)))]

    def test_done_items_stay_done(self):
        self.assertTrue(self.post.LI_ON)
        f = self.fake()
        self.run_bot(self.items(done={"li_carousel": {"at": "2026-12-30T12:30+05:30", "id": "urn:li:share:7"}}))
        self.assertEqual(f.calls, [])

    def test_posts_once(self):
        f, posts = self.fake(statuses=["sending", "sending"]), self.items()
        self.run_bot(posts, times=3)
        self.assertEqual(len(f.created), 1)
        self.assertEqual(posts[0]["done"]["li_carousel"]["id"], "post1")

    def test_lost_answer_is_not_posted_twice(self):
        def lost(f, v):   # Buffer took the post, but the answer never arrived
            f.recent.append(dict(f.node("sent"), text=v["text"]))
            raise self.post.ApiError(502, "bad gateway", "https://api.buffer.com")
        f, posts = self.fake(create=lost), self.items()
        self.run_bot(posts)
        self.assertEqual(len(f.created), 1)
        self.assertEqual(posts[0]["done"]["li_carousel"]["link"], LINK)

    def test_rejected_key(self):
        def http(*a, **k):
            raise self.post.ApiError(401, "Unauthorized " + KEY, "https://api.buffer.com")
        self.post.http = http
        posts = [dict(self.TEXT)]
        self.run_bot(posts)
        self.assertEqual(self.alerts[0][0], "Reconnect Buffer (LinkedIn Page)")
        self.assertNotIn(KEY, json.dumps(posts) + self.out.getvalue() + str(self.alerts))
        self.assertFalse(posts[0].get("posted"))


class RealHttp(Base):
    def test_key_never_in_errors(self):
        err = urllib.error.HTTPError("https://api.buffer.com", 403, "no", {}, io.BytesIO(b'{"error":"insufficient_scope","requiredScopes":["assets:write"]}'))
        with mock.patch("urllib.request.urlopen", side_effect=err) as u, self.assertRaises(self.post.ApiError) as e:
            self.post.buffer_page(KEY)
        self.assertEqual(u.call_args[0][0].get_header("Authorization"), "Bearer " + KEY)
        self.assertIn("assets:write", str(e.exception)); self.assertNotIn(KEY, str(e.exception))
        with mock.patch("urllib.request.urlopen", side_effect=ValueError(f"Invalid header value b'Bearer {KEY}'")), self.assertRaises(self.post.ApiError) as e:
            self.post.buffer_page(KEY)
        self.assertNotIn(KEY, str(e.exception)); self.assertIsNone(e.exception.__cause__)


class Switch(Base):
    def test_needs_key_and_switch(self):
        for env in ({}, {"BUFFER_API_KEY": KEY}, {"LINKEDIN_VIA_BUFFER": "1"}, {"BUFFER_API_KEY": KEY, "LINKEDIN_VIA_BUFFER": "0"}):
            m = load(**env)
            self.assertFalse(m.LI_VIA_BUFFER); self.assertFalse(m.LI_ON)
            self.assertTrue(load(LINKEDIN_TOKEN="x", **env).LI_ON)


if __name__ == "__main__":
    unittest.main()
