# CUVC training log

A small web app where the team logs workouts and competes on weekly and all-time rankings. Built for the Christmas break, but it works any time.

<p align="center">
  <img src="docs/screenshots/app.png" width="840" alt="Three phone screens: the workout feed, the team activity heatmap, and the weekly rankings with medals and day dots">
</p>

- **Log a workout:** your name, gym / run / volleyball / other, minutes, date, and optionally distance for runs, a note and a photo as proof. On a phone, **Take photo** opens the camera straight away; **Choose photo** picks one from the library.
- **Exercises:** tap **+ Add exercise** in the post form, or under the running timer as you go. Type a name and pick from suggestions (everything the team has ever logged, most logged first, then a starter list for volleyball S&C), then sets × reps and an amount in kg, lbs, km, m, cm, min or s. When the weight changes from set to set, tap **+ Set** for a line each. The feed shows each name with a box beside it, a row per line: "5 sets  5 × 82.5 kg", with sets, reps and amounts lined up down the post.
- **Timer:** start a stopwatch when you begin. It survives closing the tab or locking your phone, and so do the exercises you add while it runs: a **✓ Saved** mark under them says so. **Finish** fills in the post form for you. The form is saved on your phone as you fill it in, photo included: reload, lock the phone or close it by accident, and it comes back as you left it, until you post or discard it.
- **Feed:** everyone's workouts, newest first. Tap a name to see only their posts.
- **Rankings:** weekly (Mon–Sun, with ← → to browse past weeks) or all time. Rank by workouts, time or run km. Gold, silver and bronze medals mark the top three, and in the weekly view seven dots under each name show which days they trained. The team totals and streaks (days in a row with a workout) are shown too.
- **Team activity:** a heatmap of the whole team's last 8 weeks, one square per day, darker the more workouts were logged. Hover or tap a day for its count; tap a week to open its rankings.
- **Themes:** 11 looks in Settings. Split is the default; four more are in the club's kit colours (Away kit, Home kit, Volt, Crest), and there are six others. Most follow the phone's dark mode. The choice is saved per device.

<p align="center">
  <img src="docs/screenshots/themes.png" width="840" alt="The same team activity heatmap in five themes: Volt, Crest, Lanes, Boathouse and Strain">
  <br><sub>The same week in Volt, Crest, Lanes, Boathouse and Strain</sub>
</p>

There are no accounts. You type your name; it's remembered on your device and matched case-insensitively, so "sam k" and "Sam K" are the same person. The top of the page greets you by that name next to the date, and a newly linked device picks it up. You can edit or delete your own posts: tap **Edit** to change anything, photo included, without the post moving in the feed. A post is yours if it was made from your device. To use two devices as one person, open **Settings → Link a device** on one, tap **Show code**, and type the code into the other within ten minutes.

Photos are resized in the browser to ≤1600px JPEG before upload. That keeps them small and strips EXIF data, including GPS location.

## Run locally

Requires Node 22.18+.

```bash
npm install
npm run dev        # web on http://localhost:5180, API on :3001
```

## Production

```bash
npm run build
npm start          # serves the app and API on $PORT (default 3001)
```

Or with Docker. Mount a volume at `/data`, which holds the SQLite database and photos:

```bash
docker build -t team-gym .
docker run -p 3000:3000 -v team-gym-data:/data -e TEAM_CODE=changeme team-gym
```

| Env var     | Default | Purpose |
|-------------|---------|---------|
| `PORT`      | `3001`  | Port to listen on (`API_PORT` takes precedence, used in dev) |
| `DATA_DIR`  | `./data`| Where `team-gym.db` and `uploads/` live. **Back this up.** |
| `TEAM_CODE` | unset   | If set, people must enter this code once before they can see or post anything, photos included. Set it on any public deployment, and make it long: after 20 wrong codes in 15 minutes an address is locked out for the rest of that window. |

### Live deployment (Fly.io)

The live app is **https://cuvc-gym.fly.dev**. It runs as Fly app `cuvc-gym` in London (`lhr`), configured by [fly.toml](fly.toml). It has one machine and one 1 GB volume named `data` mounted at `/data`. Fly snapshots the volume daily and keeps 5 days of snapshots. The machine sleeps when idle and wakes on the next request.

**Deploys are automatic.** Every push to `master` runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml). It typechecks and builds, and if both pass, it deploys to Fly. Progress shows on the repo's Actions tab. A failed check means nothing ships. The workflow needs the repo secret `FLY_API_TOKEN`, which is a deploy token made with `fly tokens create deploy -a cuvc-gym`. To redeploy without pushing, use **Run workflow** on the Actions tab.

```bash
fly deploy --ha=false                  # manual deploy of the current folder, uncommitted changes included
fly secrets set TEAM_CODE=new-code     # change the team code (restarts the app)
fly logs                               # live server logs
fly volumes snapshots list <vol-id>    # see backups; get the id from `fly volumes list`
fly ssh console                        # shell on the server; data is in /data
```

**Always pass `--ha=false`.** SQLite and the photos live on a single volume, so a second machine would get its own empty volume and the data would split between the two.

## Stack

React 19 + Vite + Tailwind 4 frontend. The backend is Express 5 with Node's built-in `node:sqlite`, so there are no native dependencies. Node runs the TypeScript directly, with no build step for the server. The schema lives in `server/db.ts` as an append-only list of migrations.

## Ideas for later

- Profiles / login (replaces the name field)
- Personal bests per exercise (heaviest squat, highest box jump)
- Reactions / comments on posts
- A challenge window (e.g. "Christmas break: Dec 15 – Jan 10") with its own leaderboard
- Points system (e.g. weighting runs vs. gym), weekly winner announcements
- Strava import for runs
