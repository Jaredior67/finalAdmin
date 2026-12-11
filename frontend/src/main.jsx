import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { startBuildVersionWatcher } from './utils/buildVersion.js'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Warn (and offer Reload) when a newer build is deployed while this tab stays
// open. Without it a long-lived tab keeps running the old bundle forever and
// freshly deployed fixes look like they never happened.
startBuildVersionWatcher()
