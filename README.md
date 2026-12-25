# NextRate AI v2.0

Production-grade, mobile-first real-time currency, crypto, metals & multi-agent quantitative intelligence terminal — built as a strict TypeScript + Zod monorepo for Cloudflare Workers, Cloudflare Pages, Supabase, Razorpay, PWA, and Android Bubblewrap APK (`com.example.nextrate`).

> Legacy v1 code is preserved untouched on the `legacy-v1-archive` Git branch.

---

## Architecture

```text
nextrate-ai/
├── packages/shared/       # Canonical TypeScript + Zod schemas (market, telemetry, ai-desk, billing)
├── apps/web/              # Vite + React 19 + Tailwind v4 + Lightweight Charts v5 + trading-signals + PWA
├── apps/worker/           # Cloudflare Worker + Hono + Groq Strict JSON Schema + SSE + Razorpay WebCrypto
└── supabase/schema.sql    # PostgreSQL schema, triggers, indexes & strict RLS
```

### Core Capabilities
1. **Multi-Exchange Live WebSocket (`wsManager.ts`)**: Primary Binance Vision (`wss://data-stream.binance.vision/stream`) with automatic 6s watchdog failover to Coinbase Exchange (`wss://ws-feed.exchange.coinbase.com`), exponential backoff, and live header telemetry (`LIVE • XXms` / `FAILOVER` / `RECONNECTING`).
2. **Zero-Rate-Limit Fiat & Metals (`fiatEngine.ts`)**: `fawazahmed0/exchange-api` via jsDelivr primary CDN + `currency-api.pages.dev` fallback (`cache: "no-store"`), cross-multiplied client-side with live crypto ticks.
3. **Pro Financial Charting (`ProChart.tsx`)**: `lightweight-charts` v5 (`CandlestickSeries`, `HistogramSeries`, `createPriceLine`) with timeframe pills, crosshair OHLC HUD, live rightmost candle updates, AI auto-plotted levels toggle, and `data-lenis-prevent` touch safety.
4. **Deterministic Quantitative Telemetry (`quantEngine.ts`)**: `trading-signals` calculates EMA(20/50), SuperTrend(10,3), RSI(14), MACD(12,26,9), Bollinger Bands(20,2), ATR(14)/ATR%, and Market Regime deterministically in browser and passes exact JSON to AI agents.
5. **Streaming 4-Agent AI Market Desk (`POST /api/ai/desk`)**: SSE-streamed Quant Analyst → Bull Catalyst → Bear Skeptic → Chief Risk Officer with Groq Strict JSON Schema, multi-model failover (`openai/gpt-oss-120b` → `openai/gpt-oss-20b` → `qwen/qwen3.8-27b`), 25s Cloudflare Cache API protection, and deterministic NoFx Volatility Circuit Breaker (`OBSERVATION_ONLY`).
6. **Telemetry-Grounded Copilot (`POST /api/ai/chat`)** & **Polymarket Crowd Odds (`GET /api/market/odds`)**.
7. **Supabase Auth, Admin Bypass & Razorpay Pro**: Guest mode works immediately; Supabase unlocks Cloud Watchlists, Price Alerts, Saved Reports, `is_admin` bypass, and Razorpay Checkout verified with Web Crypto HMAC-SHA256.

---

## Local Development Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Worker Secrets (`apps/worker/.dev.vars`)
Copy `apps/worker/.dev.vars.example` to `apps/worker/.dev.vars` and fill in:
```env
GROQ_API_KEY=gsk_...
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

### 3. Configure Web Env (`apps/web/.env`)
Copy `apps/web/.env.example` to `apps/web/.env`:
```env
VITE_API_BASE_URL=
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=...
```

### 4. Apply Supabase SQL Schema
Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor.
To grant admin unlimited access to your own account:
```sql
update public.profiles set is_admin = true where email = 'your-email@example.com';
```

### 5. Start Local Servers
In two terminals:
```bash
# Terminal 1 — Cloudflare Worker (http://127.0.0.1:8787)
npm run dev:worker

# Terminal 2 — Vite Web PWA (http://localhost:5173)
npm run dev
```

---

## Production Deployment (Cloudflare Workers + Pages)

### 1. Deploy Worker
```bash
cd apps/worker
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put RAZORPAY_KEY_ID
npx wrangler secret put RAZORPAY_KEY_SECRET
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
npx wrangler deploy
```
Update `ALLOWED_ORIGINS` in `apps/worker/wrangler.toml` with your production Pages domain before deploying.

### 2. Build & Deploy Web Frontend (Cloudflare Pages)
Set `VITE_API_BASE_URL` to your deployed Worker URL (e.g. `https://nextrate-worker.your-subdomain.workers.dev`), then build:
```bash
npm run build
npx wrangler pages deploy apps/web/dist --project-name=nextrate-ai
```

---

## Production Hardening, Pooling & Release Flow

### Supabase Connection Pooling (Supavisor)
- Both `apps/worker` and `apps/web` communicate with Supabase **exclusively over Supabase's HTTP PostgREST API** (which routes automatically through Supavisor connection pooling). **Never** open raw TCP PostgreSQL connections from Cloudflare Workers.
- If you run future backend scripts or migrations from Node/CI against PostgreSQL directly, always use Supabase's **Supavisor Transaction Pooler** on **port `6543`** (`?pgbouncer=true`) rather than direct session connections on port `5432`.

### Staging → Production Release Flow
1. Develop and push changes to the **`staging`** branch (or open a PR targeting `staging`).
2. GitHub Actions ([ci.yml](.github/workflows/ci.yml)) runs `npm run typecheck`, `npm run build`, `wrangler deploy --dry-run`, `wrangler deploy --env staging --dry-run`, and `npm run audit`.
3. Deploy/verify on the staging Worker (`nextrate-api-staging`, `npm run deploy:staging`) and Cloudflare Pages preview URL before merging `staging -> main`.
4. Production Worker (`nextrate`) deploys from `main` with separate secrets (`wrangler secret put ...`) and live Razorpay/Groq keys.

---

## Android Bubblewrap APK (`com.example.nextrate`)

1. Install Bubblewrap CLI:
   ```bash
   npm install -g @bubblewrap/cli
   ```
2. Initialize TWA project from your deployed HTTPS manifest:
   ```bash
   bubblewrap init --manifest=https://<your-domain>/manifest.webmanifest
   ```
   Use package ID `com.example.nextrate`.
3. Build signed APK / AAB:
   ```bash
   bubblewrap build
   ```
4. Extract your keystore SHA-256 fingerprint:
   ```bash
   keytool -list -v -keystore android.keystore -alias android
   ```
5. Paste the SHA-256 fingerprint into `apps/web/public/.well-known/assetlinks.json` and redeploy `apps/web/dist` so Chrome TWA opens fullscreen without an address bar.
