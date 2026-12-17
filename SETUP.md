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

## Step 7: Copy every Instagram post to the Facebook Page (5 min, once)
The bot posts each carousel and reel to the **Marti Digital Media** Facebook Page as well, at the same time as Instagram. It needs one Page token. Made this way, the token **never expires**.

1. Open **developers.facebook.com/tools/explorer**. Top right: **Meta App** = *Marti Social Bot*.
2. **User or Page** → *Get User Access Token*. Under **Permissions** add `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`. Click **Generate Access Token**, and in the Facebook window choose **Marti Digital Media** and allow.
3. Click the **ⓘ** next to the token → **Open in Access Token Tool** → **Extend Access Token** (bottom). Copy the new long-lived token.
4. Back in the Explorer, paste that token into the **Access Token** box, type `me/accounts` in the query bar and click **Submit**. In the answer, find *Marti Digital Media* and copy its `access_token` (the long text after it, without the quotes).
5. GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**: name `FB_PAGE_TOKEN`, value = that token.
6. **Actions → Post to Instagram, Facebook and LinkedIn → Run workflow** with mode `whoami`. It should print `Facebook Page: Marti Digital Media`.

Never paste a token into chat, an issue or a file. Only into the GitHub secret.

## Day to day (optional)
- **Previews:** GitHub emails you each evening. Install the GitHub mobile app to see them faster.
- **Stop one post:** open its preview issue and add the label **`stop`** before 9 AM.
- **Pause everything:** repo → **Actions → Post to Instagram, Facebook and LinkedIn → ⋯ → Disable workflow**.
- **Alerts:** if anything fails, the bot opens an issue (GitHub emails you) saying what to do.

## Reconnect a platform
- **LinkedIn (every ~60 days):** repeat Step 3.5, then update the `LINKEDIN_TOKEN` secret (Settings → Secrets → pencil icon). The bot opens a "Reconnect LinkedIn" issue when it's needed.
- **Facebook:** only if you change your Facebook password or remove the app. Repeat Step 7.
- **Instagram:** only if you skipped Step 5, or changed your password. Repeat Step 2.5 and update `IG_TOKEN`.

## What the bot can't do (platform limits)
- Change your profile photo, bio or logo. Do that once by hand.
- Run paid ads.
- Post to the LinkedIn **company page**. That needs LinkedIn's partner approval; we can apply once Marti is a registered business. Personal-profile posts reach more people anyway.
