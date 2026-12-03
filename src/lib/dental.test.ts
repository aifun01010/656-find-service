import { describe, expect, it } from "vitest"
import dentalSource from "./dental.ts?raw"
import pageSource from "../components/DentalPage.tsx?raw"
import {
  buildWhatsApp,
  cdspFeeCategory,
  clinicsForCopy,
  dentalClinics,
  dentalMeta,
  distanceKm,
  districtLabel,
  filterProgrammes,
  formatKm,
  nearestClinics,
  resolveDistrict,
  toggleSelection,
  visibleSelection,
} from "./dental"
import type { DentalClinic, Needs } from "./dental"

const FORBIDDEN = ["搜", "掃", "推", "揀", "撿", "搐", "擠"]

const base: Needs = { age: "a65", subsidy: "oala", treatment: "exam" }

function ids(needs: Needs): string[] {
  return filterProgrammes(needs).map((item) => item.id)
}

function programme(needs: Needs, id: string) {
  const found = filterProgrammes(needs).find((item) => item.id === id)
  if (!found) throw new Error(`missing ${id}`)
  return found
}

function clinic(partial: Partial<DentalClinic> & Pick<DentalClinic, "id" | "type">): DentalClinic {
  return {
    name: partial.id,
    org: "機構",
    district: "ytm",
    address: `${partial.id}地址`,
    phone: "2111 3400",
    hours: "",
    sourceUrl: "https://example.test/clinic",
    lat: 22.32,
    lng: 114.16,
    geoSource: "nominatim",
    ...partial,
  }
}

describe("dental catalogue", () => {
  it("keeps plans, clinics, and sources on official links with a verification date", () => {
    expect(dentalMeta.verifiedOn).toBe("2026-12-03")
    expect(dentalMeta.links.jockeyNotes).toMatch(/^https:\/\/www\.loksintong\.org\//)
    expect(dentalMeta.links.jockeyNotes).not.toContain("__JCDCP")
    for (const source of dentalMeta.sources) {
      expect(source.href).toMatch(/^https:\/\//)
      expect(source.title + source.href).not.toContain("656carer")
    }
    expect(JSON.stringify(dentalMeta)).not.toContain("guideUrl")
    const types = dentalClinics.map((item) => item.type)
    expect(types.filter((type) => type === "street")).toHaveLength(11)
    expect(types.filter((type) => type === "jockey")).toHaveLength(1)
    expect(types.filter((type) => type === "cdsp").length).toBeGreaterThan(70)
    const ids = dentalClinics.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    const jockey = dentalClinics.find((item) => item.type === "jockey")
    expect(jockey?.phone).toBe("2323 5222")
    expect(jockey?.address).toContain("深旺道5號")
    expect(jockey?.district).toBe("ytm")
    for (const item of dentalClinics) {
      expect(item.sourceUrl).toMatch(/^https:\/\//)
      if (item.lat == null || item.lng == null) {
        expect(item.lat).toBeNull()
        expect(item.lng).toBeNull()
      } else {
        expect(item.lat).toBeGreaterThan(22)
        expect(item.lat).toBeLessThan(22.7)
        expect(item.lng).toBeGreaterThan(113.7)
        expect(item.lng).toBeLessThan(114.6)
      }
    }
    expect(dentalClinics.filter((item) => item.type === "street" && item.lat != null)).toHaveLength(11)
    expect(jockey?.lat).not.toBeNull()
  })

  it("pins the Shek Lei clinic in Kwai Tsing, not the Tsuen Wan road point", () => {
    const clinic = dentalClinics.find((item) => item.id === "cdsp-3-1")
    expect(clinic?.district).toBe("kwt")
    expect(clinic?.lat).toBe(22.3653312)
    expect(clinic?.lng).toBe(114.136476)
    expect(clinic?.lat).not.toBe(22.376598)
    expect(clinic?.lng).not.toBe(114.136548)
    expect(districtLabel("kwt")).toBe("葵青")
  })

  it("does not read the elderly-service or mobility catalogues", () => {
    const source = dentalSource + pageSource
    expect(source).not.toContain("directory.json")
    expect(source).not.toContain("mobility.json")
    expect(source).not.toContain("guideUrl")
    expect(source).not.toContain("656carer")
  })

  it("avoids lookalike verbs in authored copy", () => {
    const authored = [
      dentalMeta.disclaimer,
      dentalMeta.about,
      dentalMeta.coverageNote,
      ...dentalMeta.sources.map((source) => source.title),
    ].join("\n")
    for (const character of FORBIDDEN) expect(authored).not.toContain(character)
    const sample = buildWhatsApp({
      needs: { age: "a75", subsidy: "home-1", treatment: "denture" },
      programmes: filterProgrammes({ age: "a75", subsidy: "home-1", treatment: "denture" }),
      includeAddresses: false,
      origin: null,
      clinics: [],
    })
    for (const character of FORBIDDEN) expect(sample).not.toContain(character)
    expect(sample).not.toContain("點解適合")
    expect(sample).not.toContain("智齒")
  })
})

describe("filterProgrammes", () => {
  it("keeps category 甲 and category 乙 fees separate", () => {
    expect(cdspFeeCategory({ age: "a75", subsidy: "oala", treatment: "filling" })).toBe("A")
    expect(cdspFeeCategory({ age: "a65", subsidy: "oala", treatment: "filling" })).toBe("B")
    expect(cdspFeeCategory({ age: "u60", subsidy: "home-1", treatment: "exam" })).toBe("A")
    expect(cdspFeeCategory({ age: "a75", subsidy: "ha-partial", treatment: "exam" })).toBe("B")
    expect(cdspFeeCategory({ age: "a75", subsidy: "cssa", treatment: "exam" })).toBe("unset")

    const older = programme({ age: "a75", subsidy: "oala", treatment: "denture" }, "cdsp")
    const younger = programme({ age: "a65", subsidy: "oala", treatment: "denture" }, "cdsp")
    expect(older.fees).toContain("類別甲")
    expect(older.fees).toContain("類別乙")
    expect(older.fees).toContain("$500")
    expect(older.fees).toContain("$1,000")
    expect(older.fees).toContain("按所選身分，簡介對應類別甲")
    expect(younger.fees).toContain("按所選身分，簡介對應類別乙")
    expect(older.fees).not.toContain("$500-$1,000")
    expect(older.fees).not.toContain("$500至$1,000")
    expect(older.verifiedOn).toBe("2026-12-03")
    expect(older.urls[0]).toBe(dentalMeta.links.cdspIntro)
  })

  it("shows the health-care voucher without treating the reward as dental-only", () => {
    expect(ids({ ...base, age: "a60" })).not.toContain("hcv")
    expect(ids({ ...base, age: "u60" })).not.toContain("hcv")
    const voucher = programme({ age: "a65", subsidy: "none", treatment: "exam" }, "hcv")
    expect(voucher.fees).toContain("$2,000")
    expect(voucher.fees).toContain("$8,000")
    expect(voucher.fees).toContain("2026年1月1日至2026年12月31日")
    expect(voucher.fees).toContain("2027年12月31日")
    expect(voucher.fees).toContain("2028年12月31日")
    expect(voucher.fees).toContain("不是牙科專用")
    expect(voucher.scope).not.toContain("大灣區")
  })

  it("uses the CSSA valuation rule", () => {
    const matched = ids({ age: "a60", subsidy: "cssa", treatment: "denture" })
    expect(matched).toContain("cssa-dental")
    expect(matched).not.toContain("jockey")
    expect(matched).not.toContain("hcv")
    expect(matched).not.toContain("ccf")
    const grant = programme({ age: "u60", subsidy: "cssa", treatment: "filling" }, "cssa-dental")
    expect(grant.eligibility).not.toContain("60歲或以上")
    expect(grant.fees).toContain("以較低者為準")
    expect(grant.fees).toContain("估價")
    expect(grant.fees).not.toMatch(/最高金額\d/)
    const pageAndData = dentalSource + pageSource + JSON.stringify(dentalMeta)
    expect(pageAndData).not.toContain("已停止接受新申請")
    expect(pageAndData).not.toContain("P2025081500247")
    expect(pageAndData).not.toContain("P2025121700307")
  })

  it("limits street clinics to emergency pain relief or extraction", () => {
    expect(ids({ ...base, treatment: "filling" })).not.toContain("street")
    expect(ids({ ...base, treatment: "denture" })).not.toContain("street")
    const street = programme({ age: "a75", subsidy: "none", treatment: "emergency" }, "street")
    expect(street.scope).toContain("止痛或脫牙")
    expect(street.scope).toContain("不包括補牙")
    expect(street.fees).toContain("免費")
    expect(street.fees).toContain("$850")
    expect(street.scope).toContain("社區牙科支援計劃")
  })

  it("keeps the Jockey Club plan to one organiser and verified visit fee", () => {
    expect(ids({ age: "a65", subsidy: "cssa", treatment: "exam" })).not.toContain("jockey")
    expect(ids({ age: "u60", subsidy: "other", treatment: "denture" })).not.toContain("jockey")
    const row = programme({ age: "u60", subsidy: "other", treatment: "filling" }, "jockey")
    expect(row.fees).toContain("$50")
    expect(row.org).toBe("九龍樂善堂")
    expect(row.scope).toContain("只有大角咀")
    expect(row.eligibility).toContain("並非正領取綜援")
    expect(row.howTo).not.toContain("深旺道5號")
  })
})

describe("dental map and WhatsApp", () => {
  const origin = { lat: 22.32, lng: 114.16 }
  const clinics = [
    clinic({ id: "near-cdsp", type: "cdsp", lat: 22.321, lng: 114.161, address: "近社區牙科地址" }),
    clinic({ id: "far-cdsp", type: "cdsp", lat: 22.48, lng: 114.16, address: "遠社區牙科地址" }),
    clinic({ id: "street", type: "street", lat: 22.33, lng: 114.17, address: "街症地址" }),
    clinic({ id: "jockey", type: "jockey", lat: 22.322, lng: 114.159, address: "大角咀深旺道5號" }),
    clinic({ id: "no-pin", type: "cdsp", lat: null, lng: null, address: "只有地址" }),
  ]

  it("orders clinics by distance and skips rows without coordinates", () => {
    const nearest = nearestClinics(origin, clinics, { limit: 8 })
    expect(nearest.map((row) => row.clinic.id)).toEqual(["near-cdsp", "jockey", "street", "far-cdsp"])
    expect(nearest[0]?.km).toBeLessThan(nearest[1]?.km ?? 0)
    expect(formatKm(0.4)).toContain("米")
    expect(formatKm(distanceKm(origin, { lat: 22.48, lng: 114.16 }))).toContain("公里")
  })

  it("resolves a district name without calling the public geocoder", () => {
    expect(resolveDistrict("沙田")?.id).toBe("st")
    expect(resolveDistrict("沙田區")?.id).toBe("st")
    expect(resolveDistrict("東區")?.id).toBe("e")
    expect(resolveDistrict("瀝源邨")).toBeNull()
  })

  it("copies official links and leaves addresses out until asked", () => {
    const needs: Needs = { age: "a75", subsidy: "oala", treatment: "emergency" }
    const programmes = filterProgrammes(needs).filter((item) => item.id === "cdsp" || item.id === "street" || item.id === "jockey")
    const hidden = buildWhatsApp({ needs, programmes, includeAddresses: false, origin, clinics })
    const shown = buildWhatsApp({ needs, programmes, includeAddresses: true, origin, clinics })
    expect(hidden).toContain("官方資料：")
    expect(hidden).toContain(dentalMeta.links.cdspIntro)
    expect(hidden).not.toContain("近社區牙科地址")
    expect(hidden).not.toContain("街症地址")
    expect(hidden).not.toContain("深旺道5號")
    expect(shown).toContain("近社區牙科地址")
    expect(shown).toContain("街症地址")
    expect(shown).toContain("大角咀深旺道5號")
    const noOrigin = buildWhatsApp({ needs, programmes, includeAddresses: true, origin: null, clinics })
    expect(noOrigin).not.toContain("街症地址")
    expect(noOrigin).toContain("大角咀深旺道5號")
    expect(shown).not.toContain("只有地址")
    expect(clinicsForCopy(programmes, origin, clinics).map((row) => row.clinic.id)).toEqual(["near-cdsp", "far-cdsp", "street", "jockey"])
    expect(toggleSelection(["a", "b", "c"], "d").limited).toBe(true)
    expect(visibleSelection(["a", "gone", "b"], ["b", "a"])).toEqual(["a", "b"])
  })
})
