export function SiteNav({ current, onNavigate }: { current: "service" | "tools", onNavigate: (to: string) => void }) {
  const items = [
    { id: "service" as const, href: "/", label: "搵服務" },
    { id: "tools" as const, href: "/tools", label: "搵輔助工具" },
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
