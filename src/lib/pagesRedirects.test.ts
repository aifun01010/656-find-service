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

describe("Pages redirects for the tools page", () => {
  const rules = redirectRules(redirects)

  it("serves both /tools and /tools/ from the SPA shell", () => {
    expect(rules).toEqual([
      { from: "/tools", to: "/", status: "200" },
      { from: "/tools/", to: "/", status: "200" },
    ])
  })

  it("does not rewrite either path to /index.html", () => {
    for (const rule of rules) {
      expect(rule.to).not.toMatch(/\/index(\.html)?$/)
    }
  })
})
