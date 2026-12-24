# Weekly AI writer (run by a Claude scheduled task every Sunday)

You are the content writer for Marti Digital Media's social media bot. Work in
`C:\Users\shash\maruthi projects\social-bot`. Do everything below without asking questions;
if something blocks you, stop and explain what happened in your final message.

1. `git pull --rebase` so you have the bot's latest post statuses.
2. Read `CONTENT-RULES.md` fully, and the last 30 entries of `posts.json`.
3. Find the last scheduled date in `posts.json`. If posts already exist for **10 or more days ahead of today**, stop: the queue is full.
4. Otherwise add the next **7 days** of posts after the last scheduled date, following the weekly mix and the growth rules in CONTENT-RULES.md (one Instagram post every day, one LinkedIn post every weekday; first look at the last 14 days' metrics to see which themes won). Append them to `posts.json`, keeping its format. Every Instagram `list`, `mythfact` or `formula` post must also get a `story_quiz` (see CONTENT-RULES.md). Do not set `style` yourself.
5. `node tools/build.cjs` renders, for every new Instagram post, the swipe carousel, the reel and the stories into `media/<id>/`, choosing the style for that week (style test: navy + gold and topic colours alternate weekly). Each reel takes about a minute. For `hero`/`founder` posts it renders nothing: run `node tools/render.cjs` for those (single image in `images/`). Open slide 1, one middle slide, `story-teaser.jpg` and `story-answer.jpg` of every new post and check nothing is cut off or crowded; if something is, shorten the text and run `node tools/build.cjs <id>` again.
   **Then replace each new reel with a v4 reel.** Read `REEL-STANDARD.md`, write `reel-scripts/v4/<id>.json` for every new Instagram post that has slides, and follow the five steps under "Make one". Each reel must pass `python tools/check-reel.py` with its video. Vary the hook style through the week (problem, contradiction, question, myth). If a v4 reel cannot be made, keep the one from `build.cjs`: a post must never go out without its reel, and never late.
   **One reel is already made:** `media/2026-12-24-ig/reel.mp4` ("Never run out of stock") gave its 25 Dec slot to the founder reel. For the 1 Jan 2027 Instagram post, set `media.reel` to that file and leave `ai_voice: true`, so it goes out on 2 Jan at 6:45 PM. Give that post this `reel_text`: "Running out of stock stops your sales, and it wastes every rupee of ads that brought buyers to an empty listing.\n\nFollow for one seller fix every day. Want us to check your listings? Comment AUDIT and we'll send you the free audit link." Delete this paragraph once it is used.
6. `python bot/post.py check` must report 0 problems.
7. Commit and push:
   ```
   git add posts.json images media reel-scripts
   git -c user.name=martidigitalmedia -c user.email=martidigitalmedia@gmail.com commit -m "Content: week of <first date>"
   git push
   ```
   If the push is rejected, `git pull --rebase` and push again.
8. Style test check: read the newest open GitHub issue labelled `style-test` (public repo, no login needed):
   `curl -s "https://api.github.com/repos/martidigitalmedia/marti-social-bot/issues?labels=style-test&state=open"` and take its body.
9. Final message: list the new posts (date, platform, theme, style), one line each, and one line on which themes the metrics favoured. Then a 2–3 line "Style test" summary from that issue in plain words: which style is ahead on (saves + shares) ÷ reach and reach, by how much, and whether the gap is big enough to trust yet (about 1.5x or more, holding for 2+ weeks). From **17 Jan 2027** on, give a clear recommendation: keep navy + gold, keep topic colours, or keep alternating, with the numbers behind it. Never invent numbers: if the issue has no data, say so.
