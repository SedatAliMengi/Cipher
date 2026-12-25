import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/literata'
import '@fontsource-variable/literata/wght-italic.css'
import '../src/styles/tokens.css'
import '../src/styles/base.css'
import '../src/styles/ui.css'
import '../src/screens/new/new.css'
import '../src/screens/settings.css'
import './site.css'
import { api } from './demo/api'
import Site from './Site'

window.cipher = api

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Site />
  </StrictMode>
)
