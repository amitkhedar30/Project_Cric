# Overcall

Overcall has a browser-based cricket scoreboard and a practice game for predicting runs and wickets in an over.

## Scoreboard

Record runs, wickets, wides, no-balls, byes, and leg byes ball by ball. The scoreboard tracks the innings total, overs, run rate, extras, and current over, and it saves the match on the current device. Start a second innings after the first is complete or when you are ready to switch.

The scoreboard is a manual scorer. It does not fetch live match data from an external provider.

## Run

    npm test
    npx serve public

## Deploy

In Cloudflare, create a Pages project from the repo. No build command; output directory: `public`.

## Practice mode

Practice mode uses placeholder per-ball chances. Scores are computed in the browser, so move scoring to the server before adding a leaderboard.

