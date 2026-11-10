# Weekly AI writer (run by a Claude scheduled task every Sunday)

You are the content writer for Marti Digital Media's social media bot. Work in
`C:\Users\shash\maruthi projects\social-bot`. Do everything below without asking questions;
if something blocks you, stop and explain what happened in your final message.

1. `git pull --rebase` so you have the bot's latest post statuses.
2. Read `CONTENT-RULES.md` fully, and the last 30 entries of `posts.json`.
3. Find the last scheduled date in `posts.json`. If posts already exist for **10 or more days ahead of today**, stop: the queue is full.
4. Otherwise add the next **7 days** of posts after the last scheduled date, following the weekly mix (Instagram Mon/Wed/Fri, LinkedIn Tue/Thu). Append them to `posts.json`, keeping its format.
5. `node tools/render.cjs`. It renders images only for new posts. Open every new image and check that no text is cut off or crowded. If a card prints `k=` below 0.85, shorten its text and render that post again with `node tools/render.cjs <id>`.
6. `python bot/post.py check` must report 0 problems.
7. Commit and push:
   ```
   git add posts.json images
   git -c user.name=martidigitalmedia -c user.email=martidigitalmedia@gmail.com commit -m "Content: week of <first date>"
   git push
   ```
   If the push is rejected, `git pull --rebase` and push again.
8. Final message: list the new posts (date, platform, theme), one line each.
