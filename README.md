# SupaBird for Rocket.Chat

Schedule social media posts, see and cancel them, and get post ideas from SupaBird, with one slash command: `/supabird`.

**Requires a SupaBird account. SupaBird is a paid service with a free trial.** The app is free; the SupaBird account behind it is not. Start the free trial at [supabird.io](https://supabird.io). After the trial SupaBird needs a paid plan.

SupaBird is a social media growth agent. It supports all major social media platforms.

## Commands

| Command | What it does |
| --- | --- |
| `/supabird schedule <text>` | Schedules a post in your next free posting slot |
| `/supabird schedule <text> at 2026-12-24T10:00Z` | Schedules it at that time (ISO 8601; no offset means UTC; a date alone means 09:00 UTC) |
| `/supabird scheduled` | Lists your next 10 scheduled posts with their ids |
| `/supabird unschedule <id>` | Cancels a scheduled post (it moves to Drafts in SupaBird) |
| `/supabird ideas <topic>` | Asks SupaBird for post ideas. SupaBird works on it in the background; if the ideas are not ready after a few seconds, run `/supabird ideas` again a minute later to get them |
| `/supabird connect <sb_live_key>` | Saves your own SupaBird API key, for you only |
| `/supabird disconnect` | Removes your saved key |
| `/supabird status` | Tests the connection and shows the account, plan and number of social sets |
| `/supabird sets` / `/supabird set <name or id>` | Lists your social sets / picks the one to use |
| `/supabird help` | Shows this list |

Every answer is sent only to you (an ephemeral message); nobody else in the channel sees it. Posts are always scheduled: the app never posts right now. A post with no `at` goes to your next free slot (SupaBird picks it within the next 8 days); it goes to the networks SupaBird has switched on for new posts (X only for an account without social sets), the same as a post made through SupaBird's API without a network list.

## Set up

1. Make an API key in SupaBird: Profile, then *API & apps*. It starts with `sb_live_`.
2. Either each person runs `/supabird connect <key>` with their own key, or an admin pastes one key into the app's settings (Administration, Marketplace, Installed, SupaBird). **For v1 a workspace key is shared:** everyone without a key of their own then schedules to that one SupaBird account, so only set it for a workspace that shares one SupaBird account.
3. Run `/supabird status`. If the account has several social sets, run `/supabird sets` and then `/supabird set <name or id>` (or an admin fills in the *SupaBird social set* setting).

## Errors you may see

- **SupaBird Pro or trial needed:** every SupaBird API call needs an account with a trial or a plan.
- **Try again in N seconds:** SupaBird limits requests (60 a minute, 20 writes a minute); the app tells you the wait from SupaBird's `Retry-After`.
- **Several social sets:** pick one with `/supabird set`.

## What is sent to SupaBird, and when

The app talks only to SupaBird's API at **api.supabird.io**, and only when someone runs a `/supabird` command. It sends the API key (as `Authorization: Bearer`), and for `schedule` the post text, the time and the social set; for `ideas` the topic; for `unschedule` the post id. It reads nothing else from Rocket.Chat except who ran the command and where, to reply to that person. No analytics, no telemetry, no ads.

- Privacy policy: <https://supabird.io/privacy>
- Terms: <https://supabird.io/terms>

**Where keys are stored:** a personal key is stored in the app's own storage on your Rocket.Chat server (the Apps-Engine persistence collection), as plain text, tied to your user. Anyone with access to the server's database can read it. The workspace key is a password-type app setting that only admins can see. Revoke a key at any time in SupaBird under Profile, then *API & apps*. A message you type as `/supabird connect <key>` is a slash command, not a channel message, but remove the key from your clipboard history anyway.

## Status

The command code is unit-tested against a mocked HTTP accessor (`npm test`), and its requests were checked live against the real SupaBird API. `rc-apps package` passes.

The app was also installed in a real **Rocket.Chat 6.13.0** server (Docker, MongoDB 7) and every `/supabird` subcommand was run through the slash-command API with a real SupaBird key: help, connect (bad and good key), status, sets, schedule a week out, scheduled, unschedule (twice), a past time, disconnect and the shared workspace key. All replies came back ephemeral and correct on the first run (output in `server-test/e2e-output.txt` in the SupaBird integrations repository). Not covered: `/supabird ideas` returning ideas inside the server (the test account has too few posts for SupaBird's own-style ideas; the error message was shown correctly), the web client's look of the replies, and other Rocket.Chat versions.

**Rocket.Chat 7.10 and newer:** in a Community workspace without a licence, Rocket.Chat refuses to enable a *private* app ("license-prevented"; private apps are limited to 0 there, while Marketplace apps are allowed). On those versions this app can only be used once it is installed from the Marketplace, or on a licensed workspace.

Please report problems as issues on this repository or to farid@supabird.io.

## Development

Needs Node and the Rocket.Chat Apps CLI (`npm i -g @rocket.chat/apps-cli`).

```
npm install
npm test                   # unit tests with a mocked HTTP accessor
./package.sh               # dist/supabird_<version>.zip to install on a server (needs rc-apps on the PATH)
./package.sh --no-compile  # source zip, as the Marketplace asks for
rc-apps deploy --url <server> -u <user> -p <password>
SUPABIRD_TEST_API_KEY=sb_live_... node .test-build/live/live.js   # live check: schedules one post 9 days out, then unschedules it
```

Licence: MIT. Support: farid@supabird.io · Website: <https://supabird.io>
