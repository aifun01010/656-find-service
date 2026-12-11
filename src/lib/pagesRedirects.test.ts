import redirects from "../../public/_redirects?raw"
import { describe, expect, it } from "vitest"

function redirectRules(source: string): { from: string; to: string; status: string }[] {
  return source
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => {
      const [from, to, status = "302"] = line.split(/\s+/)
      return { from: from ?? "", to: to ?? "", status }
    })
}

describe("Pages redirects for extra pages", () => {
  const rules = redirectRules(redirects)

  it("serves /tools, /dental and /voucher, with and without a trailing slash, from the SPA shell", () => {
    expect(rules).toEqual([
      { from: "/tools", to: "/", status: "200" },
      { from: "/tools/", to: "/", status: "200" },
      { from: "/dental", to: "/", status: "200" },
      { from: "/dental/", to: "/", status: "200" },
      { from: "/voucher", to: "/", status: "200" },
      { from: "/voucher/", to: "/", status: "200" },
    ])
  })

  it("does not rewrite either path to /index.html", () => {
    for (const rule of rules) {
      expect(rule.to).not.toMatch(/\/index(\.html)?$/)
    }
  })
})
