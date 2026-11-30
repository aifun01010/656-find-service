import catalogJson from "../data/mobility.json" with { type: "json" }

export const DISTRICT_IDS = ["any", "hke", "wc", "hko", "kln", "nte", "ntw", "tko"] as const
export type DistrictId = (typeof DISTRICT_IDS)[number]
export type Kind = "manual" | "electric" | "highback" | "walker" | "bath" | "hoist" | "bed"
export type EquipmentChoice = Kind | "unsure"
export type CostChoice = "free" | "any"
export type PeriodChoice = "short" | "month" | "quarter" | "open"
export type GateChoice = "accept" | "avoid" | "unsure"
export type DeliveryChoice = "need" | "pickup" | "either"
export type DeliveryMode = "yes" | "limited" | "freight" | "no"
export type FreeKind = "free" | "low" | "subsidy" | "member"

export type Needs = {
  equipment: EquipmentChoice
  cost: CostChoice
  district: DistrictId
  period: PeriodChoice
  gate: GateChoice
  delivery: DeliveryChoice
}

export type MobilityOption = {
  id: string
  orgId: string
  org: string
  scope: "territory" | "kit"
  kinds: Kind[]
  equipment: string
  fee: string
  deposit: string
  loan: string
  minDays: number
  maxDays: number | null
  place: string
  districts: DistrictId[]
  conditions: string
  delivery: DeliveryMode
  deliveryLabel: string
  membership: "required" | "none"
  referral: Partial<Record<Kind, "required" | "none">>
  publicDistrict?: DistrictId
  freePath: boolean
  freeKind: FreeKind
  address: string
  phone: string
  url: string
  verifiedOn: string
}

type RawOption = Omit<MobilityOption, "districts" | "maxDays" | "publicDistrict"> & {
  districts: string[]
  maxDays: number | null
  publicDistrict?: string
}

type RawCatalog = {
  about: string
  disclaimer: string
  guideUrl: string
  guideLabel: string
  districts: { id: string, label: string }[]
  sources: { id: string, title: string, href: string }[]
  options: RawOption[]
}

const ALL_DISTRICTS: DistrictId[] = [...DISTRICT_IDS]

function asDistricts(ids: string[]): DistrictId[] {
  if (ids.includes("*")) return ALL_DISTRICTS
  return ids.filter((id): id is DistrictId => (DISTRICT_IDS as readonly string[]).includes(id))
}

const raw = catalogJson as RawCatalog

export const mobilityMeta = {
  about: raw.about,
  disclaimer: raw.disclaimer,
  guideUrl: raw.guideUrl,
  guideLabel: raw.guideLabel,
  districts: raw.districts.filter((item): item is { id: DistrictId, label: string } =>
    (DISTRICT_IDS as readonly string[]).includes(item.id)),
  sources: raw.sources,
}

export const mobilityOptions: MobilityOption[] = raw.options.map((option) => ({
  ...option,
  districts: asDistricts(option.districts),
  maxDays: option.maxDays,
  publicDistrict: option.publicDistrict && (DISTRICT_IDS as readonly string[]).includes(option.publicDistrict)
    ? option.publicDistrict as DistrictId
    : undefined,
}))

export function districtLabel(id: DistrictId): string {
  return mobilityMeta.districts.find((item) => item.id === id)?.label ?? id
}

export function feeLine(option: MobilityOption): string {
  return `${option.fee}（核對 ${option.verifiedOn}）`
}

function servesDistrict(option: MobilityOption, district: DistrictId): boolean {
  // 錦囊中心只在自己的地區標籤內出現。須住港島的中心會包括港島其他。
  return option.districts.includes(district)
}

function periodOk(option: MobilityOption, period: PeriodChoice): boolean {
  if (period === "open") return true
  if (period === "short") return option.minDays <= 14 && (option.maxDays === null || option.maxDays >= 7)
  if (period === "month") return option.minDays <= 31 && (option.maxDays === null || option.maxDays >= 28)
  return option.minDays <= 90 && (option.maxDays === null || option.maxDays >= 60)
}

function deliveryOk(option: MobilityOption, delivery: DeliveryChoice): boolean {
  if (delivery !== "need") return true
  return option.delivery === "yes" || option.delivery === "limited" || option.delivery === "freight"
}

function equipmentOk(option: MobilityOption, equipment: EquipmentChoice): boolean {
  if (equipment === "unsure") return true
  return option.kinds.includes(equipment)
}

function gateOk(option: MobilityOption, needs: Needs): boolean {
  if (needs.gate !== "avoid") return true
  if (option.membership === "required") return false
  if (option.publicDistrict && needs.district !== "any" && needs.district !== option.publicDistrict) return false
  const wanted = needs.equipment === "unsure" ? option.kinds : option.kinds.filter((kind) => kind === needs.equipment)
  if (wanted.length === 0) return true
  return wanted.some((kind) => option.referral[kind] !== "required")
}

function rank(option: MobilityOption, needs: Needs): number {
  let score = 0
  if (needs.district !== "any" && option.scope === "kit" && option.districts.includes(needs.district)) score += 100
  if (needs.cost === "free" && option.freePath) score += 10
  if (needs.delivery === "need" && option.delivery === "yes") score += 8
  if (needs.delivery === "need" && option.delivery === "limited") score += 5
  if (needs.delivery === "need" && option.delivery === "freight") score += 3
  return score
}

export function filterOptions(needs: Needs, source: readonly MobilityOption[] = mobilityOptions): MobilityOption[] {
  return source
    .filter((option) => (
      servesDistrict(option, needs.district)
      && equipmentOk(option, needs.equipment)
      && (needs.cost === "any" || option.freePath)
      && periodOk(option, needs.period)
      && deliveryOk(option, needs.delivery)
      && gateOk(option, needs)
    ))
    .sort((a, b) => rank(b, needs) - rank(a, needs) || a.org.localeCompare(b.org, "zh-Hant"))
}

export function toggleSelection(selected: readonly string[], id: string, limit = 3): { selected: string[], limited: boolean } {
  if (selected.includes(id)) return { selected: selected.filter((item) => item !== id), limited: false }
  if (selected.length >= limit) return { selected: [...selected], limited: true }
  return { selected: [...selected, id], limited: false }
}

export function visibleSelection(selected: readonly string[], visibleIds: readonly string[], limit = 3): string[] {
  return selected.filter((id) => visibleIds.includes(id)).slice(0, limit)
}

const PERIOD_TEXT: Record<PeriodChoice, string> = {
  short: "約 1 至 2 星期",
  month: "約 1 個月",
  quarter: "約 2 至 3 個月",
  open: "未定或較長",
}

const EQUIPMENT_TEXT: Record<EquipmentChoice, string> = {
  manual: "手推輪椅（由照顧者推動）",
  electric: "電動輪椅",
  highback: "高背輪椅",
  walker: "助行架",
  bath: "沐浴椅",
  hoist: "移位機",
  bed: "復康床",
  unsure: "未肯定，以上幾類都想了解",
}

const OPENING_SUBJECT: Record<EquipmentChoice, string> = {
  manual: "手推輪椅借用選擇",
  electric: "電動輪椅借用選擇",
  highback: "高背輪椅借用選擇",
  walker: "助行架借用選擇",
  bath: "沐浴椅借用選擇",
  hoist: "移位機借用選擇",
  bed: "復康床借用選擇",
  unsure: "輔助工具借用選擇",
}

const COST_TEXT: Record<CostChoice, string> = {
  free: "希望優先考慮免費或資助",
  any: "可以接受自費",
}

const GATE_TEXT: Record<GateChoice, string> = {
  accept: "可以接受轉介或會員",
  avoid: "希望無須轉介或會員",
  unsure: "轉介及會員尚未確定",
}

const DELIVERY_NEED_TEXT: Record<DeliveryChoice, string> = {
  need: "需要送到住所",
  pickup: "可以自取",
  either: "到戶或自取都可以",
}

function needsLine(needs: Needs): string {
  const bits = [
    EQUIPMENT_TEXT[needs.equipment],
    `地區是${districtLabel(needs.district)}`,
    `預計借用${PERIOD_TEXT[needs.period]}`,
    COST_TEXT[needs.cost],
    GATE_TEXT[needs.gate],
    DELIVERY_NEED_TEXT[needs.delivery],
  ]
  return `所述需要：${bits.join("；")}。`
}

function optionBlock(option: MobilityOption, index: number): string {
  const lines = [
    `${index + 1}. ${option.org}`,
    `參考收費：${feeLine(option)}`,
    `按金：${option.deposit}`,
    `借用期：${option.loan}`,
    `申請注意：${option.conditions}`,
    `地址：${option.address}`,
    `電話：${option.phone}`,
  ]
  const url = option.url.trim()
  if (url) lines.push(`官方資料：${url}`)
  return lines.join("\n")
}

export function buildWhatsApp(input: {
  needs: Needs
  options: readonly MobilityOption[]
}): string {
  const { needs, options } = input
  if (options.length === 0) return ""
  return [
    `你好，我們整理了幾個${OPENING_SUBJECT[needs.equipment]}，方便你再致電查詢。資料只供參考，請先確認存貨、申請資格及最新收費。`,
    needsLine(needs),
    options.map((option, index) => optionBlock(option, index)).join("\n\n"),
    "請先致電確認存貨、申請資格，以及需帶備的文件（例如身分證、住址證明、按金）。部分項目須醫生、治療師或社工轉介。能否借用由機構決定，請只作參考。",
  ].join("\n\n")
}
