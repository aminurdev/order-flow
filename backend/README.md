# OrderFlow External Node.js Serverless Backend

Standalone, lightweight Node.js serverless backend for the OrderFlow mobile app.
Connects directly to production MongoDB (connection pooled across warm serverless invocations) and proxies SteadFast Courier API v1.

## Endpoints

- `GET /api/health` — Database health & estimated counts
- `POST /api/auth` — Fast single-roundtrip login (returns token + user + settings + orders + products + admin users to hydrate the mobile app's local SQLite cache immediately)
- `GET /api/auth` — Validate current session token
- `GET /api/sync` — Single-request background sync for orders, products, settings, and users
- `GET / POST / PATCH / DELETE /api/orders`
- `GET / POST / PATCH / DELETE /api/products`
- `GET / PATCH /api/settings`
- `GET / POST / PATCH / DELETE /api/users`
- `POST /api/steadfast` — All SteadFast Courier API v1 actions

## Deploy to Vercel (Recommended — Serverless)

1. Import the `backend/` folder in Vercel (Root Directory = `backend`).
2. Add environment variables from `.env.example`:
   - `MONGODB_URI`
   - `MONGODB_DB_NAME`
   - `AUTH_SECRET`
   - `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
3. Deploy — Vercel automatically serves `/api/*` via `api/index.ts`.
4. Copy your deployed URL (e.g. `https://orderflow-api.vercel.app`) into the root mobile app `.env` as:
   ```
   EXPO_PUBLIC_API_URL=https://orderflow-api.vercel.app
   ```

## Run Locally for Development

```bash
cd backend
npm install
cp .env.example .env   # fill in MONGODB_URI, AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run dev            # starts on http://localhost:3001
```
