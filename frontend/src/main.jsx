import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import DialogHost from './components/DialogHost.jsx'
import ValidationHost from './components/ValidationHost.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { disableNumberInputWheel } from './lib/disableNumberWheel.js'

disableNumberInputWheel()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <DialogHost />
        <ValidationHost />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
