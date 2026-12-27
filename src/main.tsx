import '@fontsource-variable/figtree'
import '@fontsource-variable/gabarito'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import './styles.css'

registerSW({ immediate: true })
createRoot(document.getElementById('root')!).render(<App />)
