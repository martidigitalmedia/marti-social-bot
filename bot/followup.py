"""Follow-up messages on Instagram, after someone comments a keyword and gets our first DM.

Meta's rule: a comment allows ONE private message. We may write again only after the person answers,
and only within 24 hours of their answer. So the first DM ends with an easy question, and this file
carries on when they reply:

  they reply            -> "thank you" + the next step, and the founder gets an alert
  20 hours of silence   -> one gentle reminder, then nothing more
  they say stop         -> nothing more
  a person from Marti answers by hand -> the bot steps back for good

The conversation itself is the record, so no name and no message is ever saved in this public repository.
decide() is pure (no network), so every rule is tested in test_followup.py.
"""
import datetime as dt
import re

WINDOW_H = 23          # Meta allows 24; stop an hour early
REMIND_H = 20          # one reminder, just before the window closes
STOP_RE = re.compile(r"\b(stop|unsubscribe|no thanks|not interested|don'?t (message|text))\b", re.I)

# The bot knows its own messages by these opening words. Keep them in step with the texts.
FIRST = {"audit": "Thanks for asking for the free audit", "kit": "free listing checklist", "ad": "see your product in an ad"}
NEXT = {
    "audit": ("Thank you! We read every reply here.\n\n"
              "Once you finish the audit, send us your score. We'll tell you the first thing to fix, free."),
    "kit": ("Thank you! We read every reply here.\n\n"
            "Want us to check one of your listings? Send the link here. We'll tell you the first thing to fix, free."),
    "ad": ("Thank you! We read every reply here.\n\n"
           "To make your ad, we need two things: one clear photo of your product, and your shop name. "
           "If you've sent both, you're done."),
}
REMIND = {
    "audit": "A quick reminder: your free audit takes 2 minutes. martidigitalmedia.com/audit\n\nStuck on a question? Ask us here.",
    "kit": "A quick reminder: send us one product link and we'll tell you the first thing to fix. It's free.",
    "ad": "A quick reminder: if you haven't sent them yet, we need one product photo and your shop name to make your ad.",
}


def when(ts):
    return dt.datetime.strptime(ts[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=dt.timezone.utc)


def decide(messages, me, now):
    """messages: [{from, at, text}] in any order. Returns (action, kind): action is next, remind, human, waiting or None."""
    msgs = sorted(messages, key=lambda m: m["at"])
    kind, start = None, None
    for i, m in enumerate(msgs):
        if m["from"] == me:
            for k, words in FIRST.items():
                if words.lower() in (m["text"] or "").lower():
                    kind, start = k, i          # the newest first DM counts
    if kind is None:
        return None, None
    after = msgs[start + 1:]
    theirs = [m for m in after if m["from"] != me]
    ours = [m["text"] or "" for m in after if m["from"] == me]
    if not theirs:
        return "waiting", kind
    if any(STOP_RE.search(m["text"] or "") for m in theirs):
        return None, kind
    bot = set(NEXT.values()) | set(REMIND.values())
    if any(t.strip() not in bot for t in ours):
        return "human", kind
    age = (now - theirs[-1]["at"]).total_seconds() / 3600
    if age >= WINDOW_H:
        return None, kind
    if NEXT[kind] not in ours:
        return "next", kind
    if REMIND[kind] not in ours and len(theirs) == 1 and age >= REMIND_H:
        return "remind", kind                   # they answered once and then went quiet
    return None, kind
