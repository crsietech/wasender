import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ConfirmationProvider } from './components/Confirmation'
import './index.css'
import { installMockWasender } from './mockWasender'

// Install the browser-mode mock before React mounts.
// In Electron, window.wasender is already set by preload.ts, so this is a no-op.
installMockWasender()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfirmationProvider><App /></ConfirmationProvider>
  </React.StrictMode>
)
