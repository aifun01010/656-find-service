import { lazy, Suspense, useEffect, useState } from "react"
import App from "./App.tsx"
import DentalPage from "./components/DentalPage.tsx"
import MobilityPage from "./components/MobilityPage.tsx"

const VoucherPage = lazy(() => import("./components/VoucherPage.tsx"))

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
  if (path === "/voucher") {
    return (
      <Suspense fallback={<p className="wrap" role="status">正在載入搵社區券服務…</p>}>
        <VoucherPage onNavigate={go} />
      </Suspense>
    )
  }
  return <App onNavigate={go} />
}
