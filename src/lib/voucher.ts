import catalogJson from "../data/voucher.json" with { type: "json" }

export const SERVICE_FILTERS = ["all", "centre", "home"] as const
export type ServiceFilter = (typeof SERVICE_FILTERS)[number]
export type DistrictFilter = "all" | string
export type ServiceGroupKey = "centreServices" | "homeCareServices" | "homeSupportServices" | "otherServices"

export type ServiceItemChoice = {
  id: string
  group: ServiceGroupKey
  groupLabel: string
  item: string
  label: string
  matches: string[]
}

export type Quota = {
  value: number
  note: string | null
}

export type VoucherUnit = {
  id: string
  districtId: string
  no: number
  org: string
  name: string
  address: string
  centreQuota: Quota | null
  homeQuota: Quota | null
  centreServices: string[]
  homeCareServices: string[]
  homeSupportServices: string[]
  otherServices: string[]
  phones: string[]
  infoUrl: string | null
  pdfUrl: string
}

type Catalog = {
  revisedOn: string
  verifiedOn: string
  sourcePage: string
  districts: { id: string, label: string, pdfUrl: string }[]
  units: VoucherUnit[]
}

const catalog = catalogJson as Catalog

export const voucherMeta = {
  revisedOn: catalog.revisedOn,
  verifiedOn: catalog.verifiedOn,
  sourcePage: catalog.sourcePage,
  districts: catalog.districts,
  disclaimer: "本頁整理自社會福利署公開的「長者社區照顧服務券計劃」認可服務單位名單，只供參考。它不是申請渠道。名額是服務名額，不是即時空缺。來源表格留空表示沒有提供該類服務，不是 0。請向認可服務單位或社會福利署核對最新安排。",
  about: "18 區名單各來自社會福利署該區 PDF。區名單表示單位服務該區，地址不一定在該區。同一單位可以出現在多於一個區。可解讀的二維碼會連到社署長者資訊網；解讀不到的不會代填網址。",
}

export const voucherUnits: VoucherUnit[] = catalog.units

const districtIndex = new Map(voucherMeta.districts.map((district, index) => [district.id, index]))

export const SERVICE_LABEL: Record<ServiceFilter, string> = {
  all: "全部",
  centre: "中心為本",
  home: "家居為本",
}

export function districtLabel(id: DistrictFilter): string {
  if (id === "all") return "全部地區"
  return voucherMeta.districts.find((district) => district.id === id)?.label ?? id
}

export function formatQuota(quota: Quota | null): string {
  if (!quota) return "沒有提供"
  if (!quota.note) return String(quota.value)
  return `${quota.value}（${quota.note}）`
}

export function sortQuota(unit: VoucherUnit, service: ServiceFilter): number | null {
  const centre = unit.centreQuota?.value ?? null
  const home = unit.homeQuota?.value ?? null
  if (service === "centre") return centre
  if (service === "home") return home
  if (centre == null && home == null) return null
  return (centre ?? 0) + (home ?? 0)
}

function offersQuota(unit: VoucherUnit, service: ServiceFilter): boolean {
  if (service === "centre") return unit.centreQuota != null
  if (service === "home") return unit.homeQuota != null
  return true
}

function itemChoice(group: ServiceGroupKey, groupLabel: string, item: string, marked = false, also: string[] = []): ServiceItemChoice {
  return {
    id: `${group}|${item}`,
    group,
    groupLabel,
    item,
    label: marked ? `${groupLabel}：${item}` : item,
    matches: [item, ...also],
  }
}

export const SERVICE_ITEM_GROUPS: { label: string, choices: ServiceItemChoice[] }[] = [
  {
    label: "中心為本",
    choices: [
      itemChoice("centreServices", "中心為本", "日間照顧服務"),
      itemChoice("centreServices", "中心為本", "車輛接送"),
      itemChoice("centreServices", "中心為本", "陪同接送服務", false, ["陪同服務"]),
      itemChoice("centreServices", "中心為本", "在中心服務時間以外提供的日間照顧服務", false, ["在正常服務時間以外提供的日間照顧服務"]),
    ],
  },
  {
    label: "家居照顧",
    choices: [
      itemChoice("homeCareServices", "家居照顧", "復康運動"),
      itemChoice("homeCareServices", "家居照顧", "護理服務"),
      itemChoice("homeCareServices", "家居照顧", "個人照顧服務"),
      itemChoice("homeCareServices", "家居照顧", "在正常服務時間以外提供的家居為本服務", true),
    ],
  },
  {
    label: "家居支援",
    choices: [
      itemChoice("homeSupportServices", "家居支援", "家居服務"),
      itemChoice("homeSupportServices", "家居支援", "護送服務"),
      itemChoice("homeSupportServices", "家居支援", "膳食服務"),
      itemChoice("homeSupportServices", "家居支援", "到戶看顧"),
      itemChoice("homeSupportServices", "家居支援", "到戶照顧者培訓"),
      itemChoice("homeSupportServices", "家居支援", "家居環境安全評估及改善建議"),
      itemChoice("homeSupportServices", "家居支援", "在正常服務時間以外提供的家居為本服務", true),
    ],
  },
  {
    label: "其他",
    choices: [
      itemChoice("otherServices", "其他", "住宿暫託"),
      itemChoice("otherServices", "其他", "言語治療"),
      itemChoice("otherServices", "其他", "輔助科技產品租用服務", false, ["輔助科技產品租借服務"]),
    ],
  },
]

const serviceItemById = new Map(
  SERVICE_ITEM_GROUPS.flatMap((group) => group.choices).map((choice) => [choice.id, choice]),
)

export function serviceItemChoice(group: ServiceGroupKey, item: string): ServiceItemChoice {
  const found = SERVICE_ITEM_GROUPS
    .find((entry) => entry.choices.some((choice) => choice.group === group && choice.item === item))
    ?.choices.find((choice) => choice.group === group && choice.item === item)
  if (!found) throw new Error(`unknown service item ${group} ${item}`)
  return found
}

export function serviceItemLabel(id: string): string {
  if (id === "all") return "全部"
  return serviceItemById.get(id)?.label ?? id
}

function offersItem(unit: VoucherUnit, serviceItemId: string): boolean {
  if (serviceItemId === "all") return true
  const choice = serviceItemById.get(serviceItemId)
  if (!choice) return false
  return choice.matches.some((name) => unit[choice.group].includes(name))
}

export function filterVoucherUnits(
  source: readonly VoucherUnit[],
  districtId: DistrictFilter,
  service: ServiceFilter,
  serviceItemId = "all",
): VoucherUnit[] {
  const rows = source.filter((unit) =>
    (districtId === "all" || unit.districtId === districtId)
    && offersQuota(unit, service)
    && offersItem(unit, serviceItemId))
  return [...rows].sort((a, b) => {
    const left = sortQuota(a, service)
    const right = sortQuota(b, service)
    if (left == null && right != null) return 1
    if (right == null && left != null) return -1
    if (left != null && right != null && left !== right) return right - left
    const districtOrder = (districtIndex.get(a.districtId) ?? 0) - (districtIndex.get(b.districtId) ?? 0)
    if (districtOrder !== 0) return districtOrder
    return a.no - b.no
  })
}

export function toggleSelection(selected: readonly string[], id: string, limit = 3): { selected: string[], limited: boolean } {
  if (selected.includes(id)) return { selected: selected.filter((item) => item !== id), limited: false }
  if (selected.length >= limit) return { selected: [...selected], limited: true }
  return { selected: [...selected, id], limited: false }
}

export function visibleSelection(selected: readonly string[], visibleIds: readonly string[], limit = 3): string[] {
  return selected.filter((id) => visibleIds.includes(id)).slice(0, limit)
}

const SERVICE_GROUPS: { key: "centreServices" | "homeCareServices" | "homeSupportServices" | "otherServices", label: string }[] = [
  { key: "centreServices", label: "中心為本" },
  { key: "homeCareServices", label: "家居照顧" },
  { key: "homeSupportServices", label: "家居支援" },
  { key: "otherServices", label: "其他" },
]

export function serviceLines(unit: VoucherUnit): string[] {
  return SERVICE_GROUPS
    .filter((group) => unit[group.key].length > 0)
    .map((group) => `${group.label}：${unit[group.key].join("、")}`)
}

const WHATSAPP_OPENING = "根據我們了解，以下單位可提供服務而有較多服務名額，可查詢進一步了解／申請："

function unitBlock(unit: VoucherUnit): string {
  return [unit.name, unit.address, unit.phones.join("、")].join("\n")
}

export function buildWhatsApp(input: {
  units: readonly VoucherUnit[]
}): string {
  const { units } = input
  if (units.length === 0) return ""
  return [WHATSAPP_OPENING, units.map((unit) => unitBlock(unit)).join("\n\n")].join("\n\n")
}
