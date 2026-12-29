# Event Sync — HR Admin Dashboard

A React + Tailwind admin app for employee management: dashboard stats, birthday call-outs, and a searchable/sortable/filterable employee CRUD table with photo upload.

See `sessions/SESSION_08_hr_admin_dashboard.md` (in the parent project) for the full design/architecture notes.

## Development

This app talks to the main Event Sync Express server's `/api/*` routes — start that first:

```bash
# from the parent directory
npm run api
```

Then, from this directory:

```bash
npm install
npm run dev
```

The dev server proxies `/api` and `/uploads` to `http://localhost:3000` (see `vite.config.js`).

## Production

```bash
npm run build
```

This outputs to `dist/`, which the main Express server serves at `/admin` (see `../src/api/startServer.ts`) — no separate deployment needed.
