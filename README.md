# Wedding Bus Seat Allotment (40 Seats)

A simple, mobile-friendly **40-seat wedding bus seat map** built for **Cloudflare Pages + Pages Functions + Cloudflare KV** (free tier, no separate server required).

- **Family View (default):** Anyone with the link sees **Total (40)**, **Empty**, and **Full** seat counts, the 2×2 coach layout (`1A`–`10D`), search by guest/family name, and the family seating summary.
- **Host Mode (PIN-protected):** Tap **Host Mode** to unlock multi-seat selection, allot seats to family members, edit/move/swap seats, update bus pickup details, copy a WhatsApp update, or export/import JSON backups.

---

## Project Structure

- `public/` — Static frontend (`index.html`, `styles.css`, `app.js`)
- `functions/api/` — Cloudflare Pages Functions (`bus.js`, `auth.js`, `seats.js`, `meta.js`)
- `lib/` — Shared 40-seat bus logic and KV helpers
- `scripts/dev-server.mjs` — Zero-dependency local dev server (stores state in `.local-kv.json`)
- `tests/bus.test.js` — Unit and API tests

---

## Run Locally

### Option A: Zero-install local preview
```bash
npm run dev:local
```
Open `http://localhost:8788` (default Host PIN is `1234`, or set `HOST_PIN=5678 npm run dev:local`).

### Option B: With Cloudflare Wrangler
1. Copy `.dev.vars.example` to `.dev.vars` and set your `HOST_PIN`.
2. Run:
   ```bash
   npm run dev
   ```

### Run Tests
```bash
npm test
```

---

## Deploy to Cloudflare Pages (Free Tier)

> **Important:** Upload via **Git integration (GitHub/GitLab)** or **`npx wrangler pages deploy public`** so Cloudflare includes the `functions/` folder. (Drag-and-drop upload in the dashboard only uploads static files and skips `functions/`.)

1. **Create a KV namespace** in the Cloudflare Dashboard (**Workers & Pages → KV → Create a namespace**, e.g. `wedding-bus-kv`), or run:
   ```bash
   npx wrangler kv namespace create BUS_KV
   ```
   If using `wrangler.toml`, replace `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` with your KV namespace ID.
2. **Create a Cloudflare Pages project** connected to this repository:
   - **Build command:** *(leave empty)*
   - **Build output directory:** `public`
3. **Bind the KV namespace** in Cloudflare Pages Dashboard:
   - Go to **Settings → Functions → KV namespace bindings**
   - Variable name: `BUS_KV`
   - KV namespace: select the namespace you created
4. **Set your Host PIN**:
   - Go to **Settings → Environment variables**
   - Add `HOST_PIN` (e.g., `2468`) for Production (and Preview if desired)
5. **Redeploy** the project so the KV binding and `HOST_PIN` take effect, then share your `.pages.dev` URL with family!
