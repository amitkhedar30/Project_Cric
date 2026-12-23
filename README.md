# Overcall

Overcall shows real cricket fixtures, live matches, and results through Cricket Data's live updating widget. It also has a browser-based manual scorekeeper and a practice game for predicting runs and wickets in an over.

## Scoreboard

Record runs, wickets, wides, no-balls, byes, and leg byes ball by ball. The scoreboard tracks the innings total, overs, run rate, extras, and current over, and it saves the match on the current device. Start a second innings after the first is complete or when you are ready to switch.

The live match feed is provided by [Cricket Data](https://cricketdata.org/). Its embeddable match list updates automatically and does not require an API key. The scorekeeper below it is for manually recording a local match.

## Run

    npm test
    npx serve public

## Deploy

In Cloudflare, create a Pages project from the repo. No build command; output directory: `public`.

## Practice mode

Practice mode uses placeholder per-ball chances. Scores are computed in the browser, so move scoring to the server before adding a leaderboard.

