import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import App from "./App.tsx"
import { SystemNoticeCenter } from "./components/SystemNotice.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SystemNoticeCenter />
    <App />
  </StrictMode>,
)
