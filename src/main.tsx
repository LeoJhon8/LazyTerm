import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@xterm/xterm/css/xterm.css'
import './index.css'
import App from './App.tsx'
import { TooltipProvider } from './components/ui/tooltip'
import { IS_IOS } from './lib/platform'

if (IS_IOS) {
  document.documentElement.classList.add('ios')
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (viewport) viewport.content += ', viewport-fit=cover'
}

// Disable the native WebView context menu in production builds only.
// Custom Radix UI context menus are unaffected because they call
// event.preventDefault() themselves before the event reaches document.
if (import.meta.env.PROD) {
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

const app = <TooltipProvider delayDuration={450}><App /></TooltipProvider>

createRoot(document.getElementById('root')!).render(
  import.meta.env.DEV ? app : <StrictMode>{app}</StrictMode>,
)
