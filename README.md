# URL Feedback App

Receives HTTP `POST /api/evaluate` calls containing a `url`, then shows that URL in the UI so a user can reply with one of:
- `positive`
- `negative`
- `unknown`

The HTTP request blocks until the UI sends back the decision.

## Run locally

### Server

```bash
cd server && npm install && npm run dev
```

Listens on `http://localhost:3001`.

### UI (dev)

```bash
cd client && npm install && npm run dev
```

Open `http://localhost:5173` (uses `ws://localhost:3001` in dev).

### Test

```bash
curl -X POST http://localhost:3001/api/evaluate \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com"}'
```

Click a button in the UI; curl returns e.g. `{ "id": "...", "decision": "positive" }`.

---

## Deploy on Render via GitHub

This repo includes [`render.yaml`](render.yaml). Render builds the UI, runs the API, and serves everything on one URL.

### 1. Push to GitHub

From this directory (`url-feedback-app`):

```bash
git init
git add .
git commit -m "Initial commit: URL feedback app"
gh repo create url-feedback-app --public --source=. --push
```

Or create a repo on [github.com/new](https://github.com/new), then:

```bash
git remote add origin git@github.com:YOUR_USER/url-feedback-app.git
git branch -M main
git push -u origin main
```

### 2. Connect Render

1. Sign in at [render.com](https://render.com) with **GitHub**.
2. **New +** → **Blueprint**.
3. Select the `url-feedback-app` repository.
4. Render reads `render.yaml` and creates the web service → **Apply**.

### 3. Use the live app

- **UI:** `https://url-feedback-app.onrender.com` (name may vary)
- **API:**

```bash
curl -X POST https://url-feedback-app.onrender.com/api/evaluate \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com"}'
```

Keep the UI open in a browser while waiting on curl.

### Updates

Push to `main` on GitHub; Render redeploys automatically.

```bash
git push
```

Validate `render.yaml` locally (optional):

```bash
render blueprints validate ./render.yaml
```

### Free tier

- Service sleeps when idle; first load can take 30–60s.
- Timeout is 120s on Render (`WS_DECISION_TIMEOUT_MS` in `render.yaml`).

---

## Notes

- One active URL in the UI at a time (FIFO queue).
- Without a UI decision in time → `unknown` with `reason: "timeout"`.
