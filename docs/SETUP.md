# Setup local — TerraCore Frontend

Última actualización: 2026-11-17

## Requisitos

| Herramienta       | Versión mínima                             |
| ----------------- | ------------------------------------------ |
| Node.js           | 20.x                                       |
| npm               | 10.x (incluido con Node 20)                |
| Backend TerraCore | `http://terracore-back.localhost:8003` (dev) |

## Clonar e instalar

```bash
git clone git@github.com:lumina-w/TerraCore-App-Frontend.git
cd TerraCore-App-Frontend
npm ci
```

## Variables de entorno

```bash
cp .env.example .env.local
```

Editar `.env.local`:

```
# Solo necesario para builds de producción.
# En dev, Vite hace proxy automático a terracore-back.localhost:8003
VITE_API_URL=https://terracoreapp.co/api/v1

# Obtener en: console.cloud.google.com → APIs → Credentials → OAuth 2.0 Client IDs
VITE_GOOGLE_OAUTH_CLIENT_ID=tu-client-id-aqui

# Pasarela Wompi, necesaria para tokenizar tarjetas (pub_test_* en sandbox;
# nunca pegues una pub_prod_* en tu .env local)
VITE_WOMPI_PUBLIC_KEY=pub_test_tu-llave-aqui
VITE_WOMPI_BASE_URL=https://sandbox.wompi.co/v1
```

En desarrollo **no es necesario** `VITE_API_URL` — el proxy de Vite en `vite.config.ts` redirige `/api/*` al backend local.

## Levantar servidor de desarrollo

```bash
npm run dev
# → http://terracore-front.localhost:5176
```

El backend debe estar corriendo antes de hacer login.

## Verificar que todo funciona

1. Abrir `http://terracore-front.localhost:5176/ingresar`
2. Ingresar credenciales válidas del backend local
3. Verificar que el dashboard carga sin errores en consola

## Comandos útiles

```bash
npm run lint          # ESLint — debe pasar con 0 warnings
npm run build         # Build de producción → dist/
npm run preview       # Servir el build de dist/ localmente
npm run test          # Correr todos los tests una vez
npm run test:watch    # Tests en modo watch
npm run test:coverage # Reporte de cobertura (V8)
npm run type-check    # tsc -b --force (tsc --noEmit no revisa nada aquí)
npm run format:check  # Prettier, igual que el CI
```

## Troubleshooting

| Síntoma                                | Solución                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| Pantalla en blanco                     | Backend no está corriendo o CORS bloqueado                                              |
| Error `401` en todas las llamadas      | Token expirado; cerrar sesión y volver a ingresar                                       |
| `VITE_GOOGLE_OAUTH_CLIENT_ID` inválido | Verificar que el origin `http://terracore-front.localhost:5176` esté autorizado en Google Cloud Console |
| Puerto 5176 ocupado                    | `npm run dev`                                                            |
