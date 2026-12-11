import { describe, expect, it } from "vitest"
import {
  buildWhatsApp,
  filterVoucherUnits,
  formatQuota,
  serviceItemChoice,
  voucherMeta,
  voucherUnits,
} from "./voucher"
import type { VoucherUnit } from "./voucher"

function unit(partial: Partial<VoucherUnit> & Pick<VoucherUnit, "id" | "districtId" | "no">): VoucherUnit {
  return {
    org: partial.id,
    name: partial.id,
    address: "地址",
    centreQuota: null,
    homeQuota: null,
    centreServices: [],
    homeCareServices: [],
    homeSupportServices: [],
    otherServices: [],
    phones: ["2111 1111"],
    infoUrl: null,
    pdfUrl: "https://www.swd.gov.hk/example.pdf",
    ...partial,
  }
}

describe("filterVoucherUnits", () => {
  const rows = [
    unit({ id: "e-2", districtId: "eastern", no: 2, centreQuota: { value: 10, note: null }, homeQuota: null }),
    unit({ id: "e-5", districtId: "eastern", no: 5, centreQuota: { value: 10, note: "專為認知障礙症長者" }, homeQuota: { value: 30, note: null } }),
    unit({ id: "e-1", districtId: "eastern", no: 1, centreQuota: null, homeQuota: null }),
    unit({ id: "w-1", districtId: "wanchai", no: 1, centreQuota: { value: 40, note: null }, homeQuota: null }),
    unit({ id: "e-9", districtId: "eastern", no: 9, centreQuota: { value: 3, note: null }, homeQuota: { value: 3, note: null } }),
  ]

  it("adds both quotas for 全部, ignores a blank category, and does not drop the unit", () => {
    const sorted = filterVoucherUnits(rows, "eastern", "all").map((item) => item.id)
    expect(sorted).toEqual(["e-5", "e-2", "e-9", "e-1"])
  })

  it("drops units with a blank quota for the selected category, and keeps a noted number", () => {
    expect(filterVoucherUnits(rows, "eastern", "centre").map((item) => item.id)).toEqual(["e-2", "e-5", "e-9"])
    expect(filterVoucherUnits(rows, "eastern", "home").map((item) => item.id)).toEqual(["e-5", "e-9"])
    const noted = unit({
      id: "noted",
      districtId: "eastern",
      no: 18,
      homeQuota: { value: 3, note: "專為認知障礙症長者" },
    })
    const centreOnly = unit({
      id: "centre-only",
      districtId: "eastern",
      no: 4,
      centreQuota: { value: 20, note: null },
      centreServices: ["日間照顧服務"],
    })
    expect(filterVoucherUnits([noted, centreOnly], "eastern", "home").map((item) => item.id)).toEqual(["noted"])
    expect(filterVoucherUnits([noted, centreOnly], "eastern", "centre").map((item) => item.id)).toEqual(["centre-only"])
  })

  it("keeps the district PDF order when the sort quota is the same", () => {
    const shuffled = [rows[1]!, rows[0]!, rows[4]!]
    const tied = filterVoucherUnits(shuffled, "all", "centre").map((item) => item.id)
    expect(tied.indexOf("e-2")).toBeLessThan(tied.indexOf("e-5"))
    const across = filterVoucherUnits(
      [
        unit({ id: "w-4", districtId: "wanchai", no: 4, homeQuota: { value: 10, note: null } }),
        unit({ id: "e-8", districtId: "eastern", no: 8, homeQuota: { value: 10, note: null } }),
        unit({ id: "e-3", districtId: "eastern", no: 3, homeQuota: { value: 10, note: null } }),
      ],
      "all",
      "home",
    ).map((item) => item.id)
    expect(across).toEqual(["e-3", "e-8", "w-4"])
  })

  it("uses the leading number and keeps the note", () => {
    expect(formatQuota({ value: 20, note: "專為認知障礙症長者" })).toBe("20（專為認知障礙症長者）")
    expect(formatQuota(null)).toBe("沒有提供")
  })
})

describe("service item filter", () => {
  const careExtended = serviceItemChoice("homeCareServices", "在正常服務時間以外提供的家居為本服務").id
  const supportExtended = serviceItemChoice("homeSupportServices", "在正常服務時間以外提供的家居為本服務").id
  const rehab = serviceItemChoice("homeCareServices", "復康運動").id

  const rows = [
    unit({
      id: "high",
      districtId: "eastern",
      no: 8,
      homeQuota: { value: 40, note: null },
      homeCareServices: ["復康運動", "護理服務"],
    }),
    unit({
      id: "same-later",
      districtId: "eastern",
      no: 6,
      homeQuota: { value: 10, note: null },
      homeCareServices: ["復康運動"],
    }),
    unit({
      id: "same-earlier",
      districtId: "eastern",
      no: 2,
      homeQuota: { value: 10, note: null },
      homeCareServices: ["復康運動"],
    }),
    unit({
      id: "support-only",
      districtId: "eastern",
      no: 3,
      homeQuota: { value: 70, note: null },
      homeSupportServices: ["在正常服務時間以外提供的家居為本服務", "復康運動"],
    }),
    unit({
      id: "care-extended",
      districtId: "eastern",
      no: 4,
      homeQuota: { value: 15, note: null },
      homeCareServices: ["在正常服務時間以外提供的家居為本服務"],
    }),
    unit({
      id: "other-district",
      districtId: "wanchai",
      no: 1,
      homeQuota: { value: 99, note: null },
      homeCareServices: ["復康運動"],
    }),
    unit({
      id: "no-home-quota",
      districtId: "eastern",
      no: 1,
      centreQuota: { value: 80, note: null },
      homeCareServices: ["復康運動"],
    }),
  ]

  it("does not drop units when the service item is 全部", () => {
    expect(filterVoucherUnits(rows, "eastern", "home", "all").map((item) => item.id)).toEqual(
      filterVoucherUnits(rows, "eastern", "home").map((item) => item.id),
    )
    expect(filterVoucherUnits(rows, "eastern", "home", "all").map((item) => item.id)).toEqual([
      "support-only",
      "high",
      "care-extended",
      "same-earlier",
      "same-later",
    ])
  })

  it("keeps only units that list the chosen item in that group, then sorts by quota", () => {
    expect(filterVoucherUnits(rows, "eastern", "home", rehab).map((item) => item.id)).toEqual([
      "high",
      "same-earlier",
      "same-later",
    ])
    expect(filterVoucherUnits(rows, "eastern", "home", careExtended).map((item) => item.id)).toEqual(["care-extended"])
    expect(filterVoucherUnits(rows, "eastern", "home", supportExtended).map((item) => item.id)).toEqual(["support-only"])
  })

  it("matches the three source wordings to the nearby option without rewriting them", () => {
    const centreExtended = serviceItemChoice("centreServices", "在中心服務時間以外提供的日間照顧服務").id
    const escort = serviceItemChoice("centreServices", "陪同接送服務").id
    const rent = serviceItemChoice("otherServices", "輔助科技產品租用服務").id
    const daytime = filterVoucherUnits(voucherUnits, "all", "all", centreExtended)
    const escortRows = filterVoucherUnits(voucherUnits, "all", "all", escort)
    const rentRows = filterVoucherUnits(voucherUnits, "all", "all", rent)
    const variantDay = voucherUnits.filter((item) => item.centreServices.includes("在正常服務時間以外提供的日間照顧服務"))
    const variantEscort = voucherUnits.filter((item) => item.centreServices.includes("陪同服務"))
    const variantRent = voucherUnits.filter((item) => item.otherServices.includes("輔助科技產品租借服務"))
    expect(variantDay).toHaveLength(6)
    expect(variantEscort).toHaveLength(1)
    expect(variantRent).toHaveLength(24)
    expect(variantDay.every((item) => daytime.some((row) => row.id === item.id))).toBe(true)
    expect(variantEscort.every((item) => escortRows.some((row) => row.id === item.id))).toBe(true)
    expect(variantRent.every((item) => rentRows.some((row) => row.id === item.id))).toBe(true)
    expect(variantEscort[0]?.id).toBe("wong-tai-sin-71")
    expect(variantEscort[0]?.centreServices).toContain("陪同服務")
    expect(variantEscort[0]?.centreServices).not.toContain("陪同接送服務")
    expect(variantRent[0]?.otherServices).toContain("輔助科技產品租借服務")
    expect(variantRent.every((item) => !item.otherServices.includes("輔助科技產品租用服務"))).toBe(true)
  })

  it("restores 言語治療 for 仁和 in every district and includes those rows in that filter", () => {
    const ids = [
      "eastern-20", "wanchai-24", "central-western-23", "southern-21", "islands-6", "kwun-tong-35",
      "wong-tai-sin-28", "sai-kung-15", "sham-shui-po-27", "kowloon-city-22", "yau-tsim-mong-39",
      "sha-tin-27", "tai-po-17", "north-14", "kwai-tsing-27", "tsuen-wan-27", "tuen-mun-24", "yuen-long-14",
    ]
    const speech = serviceItemChoice("otherServices", "言語治療").id
    const matched = filterVoucherUnits(voucherUnits, "all", "all", speech)
    expect(ids).toHaveLength(18)
    for (const id of ids) {
      const row = voucherUnits.find((item) => item.id === id)
      expect(row?.name).toBe("仁和專業護理服務有限公司")
      expect(row?.otherServices).toEqual(["言語治療"])
      expect(matched.some((item) => item.id === id)).toBe(true)
    }
    expect(matched.filter((item) => ids.includes(item.id))).toHaveLength(18)
  })
})

describe("community voucher catalogue", () => {
  it("keeps one row per district PDF entry, with official links", () => {
    expect(voucherUnits).toHaveLength(2043)
    expect(voucherMeta.districts).toHaveLength(18)
    expect(voucherMeta.revisedOn).toBe("2026-12-10")
    expect(voucherMeta.verifiedOn).toBe("2026-12-11")
    const ids = voucherUnits.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const district of voucherMeta.districts) {
      const nums = voucherUnits.filter((item) => item.districtId === district.id).map((item) => item.no)
      expect(nums).toEqual([...nums].sort((a, b) => a - b))
      expect(nums[0]).toBe(1)
      expect(nums[nums.length - 1]).toBe(nums.length)
      expect(district.pdfUrl).toMatch(/^https:\/\/www\.swd\.gov\.hk\/storage\/asset\/section\/736\/tc\/10\.12\.2026\//)
    }
    for (const item of voucherUnits) {
      expect(item.phones.length).toBeGreaterThan(0)
      expect(item.pdfUrl).toBe(voucherMeta.districts.find((district) => district.id === item.districtId)?.pdfUrl)
      if (item.infoUrl) expect(item.infoUrl).toContain("elderlyinfo.swd.gov.hk")
    }
  })

  it("keeps the quotas that an earlier extract dropped, and the source columns that do not match", () => {
    const home = voucherUnits.find((item) => item.id === "sham-shui-po-40")
    expect(home?.name).toBe("家怡康有限公司")
    expect(home?.homeQuota).toEqual({ value: 10, note: null })
    expect(home?.centreQuota).toBeNull()

    const blessing = voucherUnits.find((item) => item.id === "yuen-long-109")
    expect(blessing?.name).toBe("豐盛長者照顧服務")
    expect(blessing?.homeQuota).toEqual({ value: 70, note: null })

    const saiKung = voucherUnits.find((item) => item.id === "tai-po-51")
    expect(saiKung?.name).toBe("西貢區社區中心")
    expect(saiKung?.centreQuota).toBeNull()
    expect(saiKung?.homeQuota).toEqual({ value: 20, note: null })
    expect(saiKung?.centreServices).toContain("日間照顧服務")
    expect(saiKung?.homeCareServices.length).toBeGreaterThan(0)

    const yanOi = voucherUnits.find((item) => item.id === "tuen-mun-18")
    expect(yanOi?.name).toContain("仁愛堂(友愛)")
    expect(yanOi?.centreQuota).toEqual({ value: 20, note: "專為認知障礙症長者" })
    expect(yanOi?.homeQuota).toEqual({ value: 3, note: "專為認知障礙症長者" })
    expect(yanOi?.homeCareServices).toEqual([])
    expect(yanOi?.homeSupportServices).toEqual([])
  })

  it("sorts the published rows by the same quota rules", () => {
    for (const service of ["all", "centre", "home"] as const) {
      const districtRows = voucherUnits.filter((item) => item.districtId === "sham-shui-po")
      const sorted = filterVoucherUnits(voucherUnits, "sham-shui-po", service)
      const expected = service === "all"
        ? districtRows.length
        : districtRows.filter((item) => (service === "centre" ? item.centreQuota : item.homeQuota) != null).length
      expect(sorted).toHaveLength(expected)
      for (const item of sorted) {
        if (service === "centre") expect(item.centreQuota).not.toBeNull()
        if (service === "home") expect(item.homeQuota).not.toBeNull()
      }
      for (let index = 1; index < sorted.length; index += 1) {
        const previous = sorted[index - 1]!
        const current = sorted[index]!
        const previousKey = service === "centre"
          ? previous.centreQuota?.value ?? null
          : service === "home"
            ? previous.homeQuota?.value ?? null
            : previous.centreQuota == null && previous.homeQuota == null
              ? null
              : (previous.centreQuota?.value ?? 0) + (previous.homeQuota?.value ?? 0)
        const currentKey = service === "centre"
          ? current.centreQuota?.value ?? null
          : service === "home"
            ? current.homeQuota?.value ?? null
            : current.centreQuota == null && current.homeQuota == null
              ? null
              : (current.centreQuota?.value ?? 0) + (current.homeQuota?.value ?? 0)
        if (previousKey == null) expect(currentKey).toBeNull()
        else if (currentKey != null) expect(previousKey).toBeGreaterThanOrEqual(currentKey)
        if (previousKey === currentKey) expect(previous.no).toBeLessThan(current.no)
      }
    }
  })

  it("keeps a noted home quota and drops a blank one from the Eastern home list", () => {
    const eastern = voucherUnits.filter((item) => item.districtId === "eastern")
    const home = filterVoucherUnits(voucherUnits, "eastern", "home")
    expect(eastern).toHaveLength(120)
    expect(home).toHaveLength(118)
    expect(home.every((item) => item.homeQuota != null)).toBe(true)
    expect(filterVoucherUnits(voucherUnits, "tuen-mun", "home").some((item) => item.id === "tuen-mun-18")).toBe(true)
    expect(filterVoucherUnits(voucherUnits, "tai-po", "centre").some((item) => item.id === "tai-po-51")).toBe(false)
    expect(filterVoucherUnits(voucherUnits, "tai-po", "home").some((item) => item.id === "tai-po-51")).toBe(true)
    expect(filterVoucherUnits(voucherUnits, "sham-shui-po", "home").some((item) => item.id === "sham-shui-po-40")).toBe(true)
    expect(filterVoucherUnits(voucherUnits, "sham-shui-po", "centre").some((item) => item.id === "sham-shui-po-40")).toBe(false)
  })
})

describe("buildWhatsApp", () => {
  it("opens with the fixed sentence, then only the unit name, address, and phone", () => {
    const chosen = voucherUnits.find((item) => item.id === "sham-shui-po-40")
    const second = voucherUnits.find((item) => item.id === "yuen-long-109")
    expect(chosen).toBeTruthy()
    expect(second).toBeTruthy()
    const text = buildWhatsApp({ units: [chosen!, second!] })
    const opening = "根據我們了解，以下單位可提供服務而有較多服務名額，可查詢進一步了解／申請："
    expect(opening).toContain("\uFF0F")
    expect(text).toBe([
      opening,
      [chosen!.name, chosen!.address, chosen!.phones.join("、")].join("\n"),
      [second!.name, second!.address, second!.phones.join("、")].join("\n"),
    ].join("\n\n"))
    expect(text).not.toContain("了解/申請")
    expect(text).not.toContain(chosen!.pdfUrl)
    expect(text).not.toContain(voucherMeta.sourcePage)
    expect(text).not.toContain("elderlyinfo")
    expect(text).not.toContain("中心為本名額")
    expect(text).not.toContain("家居為本名額")
    expect(text).not.toContain("你好")
    expect(text).not.toMatch(/[搜掃推揀撿搐擠搕]/)
    expect(text).not.toContain("語言")
  })
})
