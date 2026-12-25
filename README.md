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
├─ api/mcp.js, lib/claude-*.js  ← lets Claude manage InstaDM (login or key)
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

- **Schedule**: plan a post once and it goes out on Instagram and YouTube. The week board shows what goes out at each of your posting times (change them with **Posting times**). Scroll sideways for more days. Click a free slot to fill it, or drag a post to another time.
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

## Brands

A **brand** is one Instagram account and one YouTube channel about the same topic. They share one schedule, so a video you plan once goes to both. Different brands share nothing: each has its own posts, schedule, posting times, auto-DMs, activity and pause switch. Pick the brand in the menu at the top.

To make one (dashboard → **Brands → New brand**), give it a name and colour, then:
1. **YouTube → Connect:** sign in with the Google account that has the channel.
2. **Instagram → Connect:** log in and choose **Allow** (set up once, see below), or paste an access token. The account must be Professional, with **Connected tools → Allow access to messages** on. In your Meta app, add it under **App roles** as an Instagram Tester and accept the invite in Instagram. For a token: API setup → **Add account** → log in as that account → turn on its webhook subscription → **Generate token**.

**Setting up the Instagram login (once, for all brands).** In your Meta app open **Use cases → Instagram → API setup with Unified login**:
1. Under **Configure your app**, use a configuration with `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages` and `instagram_content_publish` (add `instagram_manage_insights` for views and saves), and register the redirect address `https://YOUR-SITE/api/accounts`.
2. Under **Configure webhooks**, add `https://YOUR-SITE/api/webhook` with your `VERIFY_TOKEN`, and choose `comments`, `messages` and `messaging_postbacks`.
3. In Vercel add `META_APP_ID` and `META_APP_SECRET` (App settings → Basic) and `META_CONFIG_ID` (the Configuration ID), then redeploy.

The login switches on events for each account by itself, and its tokens don't expire if the configuration says **Never**. Accounts of people with a role on the app work without review. For other people's accounts, Meta requires App Review (Advanced Access) and a Live app. Newer Meta apps don't offer the older "Instagram login", so InstaDM doesn't use it.

A brand works with only one of the two connected. An Instagram account can be in one brand only.

The account in `IG_USER_ID` / `IG_ACCESS_TOKEN` is always included as a brand. Pasting a newer token for it in **Brands** replaces the one from Vercel, with no redeploy.

**Separate logins.** Your `DASHBOARD_PASSWORD` opens every brand. To open just one, on another phone or for another person, choose **Own login → Create** on its card and use that password on the same page. The server only lets that login see and change its own brand; it can't add or remove brands or make Claude keys. Making a new password, or turning the login off, logs everyone out of it at once.

**Copy to another brand** (in an auto-DM's ⋮ menu) makes a switched-off copy; choose that brand's reels, then turn it on.

## Scheduled posts

Dashboard → **Schedule → Schedule a post**. Add a photo, video (reel), several files (carousel) or a story, write the caption, choose a time, and it's posted for you. You can set up an auto-DM right there, or pick one you have: it's added to the new post and switched on when the post goes out. The preview shows how it will look as a reel, post, story, Short or video.

Set up once:

1. **File storage (Backblaze B2):** without it you can only schedule files by direct public link. Google Drive share links ("Anyone with the link") also need it: Drive blocks services like Instagram, so InstaDM copies the file first. Files are deleted 24 hours after they're posted (checked every 15 minutes). **Post again** then copies them back from Instagram; a YouTube-only video has to be added again.
   1. At backblaze.com, make an account and open **B2 Cloud Storage → Buckets → Create a Bucket**. Keep it **Private**.
   2. **Application Keys → Add a New Application Key**: access to **All** buckets, type **Read and Write**. The master key doesn't work here. Copy the key at once; it's shown only one time.
   3. In Vercel → **Settings → Environment Variables** add `B2_ENDPOINT` (on the bucket's page), `B2_BUCKET`, `B2_KEY_ID` and `B2_APPLICATION_KEY`, then redeploy.

   On the first upload InstaDM adds the bucket's rule (CORS) that lets browsers upload. Backblaze's own CORS page only offers rules for downloads, so it isn't enough. The key needs access to all buckets for this. After that you can swap in a key limited to this bucket, with **Allow List All Bucket Names** on.
2. **Permission:** each account's token needs content publishing (`instagram_business_content_publish`, or `instagram_content_publish` for Facebook-login tokens). Make a new token with it and update it in **Brands**.

How it works: Vercel checks every 15 minutes for posts due soon, has Instagram prepare them, and a queued message publishes each one at its time. If that message fails, the next check catches up. Temporary errors are retried; anything else is shown under **Failed** with the reason. A post missed by more than a day isn't sent.

To save Backblaze's daily download allowance, lists and previews show a small cover picture (about 20 KB, kept by the browser). A video is only downloaded when you press Play, and when it's posted. Covers are made while a file uploads; for files from Google Drive or Claude, a small part of the video is read once.

Limits: photos are converted to JPEG with white borders if they're too tall or wide; reels 3 s to 15 min and 300 MB; story videos 60 s and 100 MB; 20 files per carousel. Music from Instagram's library, collaborators and filters can't be added this way. Backblaze B2 is free up to 10 GB.

## YouTube

A new post goes to Instagram and YouTube unless you switch one off. The YouTube title comes from the caption's first line, and you can change it. YouTube can have its own description too, because auto-DMs only work on Instagram. Photos, carousels and stories go to Instagram only. The AI label goes to both platforms. Both show as one post, but each goes out on its own: if one fails, **Try again** sends only that one. The video is uploaded about 30 minutes early as private, and YouTube makes it public at the exact time. Vertical videos up to 3 minutes become Shorts. Each brand has its own channel.

Set up once:

1. In [Google Cloud](https://console.cloud.google.com) create a project and enable **YouTube Data API v3**.
2. Set up the **OAuth consent screen**: External, then **Publish app**. In "Testing", Google ends the connection every 7 days.
3. Create an **OAuth client ID** (Web application) with the redirect address `https://YOUR-SITE/api/youtube`.
4. In Vercel add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then redeploy.
5. In InstaDM → **Brands**, choose **Connect** beside YouTube. Google may warn that the app isn't verified; it's your own app.

Limits: 100 uploads a day for the whole project, one video of up to 500 MB per post, and the file must be uploaded here or come from Google Drive. Once a video is on YouTube, change it in YouTube Studio.

## Claude

Dashboard → **Claude** connects it in three ways:

- **Claude app** (web, computer, phone): add a custom connector with the address `https://YOUR-SITE/api/mcp`, press Connect, log in, choose brands, press **Allow**. No key.
- **Claude Code:** `claude mcp add --transport http --scope user instadm https://YOUR-SITE/api/mcp`, then `claude mcp login instadm`. No key.
- **Other apps** (Cursor, VS Code): make a key for one brand or for all.

Each connection opens only the brands you chose. Disconnect any of them on the same page. A new `DASHBOARD_PASSWORD` also ends every connection made without a key.

Claude can then see the schedule, plan, move, post or delete posts, list reels, comments and DMs, create or change auto-DMs, reply to comments and send DMs on the brands you chose. It never receives Instagram tokens. What it changes or sends appears in **Activity**.

Claude can also upload a video, or a resource such as a PDF, from the computer it runs on, set the posting times, and read daily results and YouTube numbers. It can make the auto-DM for a post before that post is up; it switches on when the post is published.

To schedule, give Claude a file on your computer or a Google Drive link (shared with **Anyone with the link**), a caption and a time, or say "the next free time". It goes to the brand's Instagram and YouTube unless you name one. Claude is told to show you the brand, time and caption before saving. Uploads and Drive links need file storage (Backblaze B2). A resource opens through `/files/…` on your site, for anyone with the link.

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
- **Tokens last 60 days.** InstaDM renews the ones connected in **Brands** by itself every week (not tokens that start with `EAA`, or the one in `IG_ACCESS_TOKEN`). If a renewal keeps failing, choose **Reconnect** on the brand's card.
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
