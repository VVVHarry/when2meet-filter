# When2meet Availability Filter

A minimal, zero-dependency web app that mirrors the original **When2meet** UI and lets you filter **one or more participants** to inspect their individual or combined availability.

## Features

- Original When2meet layout, typography, black top bar, and `#ffffff → #339900` color grid (no cards, shadows, or decorative UI).
- Accepts full links (`https://www.when2meet.com/?40392392-6nVrE`), partial links (`when2meet.com/?40392392-6nVrE`), query strings (`?40392392-6nVrE`), or raw event IDs (`40392392-6nVrE`).
- Automatically detects and fetches live data via `/api/when2meet` (avoids browser CORS limits).
- Check/uncheck individual participants, click `only` to isolate one person, or use `All` / `None`.
- Hover any time slot to see `Available` / `Unavailable` filtered to the selected people (click a slot to pin/unpin).
- Timezone selector included.

## Local Development

```bash
npm start
# Open http://localhost:3000
```

Run tests:

```bash
npm test
```

## Deploy to Vercel (via GitHub)

1. Initialize and push this folder (`when2meet-filter/`) to a GitHub repository.
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import the repository.
3. Click **Deploy** (no build command or environment variables needed).
   - Static files are served from `public/`.
   - `/api/when2meet` runs automatically as a serverless function from `api/when2meet.js`.
# when2meet-filter
