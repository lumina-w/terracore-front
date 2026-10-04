# Deployment Guide

Last updated: 2026-10-04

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

| Variable                      | Production                                                                                | Staging                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `VITE_API_URL`                | `https://terracoreapp.co/api/v1`                                                          | `https://stg.terracoreapp.co/api/v1`                                           |
| `VITE_GOOGLE_OAUTH_CLIENT_ID` | Google OAuth client with `https://app.terracoreapp.co` as an authorized JavaScript origin | a client with `https://stg.terracoreapp.co` as an authorized JavaScript origin |
| `VITE_WOMPI_PUBLIC_KEY`       | `pub_prod_*`                                                                              | `pub_test_*`                                                                   |
| `VITE_WOMPI_BASE_URL`         | the Wompi production API                                                                  | the Wompi sandbox API                                                          |

The staging publish job reads them from the `staging` GitHub Environment; the
production one from the repo-level secrets (see `CLAUDE.md` for why it has no
`environment: production` pin).

The staging column is a requirement, not a record of what is set: GitHub does not show a
secret's value again. A staging bundle built with the production `VITE_API_URL` makes
the staging UI call the production API, which the browser then blocks (CORS) or, worse,
lets through. Check what a published bundle really carries, on the VPS, printing only
domains and key prefixes (`terracore-stg-front` for staging, the production front
container for production):

```bash
D=/usr/share/nginx/html
docker exec terracore-stg-front sh -c "grep -rhoE 'https://[A-Za-z0-9.-]*terracoreapp\.co[A-Za-z0-9/._-]*' $D | sort | uniq -c"
docker exec terracore-stg-front sh -c "grep -rhoE 'pub_(test|prod)_|(sandbox|production)\.wompi\.co' $D | sort | uniq -c"
```

Checked this way on 2026-09-30: the staging bundle calls `https://stg.terracoreapp.co`
and carries a `pub_test_` key and `sandbox.wompi.co`; the production one carries
`https://app.terracoreapp.co/`, a `pub_prod_` key and `production.wompi.co`. Both bundles
also contain `https://app.terracoreapp.co/` in `index.html` and `robots.txt` (canonical,
Open Graph, sitemap), so staging presents production's address to a crawler.

### Manual runs

Running `CD Staging` by hand (`workflow_dispatch`) builds, scans and pushes an image to
GHCR and prints its digest, but it does not notify `terracore-back`: the notification
only runs on an actual push to `stg`, because a manual run has no guaranteed target
branch. To deploy such a digest, run **Deploy on Front Image Update** in
`terracore-back` (Actions, _Run workflow_) with `environment` `stg` and that
`image_digest`.

### What's Included

- `nginx.conf` (inside the image): SPA fallback (`try_files … /index.html`),
  immutable cache for hashed `/assets/`, `no-cache` for `index.html` and the PWA
  service worker `sw.js`.
- Security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options) are set by
  the VPS reverse proxy, in `terracore-back/backend/nginx/nginx.prod.conf` (and
  `nginx.stg.conf`), not in this repo.
- `.github/workflows/ci.yml`: format, lint, test, build, a build-only Docker check
  and a gitleaks scan on every PR.

### Verify Deployment

- `https://app.terracoreapp.co/ingresar` → page loads (production)
- `https://stg.terracoreapp.co/ingresar` → page loads (staging; its `assets/index-*.js`
  differs from the production one, which proves the hostname reaches the staging nginx)
- DevTools → Network → response headers include `content-security-policy`
- DevTools → Console → zero CSP violations

### Troubleshooting

| Symptom                      | Fix                                                              |
| ---------------------------- | ---------------------------------------------------------------- |
| Blank screen after deploy    | Stale lazy chunk; hard refresh (Ctrl+Shift+R)                    |
| Login redirect loop          | Backend not returning valid token or CORS blocked                |
| 404 on deep links            | SPA fallback missing in `nginx.conf` (`try_files`)               |
| API calls hit wrong host     | `VITE_API_URL` must be full URL; don't double `/api`             |
| CSP violation in the console | Update the CSP in `terracore-back/backend/nginx/nginx.prod.conf` |
