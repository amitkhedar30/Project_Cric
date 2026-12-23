# Overcall

Overcall shows real cricket fixtures, live matches, and results through Cricket Data's live updating widget. It also has a browser-based manual scorekeeper and a practice game for predicting runs and wickets in an over.

## Scoreboard

Record runs, wickets, wides, no-balls, byes, and leg byes ball by ball. The scoreboard tracks the innings total, overs, run rate, extras, and current over, and it saves the match on the current device. Start a second innings after the first is complete or when you are ready to switch.

The live match feed is provided by [Cricket Data](https://cricketdata.org/). Its embeddable match list updates automatically and does not require an API key. The scorekeeper below it is for manually recording a local match.

## Run

    npm test
    npx serve public

## Deploy
Cloudflare Workers builds from this repo with `npx wrangler deploy`.

## Live scores
Data comes from [Cricket Data](https://cricketdata.org/). Get a free API key, then in Cloudflare open the
Worker, go to Settings > Variables and Secrets, and add a secret named `CRIC_API_KEY`. Never commit the key.

The free plan allows 100 requests a day, so the Worker caches results (5 minutes during live play,
30 minutes otherwise) and stops at 95. For local runs, put the key in `.dev.vars`.

## Fantasy
Players sign in with a username and password (PBKDF2 hashes, 30-day HttpOnly session cookie). Each player sees only
their own progress; the leaderboard shows names and points. The server simulates and scores every ball.
Limits: 120 balls per player a day, 5 new accounts per network a day, 5 wrong passwords per 15 minutes.
Points have no money or prize value.

## Not built yet
Password reset, account deletion, real ball-by-ball data, ball-by-ball commentary, name moderation.
