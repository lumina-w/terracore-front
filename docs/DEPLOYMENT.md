# Deployment Guide

## Hostinger VPS (staging and production)

The app ships as a Docker image (`Dockerfile`, nginx serving `dist/`) and runs on
the same Hostinger VPS as the backend. There is no static-hosting provider.

### Pipeline

1. A PR merges into `stg` or `main` (never a direct push; see `CLAUDE.md` § Git flow).
2. `cd-staging.yml` (push to `stg`) or `cd-production.yml` (push to `main`) re-runs
   `format:check`, `lint`, `test` and `build` as a gate.
3. It builds the image with the four `VITE_*` values as build-args, scans it with
   Trivy (fails on any fixable CRITICAL) and pushes it to GHCR with a single tag:
   `stg-<full commit sha>` or `main-<full commit sha>`.
4. It sends a `repository_dispatch` with the image digest to `terracore-back`, whose
   `deploy-on-dispatch.yml` pulls that digest and restarts the container on the VPS.

### Build-time variables

`VITE_*` values are baked into the bundle at build time, so they are GitHub
Actions secrets used as Docker build-args, not runtime env:

- `VITE_API_URL = https://terracoreapp.co/api/v1`
- `VITE_GOOGLE_OAUTH_CLIENT_ID = <value from Google Cloud Console>`
- `VITE_WOMPI_PUBLIC_KEY = <pub_prod_* in production>`
- `VITE_WOMPI_BASE_URL = <Wompi API base URL>`

The staging publish job reads them from the `staging` GitHub Environment; the
production one from the repo-level secrets (see `CLAUDE.md` for why it has no
`environment: production` pin).

### What's Included

- `nginx.conf` (inside the image): SPA fallback (`try_files … /index.html`),
  immutable cache for hashed `/assets/`, `no-cache` for `index.html` and the PWA
  service worker `sw.js`.
- Security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options) are set by
  the VPS reverse proxy, in `terracore-back/backend/nginx/nginx.prod.conf` (and
  `nginx.stg.conf`), not in this repo.
- `.github/workflows/ci.yml`: thin caller of `ci-reusable.yml` in
  `lumina-w/.github`. Format, lint, test, build and a gitleaks scan on every PR,
  on the self-hosted build runners. No build-only Docker check until the kaniko
  design lands.

### Verify Deployment

- `https://app.terracoreapp.co/ingresar` → page loads
- DevTools → Network → response headers include `content-security-policy`
- DevTools → Console → zero CSP violations

### Troubleshooting

| Symptom | Fix |
|---------|-----|
| Blank screen after deploy | Stale lazy chunk; hard refresh (Ctrl+Shift+R) |
| Login redirect loop | Backend not returning valid token or CORS blocked |
| 404 on deep links | SPA fallback missing in `nginx.conf` (`try_files`) |
| API calls hit wrong host | `VITE_API_URL` must be full URL; don't double `/api` |
| CSP violation in the console | Update the CSP in `terracore-back/backend/nginx/nginx.prod.conf` |
