# Instagram Reel Comment → DM Bot (free, with follow-gate)

Someone comments a keyword (e.g. "LINK") on your reel →
1. the bot replies "Sent you a DM! 📩" under their comment,
2. DMs them a message with a button ("Send me the link"),
3. when they tap it, the bot checks **whether they follow you**:
   - **following** → sends the resource,
   - **not following** → "Please follow me first" + an **"I followed ✅"** button; tapping it re-checks, and once they follow, the resource is sent.

Typing the keyword straight into your DMs triggers the same flow.

> **Why a button first?** Instagram only lets apps check "does this person follow me?" after the person interacts with the DM. That's why ManyChat and the like all use this button step.

Runs on Vercel's free Hobby plan + Meta's free Instagram API. Costs ₹0.

```
insta-comment-bot/
├─ api/webhook.js       ← Vercel endpoint Meta calls (verification + signature check)
├─ lib/bot.js           ← the flow: comment → opener → follow check → resource
├─ lib/instagram.js     ← Instagram Graph API calls
├─ web/                 ← the dashboard (React + TypeScript + Tailwind, built into dist/)
├─ api/auth.js, data.js, media.js, accounts.js  ← dashboard API (password-protected)
├─ api/mcp.js, lib/claude-tools.js  ← lets Claude Code manage InstaDM (key-protected)
├─ lib/posts.js, api/schedule*.js, api/upload.js, lib/drive.js  ← scheduled posts
├─ lib/youtube.js, api/youtube.js  ← connecting YouTube and uploading to it
├─ lib/accounts.js      ← the connected Instagram accounts (tokens encrypted)
├─ lib/store.js         ← Upstash Redis storage (automations, stats, activity)
├─ config.js            ← fallback rules used until storage is connected
└─ scripts/test-*.mjs   ← `npm test` simulates the whole flow offline
```

---

## Dashboard

Open your Vercel URL (e.g. `https://instadm-psi.vercel.app`) and log in to manage everything without touching code:

- **Schedule**: plan a post once and it goes out on Instagram and YouTube. The week board shows what goes out at each of your posting times (change them with **Posting times**). Click a free slot to fill it, or drag a post to another time.
- **Instagram**: your reels and posts with views, likes, comments, shares and saves, what goes out next, and an auto-DM button on each. Posts without an auto-DM are left alone.
- **YouTube**: your channel's videos with views, likes and comments, and whether each is public, scheduled or private.
- **Automations**: per reel or for all posts (with exclusions), keywords or any comment, random public replies, opening DM + button, followers-only gate, and up to 10 resources sent as link buttons or text. Live phone preview while editing.
- **Activity**: every DM the bot sent, with Instagram's error message if one failed.
- **Overview**: totals for 7, 30 or 90 days compared with the period before, a daily chart, health checks, top auto-DMs and reels that still need one. Days follow `STATS_TIMEZONE` (default Asia/Kolkata).
- **Search** (Ctrl+K): jump to any page, auto-DM, reel or account.
- **Settings**: pause-all switch and connection details. Light/dark mode is the button at the top right.

### Dashboard setup (one time)
1. **Password**: Vercel → project → Settings → Environment Variables → add `DASHBOARD_PASSWORD` (anything long; the one in your local `.env` works).
2. **Storage** (free): Vercel → project → **Storage** → **Create Database** → **Upstash (Redis)** → free plan → connect it to this project. Vercel adds `KV_REST_API_URL` / `KV_REST_API_TOKEN` automatically.
3. **Redeploy** (Deployments → ⋯ → Redeploy).

Until storage is connected, the bot uses the fallback rules in `config.js` and dashboard changes are not saved.

Preview locally: `npm install`, `npm run build`, then `npm run local` (http://localhost:3000, uses your `.env`, keeps data in memory). For live reload while editing, run `npm run dev` beside it and open the address it prints. Vercel runs the build by itself on every push.

The dashboard has its own components in `web/src/ui`, built on [React Aria](https://react-aria.adobe.com). Use them instead of making new controls. Every colour, size and corner is set once at the top of `web/src/index.css`, for light and for dark; use those names (`bg-surface`, `text-fg-2`, `bg-accent`, …) and both themes keep working.

---

## Several Instagram accounts

One dashboard and one Meta app can run many accounts. Pick the account in the menu at the top; each has its own reels, auto-DMs, activity and pause switch.

To add one (dashboard → **Accounts**):
1. It must be a Professional account, with **Connected tools → Allow access to messages** on.
2. Meta app → **App roles → Instagram Tester** → add it; its owner accepts the invite. (Not needed once the app has Advanced Access through App Review.)
3. Meta app → API setup → **Add account** → log in as that account → turn on its webhook subscription → **Generate token**.
4. Paste the token and account ID in **Accounts**.

The account in `IG_USER_ID` / `IG_ACCESS_TOKEN` is always included. Pasting a newer token for it in **Accounts** replaces the one from Vercel, with no redeploy.

**Separate logins.** Your `DASHBOARD_PASSWORD` opens every account. To let someone manage just one, open **Accounts → ⋮ → Give it its own login** and send them the link and password. The server only lets that login see and change its own account; it can't add or remove accounts or use the Claude Code key. Making a new password, or turning the login off, logs that person out at once.

**Copy to another account** (in an auto-DM's ⋮ menu) makes a switched-off copy; choose that account's reels, then turn it on.

## Scheduled posts

Dashboard → **Schedule → Schedule a post**. Add a photo, video (reel), several files (carousel) or a story, write the caption, choose a time, and it's posted for you. You can link an auto-DM: it's added to the new post and switched on when the post goes out.

Set up once:

1. **File storage:** Vercel → your project → **Storage → Create → Blob**, with **Public** access and the read-write token (`BLOB_READ_WRITE_TOKEN`), then redeploy. Without it you can only schedule files by direct public link. Google Drive share links ("Anyone with the link") also need it: Drive blocks services like Instagram, so InstaDM copies the file first. Files are deleted once they're posted.
2. **Permission:** each account's token needs content publishing (`instagram_business_content_publish`, or `instagram_content_publish` for Facebook-login tokens). Make a new token with it and update it in **Accounts**.

How it works: Vercel checks every 15 minutes for posts due soon, has Instagram prepare them, and a queued message publishes each one at its time. If that message fails, the next check catches up. Temporary errors are retried; anything else is shown under **Failed** with the reason. A post missed by more than a day isn't sent.

Limits: photos are converted to JPEG with white borders if they're too tall or wide; reels 3 s to 15 min and 300 MB; story videos 60 s and 100 MB; 10 files per carousel. Music from Instagram's library, collaborators and filters can't be added this way. Free Vercel Blob holds 1 GB.

## YouTube

A new post goes to Instagram and YouTube unless you switch one off. The YouTube title comes from the caption's first line, and you can change it. Photos, carousels and stories go to Instagram only. Both show as one post, but each goes out on its own: if one fails, **Try again** sends only that one. The video is uploaded about 30 minutes early as private, and YouTube makes it public at the exact time. Vertical videos up to 3 minutes become Shorts. Each Instagram account here can have its own channel.

Set up once:

1. In [Google Cloud](https://console.cloud.google.com) create a project and enable **YouTube Data API v3**.
2. Set up the **OAuth consent screen**: External, then **Publish app**. In "Testing", Google ends the connection every 7 days.
3. Create an **OAuth client ID** (Web application) with the redirect address `https://YOUR-SITE/api/youtube`.
4. In Vercel add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then redeploy.
5. In InstaDM → **Accounts**, choose **Connect** beside YouTube. Google may warn that the app isn't verified; it's your own app.

Limits: 100 uploads a day for the whole project, one video of up to 500 MB per post, and the file must be uploaded here or come from Google Drive. Once a video is on YouTube, change it in YouTube Studio.

## Claude Code

Dashboard → **Accounts → Give Claude Code access**, then run the command it shows. Claude can then list reels, comments and DMs, create or change auto-DMs, reply to comments and send DMs on every connected account. It never receives Instagram tokens. What it changes or sends appears in **Activity**. **Turn off access** revokes the key at once.

## Step 1 — Switch to a Professional account
Instagram app → Settings → Account type and tools → **Switch to professional account** → choose **Creator** (free, reversible).

Then: Settings → Messages and story replies → Message controls → **Connected tools → Allow access to messages = ON**.

## Step 2 — Put the code on GitHub and deploy to Vercel
1. Create a new GitHub repo and upload this folder (`.env` is git-ignored — never upload it).
2. Go to vercel.com → sign in with GitHub → **Add New → Project** → import the repo → Deploy.
3. Your webhook URL will be: `https://YOUR-PROJECT.vercel.app/api/webhook`

## Step 3 — Create a Meta app
1. Go to developers.facebook.com → **My Apps → Create App**.
2. Use case: **"Manage messaging & content on Instagram"** → create.
3. **Use cases → Customize → API setup with Unified login** (older dashboards call it "API setup with Instagram login"). **Not** "API setup with Facebook login".
4. If it says *"Business portfolio selection is mandatory"* → **+ Business portfolio** → create one (free; your name/handle is fine) → confirm the email Meta sends → select it.
5. Make sure these permissions are added: `instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`. For scheduled posts, also `instagram_business_content_publish`. For views, shares and saves, also `instagram_business_manage_insights`.
6. **Generate access tokens → Add account** → log in with Instagram and allow everything → **Generate token**. Copy it (`IG_ACCESS_TOKEN`) and the number next to your username (`IG_USER_ID`).
7. **App secret** (`APP_SECRET`): look for **Instagram app secret → Show** on the API setup page. If your dashboard has none, use **App settings → Basic → App secret → Show**. Unsure which one signs webhooks? Put both, comma-separated — the bot accepts either.

## Step 4 — Add environment variables in Vercel
Vercel → your project → **Settings → Environment Variables** → add:

| Name | Value |
|---|---|
| `VERIFY_TOKEN` | any random text (one is already generated in your local `.env`) |
| `APP_SECRET` | from Step 3.7 — or both secrets comma-separated: `instaSecret,facebookSecret` |
| `IG_ACCESS_TOKEN` | from Step 3.6 |
| `IG_USER_ID` | from Step 3.6 |

Then **Deployments → ⋯ → Redeploy** so the variables take effect.
The bot rejects every webhook until `APP_SECRET` is set (so nobody can fake requests).

## Step 5 — Connect the webhook
Back in Meta → the same API setup page → **Configure webhooks**:
- Callback URL: `https://YOUR-PROJECT.vercel.app/api/webhook`
- Verify token: same as your `VERIFY_TOKEN`
- Click **Verify and save**
- Subscribe to these webhook fields:
  - **`comments`** — new comments on your reels
  - **`messages`** — people typing the keyword in DMs
  - **`messaging_postbacks`** — button taps ("Send me the link", "I followed ✅")

## Step 6 — Turn the app Live
Top of the Meta app dashboard → switch **App Mode: Development → Live** (you'll need a privacy policy URL; a public Google Doc or Notion page works).

> In Development mode, only accounts with a role on your app (you + testers) trigger webhooks — handy for testing with a second account added as an Instagram Tester.

## Step 7 — Set your keywords, messages and resources
Edit `config.js`, commit to GitHub → Vercel auto-redeploys. Each rule:

```js
{
  id: "link",                         // unique short name
  keywords: ["link", "guide"],
  publicReply: "Sent you a DM! 📩",   // optional
  opener: { text: "Hey {username}! Tap below and I'll send it.", button: "Send me the link" },
  requireFollow: true,                // false = skip the follow check
  followPrompt: { text: "Please follow me first, then tap below 🙌", button: "I followed ✅" },
  resource: "Here you go 🎉 https://...",
  mediaIds: ["..."],                  // optional: only for specific reels
}
```
Button titles: max 20 characters. Texts: max 640 characters.

## Test it
- **Offline:** `npm test` simulates comments, button taps, followers and non-followers with Instagram mocked.
- **For real:** from a second account, comment "link" on a reel → tap the button → you should get the follow prompt → follow → tap "I followed ✅" → resource arrives. Watch Vercel → your project → **Logs**.

---

## Things to know
- **Two token types work.** `EAA…` tokens (Unified login, what newer dashboards give) are sent to `graph.facebook.com`; `IGAA…` tokens (Instagram login) to `graph.instagram.com`. The bot picks automatically. `IG_USER_ID` must be the long number shown under your username in the token dialog (e.g. `1784…`), not your @handle.
- **One private-reply DM per comment**, within 7 days (the bot sends it instantly).
- After the person taps a button or messages you, the bot has 24 hours to message them — that's what the follow prompt / resource use.
- The follow check uses Instagram's `is_user_follow_business` field. If that check ever errors, `sendResourceIfFollowCheckFails` in `config.js` decides whether to still send the resource (default: yes).
- If Instagram rejects the button for some reason, the bot falls back to a text DM asking them to reply with the keyword — which triggers the same flow.
- **Tokens expire every 60 days.** Generate a new one in the Meta app and paste it in the dashboard → **Accounts**.
  Set a calendar reminder for every ~50 days.
- The bot ignores your own comments, replies-to-comments and its own messages, so it won't loop. DMs that don't contain a keyword are left alone for you to answer.
- Don't make DMs spammy — Instagram can restrict accounts that send lots of identical messages.

## Troubleshooting
- **"Verify and save" fails** → `VERIFY_TOKEN` doesn't match, or you didn't redeploy after adding env vars.
- **"Invalid signature" in logs** → wrong `APP_SECRET` (use the *Instagram* app secret) or not redeployed.
- **No logs when someone comments** → `comments` field not subscribed, or app still in Development mode and the commenter isn't a tester.
- **Opener DM arrives but tapping the button does nothing** → subscribe to `messaging_postbacks`.
- **Everyone gets the follow prompt even when following** → check the logs for `follows=`; if it says `null`, the profile lookup is failing (see the error logged next to it).
- **"FAILED" in logs** → read the error; usually an expired token or a missing `instagram_business_manage_messages` / `instagram_business_manage_comments` permission (re-generate the token, allow everything).
