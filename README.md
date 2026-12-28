# LELOM — Live Sports Player Auction Platform

**Live App:** [https://lelom-complete-auction.vercel.app](https://lelom-complete-auction.vercel.app)

LELOM is a full-stack, mobile-first multi-sport player auction platform built for local leagues, franchise tournaments, and stadium events across Cricket, Football, Volleyball, Kabaddi, Basketball, and Badminton.

---

## Key Features

- **Real-Time Auction Console & Projector Screen:** Live stage bidding with team pads, keyboard shortcuts (`N`, `1–9`, `Z`, `S`, `U`), manual bid jumps, shot-clock countdown timer, and fullscreen stadium Projector view.
- **Smart Purse & Max Bid Engine:** Automatically reserves the minimum base bid for each remaining empty squad slot (`Max Bid = Balance − ((Players Needed − 1) × Base Price)`).
- **Stage Reveals & Celebrations:** Sequential, Random, Lucky Draw, Confetti, and 3D Coin Toss reveals plus SOLD / UNSOLD overlays with optional audio cues.
- **Custom Player Registration & Payment Tracking:** Configurable standard/custom fields, crop-and-compress image upload, UPI QR code & screenshot upload, one-tap **Paid / Pending** toggle, fee collection totals, and **Excel / CSV / PDF** exports.
- **Printable Player Cards & WhatsApp Sharing:** Export 1, 2, or 4 player cards per A4 PDF page with embedded LELOM QR, download PNG player cards, and share tournament links with dynamic Open Graph previews on WhatsApp.
- **Group & Match Draw Engine:** Form custom-constrained tournament groups and draw opening matches with printable PDF fixtures.
- **Co-Organiser Panel, Audit Log & Developer Recovery:** Invite permitted co-organisers via token link or verified email, log every auction action, toggle `PUBLIC` / `UNLISTED` / `PRIVATE` access, and manage Neon DB storage from the Super Admin console.

---

## Tech Stack

- **Frontend:** React 19, React Router v7, Tailwind CSS v4, Lucide Icons, `jspdf`, `xlsx`, `qrcode`, `canvas-confetti`
- **Build Tooling:** Vite 6 (with route-based `React.lazy` code splitting & manual vendor chunks)
- **Backend:** Node.js, Express 5, WebSocket (`ws`) + SSE fallback + adaptive version polling
- **Database:** PostgreSQL (Neon serverless in production via `pg`) with local SQLite fallback for offline/dev
- **Auth & Security:** Email OTP signup/password reset (Nodemailer / Gmail SMTP), `scrypt` password hashing, HMAC-signed JWTs, HMAC-signed `/api/media/*` URLs, rate limiting, CORS origin policy

---

## Architecture

```mermaid
flowchart LR
  U[Browser / Mobile / Smart TV] --> V[Vercel Edge CDN & Rewrites]
  V -->|Static SPA + Lazy Chunks| FE[React 19 + Vite UI]
  V -->|Social Bots /t/:code| OG[GET /api/share/tournament/:code]
  V -->|/api/* & /ws| API[Express 5 API + Auction Engine]
  API --> DB[(Neon PostgreSQL / SQLite)]
  API --> MEDIA[HMAC Signed /api/media/*]
  API --> SMTP[Gmail SMTP OTP Mailer]
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   npm --prefix client install
   ```

2. **Configure environment variables** (optional for local dev; SQLite runs out of the box):
   - `PORT=3000`
   - `AUTH_SECRET=<random-secret>`
   - `DATABASE_URL=<postgres-connection-string>` (leave unset to use local `data/auction.db`)
   - `SMTP_USER` / `SMTP_PASS` (for real Email OTP signup & password reset)
   - `SUPER_ADMIN_PHONES` (comma-separated phone numbers for `/super-admin`)

3. **Run backend & Vite dev servers:**
   ```bash
   # Terminal 1 — API + WebSocket server on port 3000
   npm run dev

   # Terminal 2 — Vite HMR client on port 5173
   npm --prefix client run dev
   ```

4. **Run unit tests & production build:**
   ```bash
   npm test
   npm run build
   ```

---

## Vercel + Neon Deployment

1. Connect the GitHub repository (`main` branch) to Vercel (`vercel.json` is preconfigured with `installCommand`, `buildCommand`, `outputDirectory: client/dist`, `/api/*` serverless rewrite, and bot OG meta rewrites).
2. Attach a **Neon Postgres** database in Vercel Marketplace (`DATABASE_URL` / `POSTGRES_URL` env vars).
3. Set `AUTH_SECRET`, `SMTP_USER`, `SMTP_PASS`, `SUPER_ADMIN_PHONES`, and `SUPER_ADMIN_EMAILS` in Vercel Project Settings -> Environment Variables.
4. Push to `main` to trigger automatic production deployment.

---

## UI Showcase & Modules

- **Home Directory (`/`):** Sport & Live/Upcoming/Past filters, search by tournament name/venue, date sorting, How It Works, FAQ, and Light/Dark themes.
- **Public Viewer (`/t/:code`):** Live block view, searchable/paginated player cards (24 per load), team purse standings, group draw fixtures, and WhatsApp/QR share.
- **Organiser Console (`/t/:code/console`):** Live auction desk, player approval & payment verification list, team builder, analytics charts, and categorised settings.
- **Projector View (`/t/:code/projector`):** Fullscreen stage display with live bid glow, shot clock, and marquee sponsors.

---

## Future Roadmap

- Live video stream embed (YouTube Live / HLS) inside the Viewer Live tab
- Multi-currency auction presets & automated SMS/WhatsApp receipt notifications
- Knockout bracket generator & live match scorecards post-auction
