import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { WagmiProvider } from 'wagmi'
import './index.css'
import App from './App.tsx'
import { wagmiConfig } from './lib/wagmi'
import { PrivacyProvider } from './lib/privacy'
import { SettingsProvider } from './lib/settings'
import { LanguageProvider } from './i18n/language'
import { ThemeProvider } from './lib/theme'

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <PrivacyProvider>
          <SettingsProvider>
            <LanguageProvider>
              <ThemeProvider>
                <App />
              </ThemeProvider>
            </LanguageProvider>
          </SettingsProvider>
        </PrivacyProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
)
