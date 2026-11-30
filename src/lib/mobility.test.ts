import { describe, expect, it } from "vitest"
import {
  buildWhatsApp,
  feeLine,
  filterOptions,
  mobilityOptions,
  toggleSelection,
  visibleSelection,
} from "./mobility"
import type { MobilityOption, Needs } from "./mobility"

const open: Needs = {
  equipment: "unsure",
  cost: "any",
  district: "any",
  period: "open",
  gate: "accept",
  delivery: "either",
}

function ids(needs: Needs): string[] {
  return filterOptions(needs).map((option) => option.id)
}

function option(id: string): MobilityOption {
  const found = mobilityOptions.find((item) => item.id === id)
  if (!found) throw new Error(`missing ${id}`)
  return found
}

describe("mobility catalogue", () => {
  it("keeps unique ids, official links, phones, and verification dates", () => {
    const ids = mobilityOptions.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(mobilityOptions.map((item) => item.orgId)).size).toBeGreaterThanOrEqual(9)
    const added = new Set([
      "rc-highback", "rc-walker", "rc-bath",
      "ahome-highback", "ahome-walker", "ahome-bath", "ahome-hoist", "ahome-bed",
      "sahk-highback", "sahk-bath", "sahk-hoist", "sahk-bed",
      "rehabright-highback", "rehabright-walker", "rehabright-bath", "rehabright-hoist", "rehabright-bed",
      "limb-bath", "limb-hoist",
      "hkwas-walker",
    ])
    expect(added.size).toBe(20)
    for (const item of mobilityOptions) {
      expect(item.verifiedOn).toBe(added.has(item.id) ? "2026-12-01" : "2026-11-30")
      expect(item.url).toMatch(/^https:\/\//)
      expect(item.phone.trim().length).toBeGreaterThan(0)
      expect(item.fee.trim().length).toBeGreaterThan(0)
      expect(item.kinds.length).toBeGreaterThan(0)
      expect(item.fee + item.deposit + item.conditions).not.toContain("一定借到")
    }
  })

  it("follows the wheelchair team's current deposit and omits Kwun Tong from Red Cross pickups", () => {
    expect(option("hkwas").deposit).toContain("500")
    expect(option("hkwas").deposit).not.toContain("400")
    expect(option("rc").place).not.toContain("觀塘")
    expect(option("rc").kinds).toEqual(["manual"])
    expect(option("emv").kinds).toEqual(["electric"])
    expect(option("phab-hki").equipment).toContain("手動")
  })

  it("keeps a家 model names, Caritas dates, and Rehab Right payment terms traceable", () => {
    const ahome = option("ahome")
    expect(ahome.fee).toContain("後控控制 LW")
    expect(ahome.fee).toContain("$940")
    expect(ahome.fee).toContain("後方控制 JR")
    expect(ahome.fee).toContain("$1822")
    expect(ahome.fee).not.toContain("後方控制 LW")

    const caritas = option("caritas")
    expect(feeLine(caritas)).toContain("核對 2026-11-30")
    expect(feeLine(caritas)).not.toContain("2024-01-25")
    expect(caritas.conditions).toContain("2024-01-25")

    const rehab = option("rehabright")
    expect(`${rehab.fee}${rehab.deposit}${rehab.conditions}${rehab.loan}`).not.toContain("現金")
  })
})

describe("filterOptions", () => {
  it("shows territory-wide rows only until a Hong Kong Island East or Wan Chai district is chosen", () => {
    expect(ids(open)).toHaveLength(32)
    expect(ids(open).some((id) => id.startsWith("kit-"))).toBe(false)
    expect(ids({ ...open, district: "hke" })).toHaveLength(47)
    expect(ids({ ...open, district: "wc" })).toHaveLength(36)
    expect(ids({ ...open, district: "kln" }).some((id) => id.startsWith("kit-"))).toBe(false)
    expect(ids({ ...open, district: "hke" })).toContain("kit-fuxin")
    expect(ids({ ...open, district: "hke" })).not.toContain("kit-cheung")
    expect(ids({ ...open, district: "wc" })).toContain("kit-cheung")
    expect(ids({ ...open, district: "wc" })).not.toContain("kit-fuxin")
    expect(ids({ ...open, district: "wc" })).toContain("kit-crn")
    expect(ids({ ...open, district: "kln" })).toEqual(expect.arrayContaining(["phab-ke", "phab-kw"]))
    expect(ids({ ...open, district: "kln" })).not.toContain("phab-hki")

    const otherIsland = ids({ ...open, district: "hko" })
    expect(otherIsland).toContain("kit-methodist-wc")
    expect(otherIsland.filter((id) => id.startsWith("kit-"))).toEqual(["kit-methodist-wc"])
    expect(otherIsland).not.toContain("kit-fuxin")
    expect(otherIsland).not.toContain("kit-cheung")
    expect(otherIsland).not.toContain("kit-crn")
    expect(ids({ ...open, district: "kln" })).not.toContain("kit-methodist-wc")
  })

  it("keeps electric wheelchairs separate from manual-only loans", () => {
    const electric = ids({ ...open, equipment: "electric" })
    expect(electric).toEqual(expect.arrayContaining(["ahome", "sahk", "emv", "rehabright", "limb", "caritas"]))
    expect(electric).not.toContain("rc")
    expect(electric).not.toContain("hkwas")
    expect(electric).not.toContain("phab-hki")
    expect(electric.some((id) => id.startsWith("kit-"))).toBe(false)
  })

  it("matches a short, free, Island East loan that should avoid membership", () => {
    const matched = ids({
      equipment: "manual",
      cost: "free",
      district: "hke",
      period: "short",
      gate: "avoid",
      delivery: "either",
    })
    expect(matched).toEqual(expect.arrayContaining([
      "kit-fuxin",
      "kit-kwun",
      "kit-mingyu",
      "kit-crn",
      "hkwas",
      "rehabright",
      "phab-hki",
    ]))
    expect(matched).not.toContain("rc")
    expect(matched).not.toContain("kit-sk-cw")
    expect(matched).not.toContain("kit-ymca")
    expect(matched).not.toContain("limb")
    expect(matched).not.toContain("sahk")
    expect(matched).not.toContain("kit-cheung")
  })

  it("keeps door-to-door requests to services that deliver", () => {
    const matched = ids({ ...open, delivery: "need" })
    expect(matched).toEqual(expect.arrayContaining(["rc", "ahome", "hkwas", "sahk", "emv", "limb"]))
    expect(matched).not.toContain("phab-hki")
    expect(matched).not.toContain("rehabright")
    expect(matched).not.toContain("caritas")
  })

  it("drops a monthly minimum when the loan is only one or two weeks", () => {
    const matched = ids({ ...open, equipment: "manual", period: "short" })
    expect(matched).not.toContain("rc")
    expect(matched).not.toContain("ahome")
    expect(matched).toContain("hkwas")
    expect(matched).toContain("phab-hki")
  })

  it("hides an electric loan that needs a referral when the reader wants to avoid one", () => {
    const matched = ids({ ...open, equipment: "electric", district: "tko", gate: "avoid" })
    expect(matched).not.toContain("limb")
    expect(matched).not.toContain("rehabright")
    expect(matched).toContain("ahome")
  })
})

describe("more equipment types", () => {
  it("keeps each new type on its own rows and away from an ordinary manual wheelchair", () => {
    expect(ids({ ...open, equipment: "highback" })).toEqual(expect.arrayContaining([
      "rc-highback", "ahome-highback", "sahk-highback", "rehabright-highback",
    ]))
    expect(ids({ ...open, equipment: "walker" })).toEqual(expect.arrayContaining([
      "rc-walker", "ahome-walker", "rehabright-walker", "hkwas-walker",
    ]))
    expect(ids({ ...open, equipment: "bath" })).toEqual(expect.arrayContaining([
      "rc-bath", "ahome-bath", "sahk-bath", "rehabright-bath", "limb-bath",
    ]))
    expect(ids({ ...open, equipment: "hoist" })).toEqual(expect.arrayContaining([
      "ahome-hoist", "sahk-hoist", "rehabright-hoist", "limb-hoist",
    ]))
    expect(ids({ ...open, equipment: "bed" })).toEqual(expect.arrayContaining([
      "ahome-bed", "sahk-bed", "rehabright-bed",
    ]))
    for (const equipment of ["highback", "walker", "bath", "hoist", "bed"] as const) {
      const matched = ids({ ...open, equipment })
      expect(matched).not.toContain("rc")
      expect(matched.every((id) => option(id).kinds.includes(equipment))).toBe(true)
      expect(matched.some((id) => id.startsWith("kit-"))).toBe(false)
    }
  })

  it("uses the official a家 model prices and does not invent a plain walking frame", () => {
    const highback = option("ahome-highback")
    expect(highback.fee).toContain("高背傾斜）KM")
    expect(highback.fee).toContain("$1128")
    expect(highback.fee).toContain("高背傾斜及後躺）MG")
    expect(highback.fee).toContain("$1100")
    expect(highback.fee).not.toContain("後控控制")
    const walker = option("ahome-walker")
    expect(walker.fee).toContain("電動輔助助行器 RW")
    expect(walker.fee).toContain("$1203")
    expect(walker.fee).toContain("沒有普通鋁質助行架")

    const bath = option("ahome-bath")
    expect(bath.equipment).toBe("淋浴椅、沐浴椅")
    expect(bath.fee).toContain("有轆淋浴 KSC 全額 $650、甲 $175、乙 $225")
    expect(bath.fee).toContain("有輪淋浴椅 EC(可調高度) 全額 $1036、甲 $194、乙 $283")
    expect(bath.fee).toContain("有轆淋浴椅 RB 全額 $944、甲 $190、乙 $269")
    expect(bath.fee).not.toContain("價目表例子")
    expect(bath.fee).not.toContain("免沖洗")
    expect(bath.fee).not.toContain("洗澡板")
  })

  it("keeps a short walker loan that should avoid a therapist assessment", () => {
    const matched = ids({ ...open, equipment: "walker", period: "short", gate: "avoid" })
    expect(matched).toEqual(expect.arrayContaining(["rehabright-walker", "hkwas-walker"]))
    expect(matched).not.toContain("rc-walker")
    expect(matched).not.toContain("ahome-walker")
  })

  it("hides hoists that need a referral, including the Tseung Kwan O public loan", () => {
    const matched = ids({ ...open, equipment: "hoist", district: "tko", gate: "avoid" })
    expect(matched).toEqual(["sahk-hoist"])
    expect(matched).not.toContain("limb-hoist")
    expect(matched).not.toContain("ahome-hoist")
    expect(matched).not.toContain("rehabright-hoist")
  })

  it("does not promise cash payment or a published monthly fee the current price list omits", () => {
    for (const id of ["rehabright-highback", "rehabright-walker", "rehabright-bath", "rehabright-hoist", "rehabright-bed"]) {
      const item = option(id)
      const text = `${item.fee}${item.deposit}${item.conditions}${item.loan}`
      expect(text).not.toContain("現金")
      expect(text).not.toContain("一定借到")
    }
    expect(option("rehabright-bed").fee).toContain("未列月租")
    expect(option("rehabright-hoist").fee).toContain("未列月租")
    expect(option("hkwas-walker").deposit).toContain("100")
    expect(option("hkwas-walker").fee).toContain("$20")
    expect(option("rc-bath").place).not.toContain("觀塘")
  })
})

describe("table selection", () => {
  it("ticks up to three rows and unticks without reordering the rest", () => {
    const first = toggleSelection([], "rc")
    const second = toggleSelection(first.selected, "ahome")
    const third = toggleSelection(second.selected, "sahk")
    const blocked = toggleSelection(third.selected, "emv")
    expect(third.selected).toEqual(["rc", "ahome", "sahk"])
    expect(blocked.limited).toBe(true)
    expect(blocked.selected).toEqual(["rc", "ahome", "sahk"])
    expect(toggleSelection(third.selected, "ahome").selected).toEqual(["rc", "sahk"])
    expect(first.selected).toEqual(["rc"])
  })

  it("drops rows that the current filters no longer show", () => {
    expect(visibleSelection(["rc", "kit-fuxin", "ahome"], ["ahome", "kit-fuxin"])).toEqual(["kit-fuxin", "ahome"])
    expect(visibleSelection(["rc", "ahome", "sahk", "emv"], ["rc", "ahome", "sahk", "emv"])).toEqual(["rc", "ahome", "sahk"])
  })
})

describe("buildWhatsApp", () => {
  const needs: Needs = {
    equipment: "manual",
    cost: "free",
    district: "hke",
    period: "short",
    gate: "avoid",
    delivery: "either",
  }
  const chosen = [option("phab-hki"), option("kit-fuxin")]

  it("writes the message in written Chinese with needs, fees, and contacts", () => {
    const text = buildWhatsApp({ needs, options: chosen })
    expect(text).toContain("資料只供參考")
    expect(text).toContain("所述需要")
    expect(text).toContain("手推輪椅（由照顧者推動）")
    expect(text).toContain("地區是港島東")
    expect(text).toContain("香港傷健協會（港島傷健中心）")
    expect(text).toContain("路德會富欣花園長者中心")
    expect(text).toContain(feeLine(chosen[0]))
    expect(text).toContain("2557 1631")
    expect(text).toContain("2904 5647")
    expect(text).toContain(chosen[0].address)
    expect(text).toContain(chosen[0].loan)
    expect(text).toContain(chosen[1].conditions)
    expect(text).toContain("文件")
    expect(text).toContain("由機構決定")
    expect(text).toContain("請先致電確認存貨")
    expect(text).not.toContain("一定借到")
    expect(text).toContain(`官方資料：${chosen[0].url}`)
    expect(text).toContain(`官方資料：${chosen[1].url}`)
    expect(text).not.toContain("ulifestyle")
    expect(text).not.toContain("參考攻略")
    expect(text).not.toContain("廣東話")
    expect(text).not.toContain("為何適合")
    expect(text).not.toContain("點解適合")
    expect(text).not.toContain("配對原因")
    expect(text).not.toContain("借用期與預計時間相符")
    expect(text).not.toContain("嘅")
    expect(text).not.toContain("咗")
    expect(text).not.toContain("冇")
    expect(text).not.toContain("唔")
    expect(text.indexOf("香港傷健協會")).toBeLessThan(text.indexOf("路德會富欣花園長者中心"))
  })

  it("names the selected equipment in written Chinese and includes each official page", () => {
    const needs: Needs = { ...open, equipment: "bath", district: "kln", period: "month" }
    const chosen = [option("sahk-bath"), option("rc-bath")]
    const text = buildWhatsApp({ needs, options: chosen })
    expect(text).toContain("沐浴椅借用選擇")
    expect(text).toContain("所述需要")
    expect(text).toContain("地區是九龍")
    expect(text).not.toContain("為何適合")
    expect(text).not.toContain("點解適合")
    expect(text).not.toContain("配對原因")
    expect(text).toContain(`官方資料：${chosen[0].url}`)
    expect(text).toContain(`官方資料：${chosen[1].url}`)
    expect(text).not.toContain("ulifestyle")
    expect(text).not.toContain("參考攻略")
    expect(text).not.toContain("嘅")
    expect(text).not.toContain("咗")
    expect(text).not.toContain("冇")
    expect(text).not.toContain("唔")
  })

  it("skips the official line when a selected option has no url", () => {
    const blank = { ...option("phab-hki"), url: "   " }
    const kept = option("kit-fuxin")
    const text = buildWhatsApp({ needs, options: [blank, kept] })
    const first = text.split("\n\n").find((block) => block.startsWith("1. "))
    expect(first).toBeDefined()
    expect(first).not.toContain("官方資料")
    expect(first).not.toContain("http")
    expect(text).toContain(`官方資料：${kept.url}`)
  })
})
