# VGrand Multiplayer — Render Free (Singapore), Local Dev & Docker Guide

> **Frontend Hosting**: `https://vgrand.uiapp.in` stays hosted as a static site on **GitHub Pages** with zero required build secrets. `VITE_MULTIPLAYER_WS_URL` is optional—Single-Player works 100% offline even when no backend is deployed or when Render Free is sleeping.

---

## 1. Deploy Backend on Render Free (Node.js · Singapore · 0.1 CPU · 512 MB RAM · $0/month)

This repository includes `/render.yaml` preconfigured for `MAYANK198010/3D-mini-world-projecct` (`main` branch).

### Exact Render Commands & Settings
- **Runtime**: `Node` (Node 22 LTS via `package.json` `engines.node`)
- **Region**: `Singapore`
- **Instance Type / Plan**: `Free` (`0.1 CPU`, `512 MB RAM`, `$0/month`)
- **Branch**: `main`
- **Build Command**:
  ```bash
  npm ci --include=dev && npm run build:server
  ```
- **Start Command**:
  ```bash
  npm run start:server
  ```
- **Health Check Path**: `/health`

### Required Production Environment Variables (already declared in `render.yaml`)
| Variable | Value | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables strict origin allowlist & skips Vite middleware |
| `HOST` | `0.0.0.0` | Binds to all interfaces for Render proxy |
| `DISABLE_VITE_MIDDLEWARE` | `true` | Ensures headless API/WebSocket server only |
| `ALLOWED_ORIGINS` | `https://vgrand.uiapp.in` | Strict CORS + WebSocket `Origin` allowlist |
| `MAX_GLOBAL_CONNECTIONS` | `8` | Global WebSocket connection cap |
| `MAX_ROOMS` | `2` | Maximum concurrent rooms |
| `DEFAULT_ROOM_MAX_PLAYERS` | `4` | Default players per room |
| `HARD_ROOM_MAX_PLAYERS` | `4` | Hard cap per room |
| `MAX_WS_BUFFERED_BYTES` | `32768` | Socket backpressure threshold |
| `EMPTY_ROOM_GRACE_SEC` | `15` | Disposes empty rooms after 15s to reclaim RAM |
| `RECONNECT_GRACE_SEC` | `15` | Brief reconnect window on dropped connections |
| `SERVER_PATCH_HZ` | `12` | Delta sync frequency tuned for 0.1 vCPU |
| `WS_PING_INTERVAL_MS` | `15000` | Heartbeat interval |
| `WS_PING_MAX_RETRIES` | `3` | Missed pings before disconnect |

*(Note: Do **not** hardcode `PORT` on Render—Render injects `process.env.PORT` automatically.)*

### Option A — Deploy via Blueprint (`render.yaml`)
1. Push verified commits to `MAYANK198010/3D-mini-world-projecct` (`main`).
2. In Render Dashboard -> **New +** -> **Blueprint** -> select `MAYANK198010/3D-mini-world-projecct`.
3. Confirm the `vgrand-multiplayer` Free Node service in **Singapore** and click **Apply**.
4. Verify live health:
   ```bash
   curl https://<your-service>.onrender.com/health
   ```
   Expected `200 OK` JSON with `"status": "ok"`, `"maxRooms": 2`, `"maxGlobalConnections": 8`, and `"hardMaxPlayersPerRoom": 4`.

### Option B — Manual Render Web Service Setup
1. Render Dashboard -> **New +** -> **Web Service** -> connect `MAYANK198010/3D-mini-world-projecct` (`main`).
2. Select **Runtime: Node**, **Region: Singapore**, **Plan: Free**.
3. Enter the exact **Build Command**, **Start Command**, **Health Check Path**, and environment variables listed above.

### Render Free Operational Note
- Render Free spins down after 15 minutes of inactivity (~30–60s cold wake on the first request; active WebSockets keep it awake).
- `npm run start:server` runs the pre-compiled `dist-server/server.mjs` bundle with `--max-old-space-size=384`, `perMessageDeflate: false`, shared collider grid, and idle-room simulation skip so cold starts and steady-state RSS stay well inside 0.1 CPU / 512 MB RAM.

---

## 2. Connect `https://vgrand.uiapp.in` After Render Is Live

Do **not** set `VITE_MULTIPLAYER_WS_URL` until `https://<your-service>.onrender.com/health` responds `200 OK`.

1. GitHub repo -> **Settings** -> **Secrets and variables** -> **Actions** -> **Variables**.
2. Create repository variable:
   - Name: `VITE_MULTIPLAYER_WS_URL`
   - Value: `wss://<your-service>.onrender.com`
3. Re-run **Deploy Vite App to GitHub Pages** (`.github/workflows/deploy.yml`).
4. Single-Player continues working offline even if the Render service is sleeping or paused.

---

## 3. Unified Local Development & Multi-Tab Testing (Port 3000)

```bash
npm ci
npm run dev
```

- Open `http://localhost:3000` in two browser tabs. Each tab gets its own `sessionStorage` player token.
- Test production headless startup locally:
  ```bash
  npm run build:server
  PORT=3000 ALLOWED_ORIGINS="https://vgrand.uiapp.in,http://localhost:3000" npm run start:server
  curl http://127.0.0.1:3000/health
  ```

---

## 4. Docker Local Run (Optional)

```bash
docker compose up --build -d
curl http://127.0.0.1:3000/health
```
