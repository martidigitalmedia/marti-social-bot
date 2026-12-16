# Marti social bot

Keeps Marti Digital Media's Instagram and LinkedIn running with no daily human work, using only the platforms' official free APIs.

- `posts.json`: the post queue (date, platform, caption, image). The bot marks each post as posted.
- `images/`: single post images (JPEG, 1080 × 1350), used for hero/founder posts.
- `media/<post id>/`: carousel slides, reel and stories for each Instagram post (`node tools/build.cjs`).
- `bot/post.py`: publishes the day's posts and opens the evening preview issue. Standard-library Python.
- `bot/refresh.py`: renews the Instagram token weekly and checks LinkedIn.
- `tools/render.cjs`: draws the single branded images (`npm install`, then `npm run render`).
- `tools/studio.cjs` / `tools/build.cjs`: carousels, reels (with an original beat) and stories, in two styles: navy + gold and topic colours. Needs ffmpeg.
- `stats.json`: daily follower count, for the style test. Insights per post are saved in `posts.json` under `metrics`.
- `CONTENT-RULES.md` / `WEEKLY-TASK.md`: what the weekly AI writer follows.
- `.github/workflows/`: the schedules: 9 AM posts and reels, 6 PM preview issue, 7 PM stories, Sunday style-test report.

**Instagram rhythm per post:** teaser story the evening before (7 PM) → carousel + "new post" story (9 AM) → myth-or-fact story (7 PM) → reel + quiz answer story next morning (9 AM).

**Style test (14 Dec 2026 – 17 Jan 2027):** weeks alternate between navy + gold and topic colours. Every Sunday the bot opens a `style-test` issue comparing reach, saves, shares and followers.

Setup: see [SETUP.md](SETUP.md). Check the queue any time with `python bot/post.py check`, or preview a day with `python bot/post.py dry --date 2026-11-16`.
