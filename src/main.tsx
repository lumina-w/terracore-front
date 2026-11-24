import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { GoogleOAuthProvider } from '@react-oauth/google'
import './index.css'
import App from './App.tsx'
import { InitialSkeletonProvider } from './components/ui/skeleton'
import { dropLegacyApiCache } from './lib/swCache'
import { installMotion } from './lib/motion'

// Older builds let the service worker keep API answers in Cache Storage, shared by every
// account on the device. Nothing reads that cache any more: an existing install deletes it here.
void dropLegacyApiCache()
installMotion()

createRoot(document.getElementById('root')!).render(
  <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID as string}>
    <StrictMode>
      <InitialSkeletonProvider>
        <App />
      </InitialSkeletonProvider>
    </StrictMode>
  </GoogleOAuthProvider>,
)
