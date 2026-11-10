# Marti social bot

Keeps Marti Digital Media's Instagram and LinkedIn running with no daily human work, using only the platforms' official free APIs.

- `posts.json`: the post queue (date, platform, caption, image). The bot marks each post as posted.
- `images/`: the post images (JPEG, 1080 × 1350).
- `bot/post.py`: publishes the day's posts and opens the evening preview issue. Standard-library Python.
- `bot/refresh.py`: renews the Instagram token weekly and checks LinkedIn.
- `tools/render.cjs`: draws the branded images (`npm install`, then `npm run render`).
- `CONTENT-RULES.md` / `WEEKLY-TASK.md`: what the weekly AI writer follows.
- `.github/workflows/`: the daily (9 AM / 6 PM IST) and weekly schedules.

Setup: see [SETUP.md](SETUP.md). Check the queue any time with `python bot/post.py check`, or preview a day with `python bot/post.py dry --date 2026-11-16`.
