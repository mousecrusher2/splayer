import { CSPProvider } from '@base-ui/react/csp-provider'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './components/App'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('#root がありません')

createRoot(root).render(
  <StrictMode>
    {/* `style-src 'self'` のまま動かすため、部品に `<style>` を挿入させない(contracts/deployment.md)。 */}
    <CSPProvider disableStyleElements>
      <App />
    </CSPProvider>
  </StrictMode>,
)
