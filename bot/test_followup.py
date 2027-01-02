"""python bot/test_followup.py   (no network)"""
import datetime as dt
from followup import decide, FIRST, NEXT, REMIND

NOW = dt.datetime(2027, 1, 3, 12, 0, tzinfo=dt.timezone.utc)
ME = "page"
ago = lambda h: NOW - dt.timedelta(hours=h)
us = lambda h, t: {"from": ME, "at": ago(h), "text": t}
they = lambda h, t="yes": {"from": "them", "at": ago(h), "text": t}
FA = "Hi! " + FIRST["audit"] + ". Here it is"
CASES = [
    ("never wrote to us through a keyword", [they(1)], None),
    ("first DM sent, no answer", [us(5, FA)], "waiting"),
    ("first DM sent 3 days ago, no answer", [us(72, FA)], "waiting"),
    ("they answered", [us(5, FA), they(1)], "next"),
    ("they answered with only a photo", [us(5, FA), they(1, None)], "next"),
    ("they answered too long ago", [us(60, FA), they(30)], None),
    ("23 hours is already closed", [us(60, FA), they(23)], None),
    ("next step sent, too early to remind", [us(9, FA), they(5), us(4, NEXT["audit"])], None),
    ("next step sent, quiet for 20 hours", [us(30, FA), they(21), us(20.5, NEXT["audit"])], "remind"),
    ("never remind twice", [us(30, FA), they(22), us(21, NEXT["audit"]), us(1, REMIND["audit"])], None),
    ("they wrote again, so no reminder", [us(40, FA), they(30), us(29, NEXT["audit"]), they(21)], None),
    ("they said stop", [us(5, FA), they(1, "please stop")], None),
    ("they said not interested", [us(5, FA), they(1, "Not interested")], None),
    ("Maruthi answered by hand", [us(5, FA), they(3), us(2, "Hello, Maruthi here")], "human"),
    ("messages come newest first", [they(1), us(5, FA)], "next"),
    ("an old chat before the keyword does not count", [they(90), us(80, "Hello, Maruthi here"), us(5, FA), they(1)], "next"),
]
bad = 0
for name, msgs, want in CASES:
    got = decide(msgs, ME, NOW)[0]
    bad += got != want
    print("ok  " if got == want else "FAIL", name, "->", got, "" if got == want else f"(wanted {want})")
for k in FIRST:
    got = decide([us(2, "Hi! " + FIRST[k].upper()), they(1)], ME, NOW)
    bad += got != ("next", k)
print("all kinds checked;", bad, "failed")
raise SystemExit(bool(bad))
