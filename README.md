# TerraCore — Frontend

TerraCore is a web-based farm management platform ("campo inteligente") that lets agricultural operations track animals, inventory (supplies and tools), production batches, and animal health records. It is a multi-tenant SaaS with a trial/billing system and role-based access control.

## Tech Stack

| Package | Version |
|---|---|
| react | ^19.2.5 |
| react-dom | ^19.2.5 |
| react-router-dom | ^7.14.2 |
| typescript | ~6.0.2 |
| vite | ^8.0.10 |
| tailwindcss | ^4.2.4 |
| @tailwindcss/vite | ^4.2.4 |
| @vitejs/plugin-react | ^6.0.1 |
| recharts | ^3.8.1 |
| lucide-react | ^1.14.0 |
| @react-oauth/google | ^0.13.5 |
| class-variance-authority | ^0.7.1 |
| clsx | ^2.1.1 |
| tailwind-merge | ^3.5.0 |

Tailwind v4 is configured entirely through `@tailwindcss/vite` — there is no `tailwind.config.js`.

## Directory Structure

```
TerraCore-App-Frontend/
├── public/
│   ├── favicon.ico
│   └── logo.png
├── src/
│   ├── App.tsx                        # Root router + route guards
│   ├── App.css
│   ├── main.tsx
│   ├── index.css
│   ├── vite-env.d.ts
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppLayout.tsx          # Shell: sidebar + header + trial banner
│   │   │   └── SidebarNav.tsx         # Collapsible nav sidebar
│   │   ├── molecules/
│   │   │   ├── input-group.tsx        # Label + input + helper/error text
│   │   │   └── segmented.tsx          # Segmented control component
│   │   ├── shared/
│   │   │   ├── ActivateLicenseModal.tsx
│   │   │   ├── PageLoader.tsx
│   │   │   ├── ProfileModal.tsx
│   │   │   └── TrialBanner.tsx
│   │   └── ui/
│   │       ├── button.tsx
│   │       ├── checkbox.tsx
│   │       ├── icon.tsx               # Lucide icon wrapper
│   │       ├── input.tsx
│   │       └── label.tsx
│   ├── context/
│   │   └── auth-context.tsx           # AuthProvider + useAuth
│   ├── features/
│   │   ├── animales/
│   │   │   ├── animales-page.tsx
│   │   │   ├── animalesService.ts
│   │   │   └── types.ts
│   │   ├── auth/
│   │   │   ├── forgot-password-form.tsx
│   │   │   └── login-page.tsx
│   │   ├── dashboard/
│   │   │   └── dashboard-page.tsx
│   │   ├── herramientas/
│   │   │   ├── herramientas-page.tsx
│   │   │   ├── herramientasService.ts
│   │   │   └── types.ts
│   │   ├── insumos/
│   │   │   ├── insumos-page.tsx
│   │   │   ├── insumosService.ts
│   │   │   └── types.ts
│   │   ├── produccion/
│   │   │   ├── produccion-page.tsx
│   │   │   ├── produccionService.ts
│   │   │   └── types.ts
│   │   ├── salud-animal/
│   │   │   ├── salud-animal-page.tsx
│   │   │   ├── saludService.ts
│   │   │   └── types.ts
│   │   └── usuarios/
│   │       ├── tipos.ts
│   │       ├── usuarios-page.tsx
│   │       └── usuariosService.ts
│   ├── hooks/
│   │   ├── useAnimales.ts
│   │   ├── useHerramientas.ts
│   │   ├── useInsumos.ts
│   │   ├── useProduccion.ts
│   │   ├── useRole.ts
│   │   ├── useSaludAnimal.ts
│   │   ├── useTenantStatus.ts
│   │   └── useUsuarios.ts
│   ├── lib/
│   │   └── utils.ts                   # cn() helper
│   ├── pages/
│   │   └── reset-password.tsx
│   └── services/
│       └── auth.ts                    # All auth service functions
├── CLAUDE.md
├── index.html
├── package.json
├── tsconfig.app.json
├── tsconfig.node.json
└── vite.config.ts
```

## Running Locally

```bash
# Install dependencies
npm install

# Start the development server (http://localhost:5173)
npm run dev

# Type-check and build for production
npm run build

# Preview the production build
npm run preview

# Run ESLint
npm run lint
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | Production | Base URL for the Django API (e.g. `https://api.example.com/api/v1`). In dev this is not used — the Vite proxy handles `/api` instead. |

In development, all requests to `/api/*` are proxied by Vite to `http://192.168.25.239:8000` (configured in `vite.config.ts`). The proxy rewrites are transparent to the browser.

## API Proxy Configuration

`vite.config.ts`:

```ts
server: {
  proxy: {
    "/api": {
      target: "http://192.168.25.239:8000",
      changeOrigin: true,
    },
  },
},
```

The `@` alias resolves to `./src`.

## Auth Tokens

Tokens are stored in `localStorage` under the keys `tc_access` (JWT access token) and `tc_refresh` (refresh token). The helper `getAuthHeader()` from `src/services/auth.ts` returns `{ Authorization: "Bearer <token>" }` and must be included in every authenticated fetch call.

## Route Guards

- `ProtectedRoute` — checks `token` from `useAuth()`; redirects to `/login` if absent.
- `PublicRoute` — redirects to `/dashboard` if already authenticated.
- `/reset-password` — public, no guard.
