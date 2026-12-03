import { useEffect, useState } from "react"
import App from "./App.tsx"
import DentalPage from "./components/DentalPage.tsx"
import MobilityPage from "./components/MobilityPage.tsx"

function normalizePath(path: string): string {
  const clean = path.split("?")[0]?.split("#")[0] || "/"
  if (clean.length > 1 && clean.endsWith("/")) return clean.slice(0, -1)
  return clean || "/"
}

function useRoute() {
  const [path, setPath] = useState(() => normalizePath(window.location.pathname))
  useEffect(() => {
    const onPop = () => setPath(normalizePath(window.location.pathname))
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])
  function go(to: string) {
    const next = normalizePath(to)
    if (next !== normalizePath(window.location.pathname)) window.history.pushState(null, "", next)
    setPath(next)
    window.scrollTo(0, 0)
  }
  return { path, go }
}

export default function Root() {
  const { path, go } = useRoute()
  if (path === "/tools") return <MobilityPage onNavigate={go} />
  if (path === "/dental") return <DentalPage onNavigate={go} />
  return <App onNavigate={go} />
}
