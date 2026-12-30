# Marti social bot: one-time setup (about 45 minutes)

After this, Instagram and LinkedIn run on their own. **You never share a password with anyone, including Claude.** You sign in on Instagram's and LinkedIn's own pages, click **Allow**, and paste the resulting "access token" straight into GitHub's locked Secrets page.

## How it works
| When | What happens | Where |
|---|---|---|
| Sunday | Claude writes next week's 5 posts and images, checks them, and pushes them to GitHub | Your PC (Claude scheduled task; PC must be on) |
| 6 PM daily | A **preview** of tomorrow's post appears as a GitHub issue, and GitHub emails you | GitHub (free) |
| 9 AM daily | The bot publishes today's post on Instagram or LinkedIn | GitHub (free, runs even if your PC is off) |
| Monday | The bot renews the Instagram token and checks LinkedIn still works | GitHub (free) |

Cost: ₹0. GitHub Actions is free for public repositories. The Meta and LinkedIn APIs are free.

---

## Step 1: Instagram Business account (5 min)
Instagram app → **Settings → Account type and tools → Switch to professional account → Business** → category **Marketing Agency**.
Then set up the profile using the **Profile setup** tab in `content-engine/Marti-Content-Calendar.xlsx`.

## Step 2: Meta app for Instagram (15 min)
1. Go to **developers.facebook.com** and sign in with your Facebook account. If asked, register as a developer (free).
2. **My Apps → Create app**. Name: `Marti Social Bot`. Use case: **Manage messaging & content on Instagram**.
3. In the app, open **Instagram → API setup with Instagram business login**.
4. **App roles → Roles → Add people → Instagram Tester**, and enter your Instagram username.
   Then in the Instagram app: **Settings → Apps and websites → Tester invites → Accept**.
5. Back in **API setup with Instagram business login**, click **Generate token** next to your account. Sign in on Instagram's page and click **Allow**. Make sure the permissions include **instagram_business_basic** and **instagram_business_content_publish**.
6. Copy the token, and go straight to Step 4. Don't save it in a file or chat.

## Step 3: LinkedIn app (10 min)
*Done 17 Dec 2026: company page `linkedin.com/company/martidigitalmedia` (id 145616099), app **Marti Social Bot** (id 264660811, client ID `86gw65v7c7xg5r`), Share on LinkedIn added. Token page: `https://www.linkedin.com/developers/tools/oauth/token-generator?clientId=86gw65v7c7xg5r`. Still to do: the page admin approves the app verification (3), and the token (5) goes into the `LINKEDIN_TOKEN` secret.*

1. Create the **Marti Digital Media company page** first (`LINKEDIN-PROFILE.md`, Step 7). LinkedIn requires every app to belong to a page.
2. Go to **linkedin.com/developers → Create app**. Name: `Marti Social Bot`, LinkedIn Page: Marti Digital Media, logo: `site/brand-kit/marti-profile-photo-1080.png`.
3. On the page's admin side, approve the app verification request.
4. In the app, open **Products** and request **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**. Both are self-serve and usually approved instantly.
5. Open **Docs and tools → OAuth Token Tools → Create token**. Choose your app and tick **openid**, **profile** and **w_member_social**. Sign in, click **Allow**, and copy the token.
   *If you can't find that tool:* in the app's **Auth** tab, add the redirect URL `http://localhost:8765/callback`, then run `python bot/connect_linkedin.py` on your PC. It opens LinkedIn's sign-in and shows the token only in your terminal.

## Step 4: GitHub (10 min)
1. Signed in as **martidigitalmedia** on github.com: **New repository** → name `marti-social-bot` → **Public** → don't add a README → **Create**. Then tell Claude "Commit and push the bot" and it will upload the code.
   *Public* keeps GitHub Actions free and lets Instagram fetch the images. Only posts and code are public. Tokens are never in the repo.
2. In the repo: **Settings → Secrets and variables → Actions → New repository secret**. Add:
   | Name | Value |
   |---|---|
   | `IG_TOKEN` | the Instagram token from Step 2 |
   | `LINKEDIN_TOKEN` | the LinkedIn token from Step 3 |

## Step 5: Let the bot renew Instagram by itself (5 min, recommended)
1. github.com → your photo → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name `marti-bot-secrets`. Expiration: the longest allowed. Repository access: **Only select repositories → marti-social-bot**. Permissions: **Secrets → Read and write**.
3. Copy it into a new repository secret named **`GH_PAT`**. Set a calendar reminder to renew it before it expires.

## Step 6: Test (2 min)
Repo → **Actions → Post to Instagram, Facebook and LinkedIn → Run workflow** → mode **whoami** → **Run**. Open the run: it should print your Instagram username and your LinkedIn name. Done: from now on it runs by itself.

---

## Step 7: One never-expiring token for Instagram and Facebook (done 17 Dec 2026)
The bot uses a **system user** called *Marti Bot* in the **marti_digitalmedia** business portfolio
(the portfolio that owns the Facebook Page and @marti_digitalmedia). Its token never expires.

Marti Bot has only what it needs: Page and Instagram *Content, Community activity, Messages, Insights*,
and the *Test app* role on Marti Social Bot. **No ads or money access.**

To make a new token (only if it was revoked):
1. business.facebook.com → **Settings** (portfolio *marti_digitalmedia*) → **Users → System users → Marti Bot → Generate token**.
2. App: *Marti Social Bot*. Expiry: **Never**. Permissions: `instagram_basic`, `instagram_content_publish`,
   `instagram_manage_comments`, `instagram_manage_insights`, `instagram_manage_messages`, `pages_show_list`,
   `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `business_management`.
3. Copy the token and paste the **same value** into two GitHub secrets: `IG_TOKEN` and `FB_PAGE_TOKEN`.
4. **Actions → Run workflow** with mode `whoami`: it should print the Instagram account and `Facebook Page: Marti Digital Media`.

Never paste a token into chat, an issue or a file. Only into the GitHub secrets.

## LinkedIn company Page (through Buffer)
LinkedIn lets only registered businesses post to a Page with their own app, so the bot can use Buffer's free plan instead.
1. In Buffer, connect the **Marti Digital Media** LinkedIn **Page** (the bot refuses a personal profile).
2. Buffer → **Settings → API** → new key with these permissions: `account:read`, `posts:read`, `posts:write`, `assets:read`, `assets:write`. They can't be added to a key later.
3. Paste the key into a new GitHub **secret** `BUFFER_API_KEY`. Nothing changes yet.
4. **Run workflow** with mode `whoami`: it only looks, and should print `Buffer: Marti Digital Media (LinkedIn Page, ...)`.
5. Add the repository **variable** `LINKEDIN_VIA_BUFFER` = `1`. From the next run every new LinkedIn post goes to the Page. Posts that already went out are not posted again. Set it to `0` to go back to the profile.

If Buffer ever holds two Pages with the same name, put the right channel id in the variable `BUFFER_CHANNEL_ID`.

## Twice a day everywhere (since 21 Dec 2026)
- Instagram: carousel 7 AM, reel 6:45 PM, plus stories.
- Facebook Page: the same carousel and reel, plus the "new post" story (7 AM) and the "DM us AUDIT" story (6:45 PM).
- LinkedIn: founder post 9 AM on weekdays, the Instagram carousel as a multi-image post at 12:30 PM (from 22 Dec), and the reel as a video at 6:45 PM. LinkedIn posts are kept at least 90 minutes apart.
- Facebook: every carousel and single image is a real Page post (photos attached to a post), never a bare photo upload. Each run saves how Facebook shows the posts in `stats.json` (`facebook_check`).
- Page stories, LinkedIn carousels and LinkedIn videos are extras: if one fails, the bot tries again on the next 2 runs, then drops it. It never opens an alert or turns a run red for them. `tries` and `gave_up` in posts.json show what happened.
- GitHub often drops or delays scheduled runs by hours, so the workflow also has backup runs at odd minutes. A backup run only publishes what is already due; it never posts early or twice.

## AUDIT leads (every 30 minutes)
The **Catch AUDIT leads** workflow reads comments on the last 30 days of Instagram and Facebook posts. Any comment with the word **AUDIT** that we haven't answered opens a GitHub issue labelled `lead` (GitHub emails you), with a suggested public reply and DM. Each comment alerts once (`leads.json` remembers it).
- **Now (draft):** you answer each lead by hand from the issue. Close the issue when done.
- **Auto-answer:** repo → Settings → Secrets and variables → Actions → **Variables** → New variable `AUDIT_REPLIES` = `live`. The bot then sends the DM with the audit link and a short public reply itself, and the issue says what it sent. The DM needs Meta's messaging permission to be approved for the public; until then the bot falls back to a public reply with the link.

## Day to day (optional)
- **Previews:** GitHub emails you each evening. Install the GitHub mobile app to see them faster.
- **Stop one post:** open its preview issue and add the label **`stop`** before 9 AM.
- **Pause everything:** repo → **Actions → Post to Instagram, Facebook and LinkedIn → ⋯ → Disable workflow**.
- **Alerts:** if anything fails, the bot opens an issue (GitHub emails you) saying what to do.

## Reconnect a platform
- **LinkedIn (every ~60 days):** repeat Step 3.5, then update the `LINKEDIN_TOKEN` secret (Settings → Secrets → pencil icon). The bot opens a "Reconnect LinkedIn" issue when it's needed.
- **Buffer (LinkedIn Page):** at buffer.com, reconnect the Page if it says so. If the key was rejected, make a new one (see "LinkedIn company Page") and update the `BUFFER_API_KEY` secret.
- **Facebook / Instagram:** the Marti Bot token never expires. Only if it is revoked, repeat Step 7.
- **Instagram:** only if you skipped Step 5, or changed your password. Repeat Step 2.5 and update `IG_TOKEN`.

## What the bot can't do (platform limits)
- Change your profile photo, bio or logo. Do that once by hand.
- Run paid ads.
- Post to the LinkedIn **company page** directly (through Buffer it can, see above). That needs LinkedIn's partner approval; we can apply once Marti is a registered business. Personal-profile posts reach more people anyway.
