# Deployment Guide

## Netlify (Production)

### One-time Setup

1. Connect repo to Netlify
2. Build command: `npm ci && npm run build`
3. Publish directory: `dist/`
4. Environment variables:
   - `VITE_API_URL = https://terracoreapp.co/api/v1`
   - `VITE_GOOGLE_OAUTH_CLIENT_ID = <value from Google Cloud Console>`
5. Deploy triggers on push to `main`

### What's Included

- `netlify.toml` — CSP headers, SPA fallback (`/* → /index.html`), immutable cache for hashed assets
- `.github/workflows/ci.yml` — lint + build check on every push/PR

### Security Headers (netlify.toml)

| Header | Value |
|--------|-------|
| Content-Security-Policy | script-src 'self' + accounts.google.com |
| Strict-Transport-Security | max-age=31536000; includeSubDomains; preload |
| X-Content-Type-Options | nosniff |
| X-Frame-Options | SAMEORIGIN |

### Verify Deployment

- `https://app.terracoreapp.co/ingresar` → page loads
- DevTools → Network → response headers include `content-security-policy`
- DevTools → Console → zero CSP violations

### Troubleshooting

| Symptom | Fix |
|---------|-----|
| Blank screen after deploy | Stale lazy chunk; hard refresh (Ctrl+Shift+R) |
| Login redirect loop | Backend not returning valid token or CORS blocked |
| 404 on deep links | SPA fallback missing in netlify.toml |
| API calls hit wrong host | `VITE_API_URL` must be full URL; don't double `/api` |
