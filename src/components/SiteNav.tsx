export function SiteNav({ current, onNavigate }: { current: "service" | "tools" | "dental" | "voucher", onNavigate: (to: string) => void }) {
  const items = [
    { id: "service" as const, href: "/", label: "搵服務" },
    { id: "tools" as const, href: "/tools", label: "搵輔助工具" },
    { id: "dental" as const, href: "/dental", label: "搵牙科服務" },
    { id: "voucher" as const, href: "/voucher", label: "搵社區券服務" },
  ]
  return (
    <nav className="site-nav" aria-label="網站頁面">
      {items.map((item) => (
        <a
          key={item.id}
          href={item.href}
          aria-current={current === item.id ? "page" : undefined}
          onClick={(event) => {
            event.preventDefault()
            onNavigate(item.href)
          }}
        >
          {item.label}
        </a>
      ))}
    </nav>
  )
}
