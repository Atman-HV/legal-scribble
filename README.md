# Order in the Court — Legal Scribble

A multiplayer skribbl.io-style game for legal terms. One person opens a room, shares a 4-letter code, everyone joins from the same link. Take turns drawing legal words while the rest guess in chat. After every round, a fun legal fact is revealed.

- **Players:** 2–12 per room
- **Round timer:** 60s / 80s / 120s / custom (admin sets)
- **Total rounds:** 3 / 5 / 10 / custom (admin sets)
- **Scoring:** Guesser +2 per correct guess, Drawer +1 per correct guesser
- **Words:** 15 legal terms with etymological / historical fun facts

## Project layout

```
legal-scribble/
├── package.json
├── server.js            ← Node + Socket.io game server
├── public/
│   └── index.html       ← Entire client (UI, drawing, chat) in one file
└── README.md
```

---

## Hosting in 15 minutes — pick one

You'll need a **GitHub account** (free) for both options. You can do everything from your phone's browser. No terminal, no local Node install required.

### Option A — Railway (recommended, ~10 min)

Best UX, fastest deploy, websockets work on every plan. Free $5 trial credit (lasts months for a small team game).

1. **Create a GitHub repo with these files**
   - Sign in at [github.com](https://github.com).
   - Click **+** (top right) → **New repository**.
   - Name it `legal-scribble`, leave it public, click **Create repository**.
   - On the new repo page, click **uploading an existing file** (the link).
   - Drag in **all four items**: `package.json`, `server.js`, `README.md`, and the entire `public/` folder.
   - Scroll down → **Commit changes**.

2. **Deploy on Railway**
   - Go to [railway.com](https://railway.com) → **Login with GitHub**.
   - Click **New Project** → **Deploy from GitHub repo**.
   - Authorise Railway to see your repos → pick `legal-scribble`.
   - Railway auto-detects Node, runs `npm install`, then `npm start`. Wait for the green build.

3. **Get a public URL**
   - Click the deployed service → **Settings** tab → **Networking** → **Generate Domain**.
   - You get something like `legal-scribble-production.up.railway.app`.
   - Open it in your browser. Share the URL with your team. Done.

### Option B — Render (truly free, ~12 min)

Free forever for hobby use. Caveat: app sleeps after ~15 min of inactivity and takes ~30s to wake up the first time someone visits. Fine for an occasional team game.

1. Create the GitHub repo with the same steps as above (step 1 of Option A).

2. **Deploy on Render**
   - Go to [render.com](https://render.com) → **Get Started** with GitHub.
   - Click **New** → **Web Service** → connect the `legal-scribble` repo.
   - Settings:
     - **Runtime:** Node
     - **Build command:** `npm install`
     - **Start command:** `npm start`
     - **Instance type:** Free
   - Click **Create Web Service**. Wait ~3 minutes for first deploy.

3. **Get the URL**
   - Top of the service page: `legal-scribble.onrender.com` (or similar).
   - Share it with your team. The first visit wakes it up — give it 30s.

---

## Playing

1. The host opens the URL → enters their nickname → **Open the Courtroom**.
2. They get a 4-letter room code and a copy-paste invite link. Share either.
3. Everyone else opens the link → enters their nickname → **Take the Stand**.
4. Host picks round time + total rounds → **Start the Trial**.
5. Each round:
   - The drawer sees the word for 5 seconds, then has the chosen time to draw it.
   - Everyone else types guesses in chat. Correct guesses are hidden from non-correct guessers.
   - When the round ends, the word is revealed with a fun legal fact.
6. After all rounds, the final scoreboard appears. Host can **Back to Lobby** for another game with the same teams.

---

## Tweaking

- **Add more words:** edit the `WORDS` array near the top of `server.js`. Format is `{ word: 'XYZ', fact: '...' }`. Push the change to GitHub and Railway/Render auto-redeploys.
- **Change scoring:** `player.score += 2` and `drawer.score += 1` in the `chat-message` handler in `server.js`.
- **Change colours/fonts:** all CSS variables are at the top of `public/index.html` under `:root`.

## License

MIT — do whatever you want with it.
