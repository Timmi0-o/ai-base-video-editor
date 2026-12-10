import '@fontsource-variable/inter'
import '@timmi0-o/frontend-core/ui-kit/social/styles.css'
import { uiKit } from '@timmi0-o/frontend-core/ui-kit'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { router } from '@/router'
import './styles.css'

document.body.dataset.uiKit = uiKit
const theme = window.matchMedia('(prefers-color-scheme: dark)')
const applyTheme = (): void => {
  document.documentElement.classList.toggle('dark', theme.matches)
}
applyTheme()
theme.addEventListener('change', applyTheme)

const root = document.getElementById('root')
if (!root) throw new Error('root missing')

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
)