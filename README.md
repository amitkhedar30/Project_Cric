# Overcall

Overcall displays real cricket matches and live scores in its own match centre, with live/upcoming filters, team search, score details, and a refresh button. It also has a browser-based manual scorekeeper and a practice game for predicting runs and wickets in an over.

## Scoreboard

Record runs, wickets, wides, no-balls, byes, and leg byes ball by ball. The scoreboard tracks the innings total, overs, run rate, extras, and current over, and it saves the match on the current device. Start a second innings after the first is complete or when you are ready to switch.

The live match feed uses the [Cricket Data current matches API](https://cricketdata.org/live-cricket-score-api/). Scores refresh every 15 minutes, and the Cloudflare Worker caches provider responses for the same period. The provider requires an API key. Keep it in a Worker secret; the browser only requests `/api/matches` and never receives the key.

## Run

    npm test
    npx serve public

## Configure live scores and deploy

1. Create a free API key from the [Cricket Data member area](https://cricketdata.org/).
2. Add it as a Cloudflare Worker secret:

       npx wrangler secret put CRICKETDATA_API_KEY

3. Deploy the Worker and static assets:

       npx wrangler deploy

The Worker serves the static files from `public/` and the live match API at `/api/matches`.

## Practice mode

Practice mode uses placeholder per-ball chances. Scores are computed in the browser, so move scoring to the server before adding a leaderboard.

