# Marti reel standard (v4, from 23 Dec 2026)

Set by the founder: every reel must look top-tier and **win followers on Instagram, Facebook and LinkedIn**. The quality bar is our best website work: cinematic light, few words, depth, one italic accent. Every bot and every person making a reel follows this page. `tools/check-reel.py` enforces what a program can check.

## The 4 steps, in this order

| Step | Time | Job | Rule |
|---|---|---|---|
| **1. Hook** | 0 to 3 s | Stop the thumb | Full hook on screen in the very first frame, 11 spoken words at most. A problem, a surprise or a contradiction. Never a greeting, a logo or "in this video" |
| **2. Pain** | next 2 to 4 s | "That's me" | Show the seller's real moment: falling sales, no reply, not on page 1 |
| **3. Fix** | middle | Give something useful | 2 or 3 steps, one idea per shot, a new shot every 2 to 3 seconds. Show it, don't only say it |
| **4. Follow** | last 3 s | Win the follower | "One seller fix. Every day." with the Follow button. The free AUDIT line stays small underneath |

## Look and sound
- **One accent per shot:** one word or phrase in gold italic; everything else is plain and bold.
- **Text for phones:** 3 lines at most, 20 characters a line. Nothing important in the bottom 300 px or against the right edge, where the apps put their buttons.
- **Change the light every shot** (amber, blue, green, red), so two shots in a row never look alike.
- **Depth:** cards, phones and people sit in front of or behind each other.
- **Sound:** voice in front, music lower under the voice, an effect on every key word, about -14 LUFS. It must also make sense on mute.
- **Length:** 12 to 32 seconds. Shorter wins if nothing is lost.

## Trust rules (never broken)
- Facts only from the website. No invented results, clients, reviews or numbers. Made-up chats, listings and reviews carry the word "Example" on screen.
- The AI voice is disclosed (`ai_voice: true` in posts.json).
- **Founder's photo:** use the coat photo. Light, camera moves and background may change; the face, lips and body are never altered, and no voice pretends to be the founder. Don't use the event or lobby photos: a company name is readable on the badge.
- A reel with the founder needs the founder's OK before it is queued.

## Make one
1. Write `reel-scripts/v4/<post id>.json` (copy `2026-12-26-ig.json`). Visuals: `search`, `reviews`, `title`, `list`.
2. `python tools/check-reel.py reel-scripts/v4/<id>.json`
3. `node tools/reel4.mjs reel-pages/seller-fix.html reel-scripts/v4/<id>.json samples/v4/<id>.mp4 --still=0,1,3,5,7,9,11,13` and look at the `-sheet.jpg`.
4. The same command without `--still` renders the video (it waits by itself around posting times).
5. `python tools/check-reel.py reel-scripts/v4/<id>.json samples/v4/<id>.mp4`, then copy it to `media/<id>/reel.mp4` and set `ai_voice: true`, `reel_style: "v4"` and `reel_script` on the post.

A reel that needs its own caption (instead of the first paragraph of its post) gets `reel_text`, used word for word on all three platforms, and `reel_title` for LinkedIn.

## Measure
Every Sunday, compare reels by **followers gained, sends per reach and watch time**. Use the best hook style more and drop the weakest. Views alone don't count as a win.

## Posts follow the same standard
Since 24 Dec 2026 carousels use the same look as the founder reel. After `node tools/build.cjs <id> --no-reel` has made the stories, run:

```
python tools/carousel4.py <id>
```

It makes the cover from the reel's hook (or from the post's own `"cover"` lines), then one idea per slide, then Follow. 2 to 10 slides. Look at every slide before uploading.

- One idea per slide, 12 words at most. If it needs more, it is two slides.
- The cover must stop someone who has never heard of us: a problem or a question, never the topic's name.
- Festivals and big days: follow [EVENTS.md](EVENTS.md).

## Every reel and post must earn a send
Checked on 24 Dec 2026: 9 days, 1 share. Shares are what put us in front of people who don't know us.
- Before writing, finish this sentence: "Someone would send this to ___ because ___." If you can't, choose another idea.
- The caption always has a send line ("Know a seller with this problem? Send them this reel.") and a follow line. The bot adds both, unless the reel has its own `reel_text`; then write them yourself.
- One ask on screen at the end: Follow. AUDIT stays small below it.
- **CHECKLIST is on** (founder approved, 24 Dec 2026). The bot adds the line to daily Instagram reel captions and sends `magnets/listing-checklist.pdf` to anyone who comments it. Never ask for CHECKLIST on Facebook or LinkedIn: comments there aren't answered by the bot. `KIT_ON = False` in `bot/post.py` stops it.
