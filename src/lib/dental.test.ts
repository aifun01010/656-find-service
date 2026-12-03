import { describe, expect, it } from "vitest"
import dentalSource from "./dental.ts?raw"
import pageSource from "../components/DentalPage.tsx?raw"
import mapSource from "../components/DentalMap.tsx?raw"
import {
  buildWhatsApp,
  cdspFeeCategory,
  clinicPinLabel,
  clinicTypesFromSelection,
  clinicsForCopy,
  dentalClinics,
  dentalMeta,
  dentalPlaceMapNote,
  distanceKm,
  districtLabel,
  filterProgrammes,
  formatKm,
  mapClinicTypeLine,
  nearbyClinicIntro,
  nearestClinics,
  numberClinics,
  resolveDistrict,
  spreadCloseCoordinates,
  syncCheckedClinicIds,
  toggleSelection,
  visibleSelection,
  whatsAppClinicOptions,
} from "./dental"
import type { DentalClinic, Needs } from "./dental"

const FORBIDDEN = ["搜", "掃", "推", "揀", "撿", "搐", "擠", "搕"]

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
    const copy = [
      sample,
      mapClinicTypeLine([]),
      mapClinicTypeLine(["cdsp", "hcv"], ["社區牙科支援計劃", "長者醫療券"]),
      mapClinicTypeLine(["hcv", "cssa-dental"], ["長者醫療券", "綜援牙科治療費用津貼"]),
      nearbyClinicIntro([]),
      nearbyClinicIntro(["street"]),
      nearbyClinicIntro(["hcv"], ["長者醫療券"]),
      dentalPlaceMapNote({
        hasOrigin: true,
        listedCount: 8,
        unpinnedCount: 1,
        status: "",
        selectedIds: ["cdsp"],
        programmeNames: ["社區牙科支援計劃"],
      }),
      dentalPlaceMapNote({
        hasOrigin: true,
        listedCount: 0,
        unpinnedCount: 0,
        status: "",
        selectedIds: ["hcv"],
        programmeNames: ["長者醫療券"],
      }),
    ].join("\n")
    for (const character of FORBIDDEN) expect(copy).not.toContain(character)
    expect(copy).not.toContain("點解適合")
    expect(copy).not.toContain("智齒")
    expect(copy).not.toContain("浴浴椅")
    const surface = dentalSource + pageSource + mapSource
    for (const character of FORBIDDEN) expect(surface).not.toContain(character)
    const wan = [...surface].filter((char) => char === "搵" || char === "搕")
    expect(wan.length).toBeGreaterThan(0)
    expect(wan.every((char) => char.codePointAt(0) === 0x6435)).toBe(true)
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

  it("keeps WhatsApp addresses on programmes that have a clinic list", () => {
    const needs: Needs = { age: "a65", subsidy: "oala", treatment: "exam" }
    const rows = filterProgrammes(needs)
    const voucher = rows.find((item) => item.id === "hcv")
    const cdsp = rows.find((item) => item.id === "cdsp")
    const jockey = rows.find((item) => item.id === "jockey")
    expect(voucher?.name).toBe("長者醫療券")
    expect(cdsp?.name).toBe("社區牙科支援計劃")
    expect(jockey?.name).toBe("賽馬會健腔護齒計劃")
    if (!voucher || !cdsp || !jockey) throw new Error("missing programme")
    const onlyVoucher = buildWhatsApp({ needs, programmes: [voucher], includeAddresses: true, origin, clinics })
    expect(onlyVoucher).toContain("沒有可附的診所")
    expect(onlyVoucher).not.toContain("近社區牙科地址")
    expect(onlyVoucher).not.toContain("大角咀深旺道5號")
    expect(clinicsForCopy([voucher, cdsp], origin, clinics).every((row) => row.clinic.type === "cdsp")).toBe(true)
    expect(clinicsForCopy([jockey], null, clinics).map((row) => row.clinic.id)).toEqual(["jockey"])
  })
})

describe("clinic types follow comparison ticks", () => {
  const origin = { lat: 22.32, lng: 114.16 }
  const clinics = [
    clinic({ id: "near-cdsp", type: "cdsp", lat: 22.321, lng: 114.161 }),
    clinic({ id: "street", type: "street", lat: 22.33, lng: 114.17 }),
    clinic({ id: "jockey", type: "jockey", lat: 22.322, lng: 114.159 }),
  ]

  it("shows all three clinic types until a comparison item is ticked", () => {
    expect(clinicTypesFromSelection([])).toEqual({
      source: "all",
      types: ["cdsp", "street", "jockey"],
    })
    const line = mapClinicTypeLine([])
    expect(line).toContain("未剔選")
    expect(line).toContain("社區牙科支援計劃")
    expect(line).toContain("牙科街症")
    expect(line).toContain("賽馬會健腔護齒計劃")
  })

  it("derives mappable types and ignores programmes with no clinic list", () => {
    expect(clinicTypesFromSelection(["cdsp"])).toEqual({ source: "derived", types: ["cdsp"] })
    expect(clinicTypesFromSelection(["jockey", "street"]).types).toEqual(["street", "jockey"])
    expect(clinicTypesFromSelection(["hcv", "cdsp", "cssa-dental"])).toEqual({
      source: "derived",
      types: ["cdsp"],
    })
    const mixed = mapClinicTypeLine(["hcv", "cdsp"], ["長者醫療券", "社區牙科支援計劃"])
    expect(mixed).toContain("社區牙科支援計劃")
    expect(mixed).not.toContain("長者醫療券")
    const rows = nearestClinics(origin, clinics, { types: clinicTypesFromSelection(["hcv", "cdsp"]).types })
    expect(rows.map((row) => row.clinic.type)).toEqual(["cdsp"])
  })

  it("does not invent clinic pins when every ticked programme has no list", () => {
    expect(clinicTypesFromSelection(["hcv"])).toEqual({ source: "none", types: [] })
    expect(clinicTypesFromSelection(["cssa-dental", "hcv"])).toEqual({ source: "none", types: [] })
    const line = mapClinicTypeLine(["hcv", "cssa-dental"], ["長者醫療券", "綜援牙科治療費用津貼"])
    expect(line).toContain("「長者醫療券」")
    expect(line).toContain("「綜援牙科治療費用津貼」")
    expect(line).toContain("官方診所名單")
    expect(line).not.toContain("社區牙科支援計劃")
    expect(nearestClinics(origin, clinics, { types: clinicTypesFromSelection(["hcv"]).types })).toEqual([])
    const note = dentalPlaceMapNote({
      hasOrigin: true,
      listedCount: 0,
      unpinnedCount: 0,
      status: "",
      selectedIds: ["hcv"],
      programmeNames: ["長者醫療券"],
    })
    expect(note).toContain("橙色「你」")
    expect(note).toContain("長者醫療券")
    expect(note).not.toContain("社區牙科支援計劃")
    expect(note).not.toContain("牙科街症")
    expect(nearbyClinicIntro(["cssa-dental"], ["綜援牙科治療費用津貼"])).toContain("沒有「綜援牙科治療費用津貼」的官方診所名單")
    const missed = dentalPlaceMapNote({
      hasOrigin: false,
      listedCount: 0,
      unpinnedCount: 0,
      status: "公開地圖未定位到這個地名。下面列出名稱或地址對上的診所，請以地址為準。",
      selectedIds: ["hcv"],
      programmeNames: ["長者醫療券"],
    })
    expect(missed).toContain("公開地圖未定位到這個地名。")
    expect(missed).toContain("沒有「長者醫療券」的官方診所名單")
    expect(missed).not.toContain("下面列出")
  })

  it("does not keep a second clinic-type chooser on the page", () => {
    expect(pageSource).not.toContain("地圖上顯示哪些診所")
    expect(pageSource).not.toContain("setVisibleTypes")
    expect(pageSource).toContain("mapClinicTypeLine")
    expect(pageSource).toContain("numberClinics")
    expect(pageSource).toContain("syncCheckedClinicIds")
    expect(pageSource).toContain("WhatsApp 文字包含哪些診所")
    expect(mapSource).toContain("clinicPinLabel")
    expect(mapSource).toContain("point.number")
    expect(mapSource).not.toContain('cdsp: "社"')
    expect(mapSource).not.toContain('street: "街"')
    expect(mapSource).not.toContain('jockey: "樂"')
  })
})

describe("numbered clinic markers", () => {
  const origin = { lat: 22.32, lng: 114.16 }
  const clinics = [
    clinic({ id: "near-cdsp", type: "cdsp", lat: 22.321, lng: 114.161, name: "近診所" }),
    clinic({ id: "jockey", type: "jockey", lat: 22.322, lng: 114.159, name: "樂善堂" }),
    clinic({ id: "street", type: "street", lat: 22.33, lng: 114.17, name: "街症" }),
    clinic({ id: "far-cdsp", type: "cdsp", lat: 22.48, lng: 114.16, name: "遠診所" }),
  ]

  it("uses the same nearest-to-farthest numbers on the list and the map pins", () => {
    const rows = numberClinics(nearestClinics(origin, clinics, { limit: 8, types: ["cdsp", "street", "jockey"] }))
    expect(rows.map((row) => [row.number, row.clinic.id])).toEqual([
      [1, "near-cdsp"],
      [2, "jockey"],
      [3, "street"],
      [4, "far-cdsp"],
    ])
    const markers = rows.map((row) => ({
      id: row.clinic.id,
      number: row.number,
      label: clinicPinLabel({ kind: row.clinic.type, number: row.number }),
    }))
    expect(markers.map((marker) => marker.label)).toEqual(["1", "2", "3", "4"])
    expect(markers.map((marker) => marker.id)).toEqual(rows.map((row) => row.clinic.id))
    expect(new Set(markers.map((marker) => marker.number)).size).toBe(markers.length)
    expect(clinicPinLabel({ kind: "user" })).toBe("你")
    expect(clinicPinLabel({ kind: "user", number: 1 })).toBe("你")

    const placed = spreadCloseCoordinates([
      { id: "user", kind: "user" as const, lat: 22.321, lng: 114.161 },
      { id: "near-cdsp", kind: "cdsp" as const, number: 1, lat: 22.321, lng: 114.161 },
      { id: "jockey", kind: "jockey" as const, number: 2, lat: 22.321, lng: 114.161 },
    ])
    const clinicLabels = placed
      .filter((point) => point.kind !== "user")
      .map((point) => clinicPinLabel(point))
    expect(clinicLabels).toEqual(["1", "2"])
    expect(clinicPinLabel(placed[0] ?? { kind: "user" })).toBe("你")
    const near = placed.find((point) => point.id === "near-cdsp")
    const beside = placed.find((point) => point.id === "jockey")
    expect(near && beside).toBeTruthy()
    expect(near?.lat === beside?.lat && near?.lng === beside?.lng).toBe(false)
    expect(near?.number).toBe(1)
    expect(beside?.number).toBe(2)
  })
})

describe("WhatsApp clinic selection", () => {
  const origin = { lat: 22.32, lng: 114.16 }
  const clinics = [
    clinic({ id: "near-cdsp", type: "cdsp", lat: 22.321, lng: 114.161, address: "近社區牙科地址", name: "近社區診所" }),
    clinic({ id: "far-cdsp", type: "cdsp", lat: 22.48, lng: 114.16, address: "遠社區牙科地址", name: "遠社區診所" }),
    clinic({ id: "street", type: "street", lat: 22.33, lng: 114.17, address: "街症地址", name: "街症診所" }),
    clinic({ id: "jockey", type: "jockey", lat: 22.322, lng: 114.159, address: "大角咀深旺道5號", name: "樂善堂牙科" }),
  ]
  const needs: Needs = { age: "a75", subsidy: "oala", treatment: "emergency" }

  function programmes() {
    return filterProgrammes(needs).filter((item) => item.id === "cdsp" || item.id === "street" || item.id === "jockey")
  }

  it("keeps newly added clinics selected and drops clinics that left the list", () => {
    expect(syncCheckedClinicIds(["a", "b"], ["b", "c"], ["a", "b"])).toEqual(["b", "c"])
    expect(syncCheckedClinicIds(["b"], ["b", "c"], ["a", "b"])).toEqual(["b", "c"])
    expect(syncCheckedClinicIds([], ["a"], [])).toEqual(["a"])
    expect(syncCheckedClinicIds(["a", "b"], [], ["a", "b"])).toEqual([])
  })

  it("offers the jockey clinic without inventing other clinics before a place search", () => {
    const jockeyOnly = whatsAppClinicOptions({
      programmeIds: ["jockey", "hcv"],
      listed: [],
      origin: null,
      clinics,
    })
    expect(jockeyOnly.map((row) => row.clinic.id)).toEqual(["jockey"])
    expect(jockeyOnly[0]?.number).toBeNull()
    expect(whatsAppClinicOptions({
      programmeIds: ["cdsp", "cssa-dental"],
      listed: [],
      origin: null,
      clinics,
    })).toEqual([])
    const listed = numberClinics(nearestClinics(origin, clinics, { limit: 8, types: ["cdsp", "street", "jockey"] }))
    const withPlace = whatsAppClinicOptions({
      programmeIds: ["cdsp", "street", "jockey"],
      listed,
      origin,
      clinics,
    })
    expect(withPlace.map((row) => [row.number, row.clinic.id])).toEqual([
      [1, "near-cdsp"],
      [2, "jockey"],
      [3, "street"],
      [4, "far-cdsp"],
    ])
  })

  it("writes addresses only for clinics the user kept, and only when the address toggle is on", () => {
    const rows = programmes()
    const options = whatsAppClinicOptions({
      programmeIds: rows.map((item) => item.id),
      listed: numberClinics(nearestClinics(origin, clinics, { limit: 8 })),
      origin,
      clinics,
    })
    const kept = options.filter((row) => row.clinic.id === "street")
    const picked = buildWhatsApp({
      needs,
      programmes: rows,
      includeAddresses: true,
      origin,
      clinics,
      copyClinics: kept,
    })
    expect(picked).toContain("3. 牙科街症｜街症診所")
    expect(picked).toContain("街症地址")
    expect(picked).not.toContain("近社區牙科地址")
    expect(picked).not.toContain("遠社區牙科地址")
    expect(picked).not.toContain("大角咀深旺道5號")
    expect(picked).toContain("社區牙科支援計劃")

    const none = buildWhatsApp({
      needs,
      programmes: rows,
      includeAddresses: true,
      origin,
      clinics,
      copyClinics: [],
    })
    expect(none).toContain("社區牙科支援計劃")
    expect(none).toContain("賽馬會健腔護齒計劃")
    expect(none).not.toContain("診所地址")
    expect(none).not.toContain("近社區牙科地址")
    expect(none).not.toContain("街症地址")
    expect(none).not.toContain("大角咀深旺道5號")
    expect(none).not.toContain("近社區診所")
    expect(none).not.toContain("牙科街症｜街症診所")
    expect(none).not.toContain("樂善堂牙科")

    const off = buildWhatsApp({
      needs,
      programmes: rows,
      includeAddresses: false,
      origin,
      clinics,
      copyClinics: options,
    })
    expect(off).toContain("社區牙科支援計劃")
    expect(off).not.toContain("街症地址")
    expect(off).not.toContain("近社區牙科地址")
    expect(off).not.toContain("大角咀深旺道5號")
    expect(off).not.toContain("診所地址")
  })
})
