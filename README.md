# Overcall
Predict the runs and wickets in an over. Practice mode only, with placeholder chances.

## Run
    npm test
    npx serve public

## Push to GitHub
Create an empty repository on github.com, then in this folder:

    git init && git add . && git commit -m "Practice mode"
    git branch -M main
    git remote add origin https://github.com/YOUR_NAME/overcall.git
    git push -u origin main

## Deploy
In Cloudflare, create a Pages project from the repo. No build command; output directory: public.

## Not built yet
Login, saved scores, live data, server-side lock times, ratings, leaderboard.
Scores are computed in the browser, so move scoring to the server before any leaderboard.
