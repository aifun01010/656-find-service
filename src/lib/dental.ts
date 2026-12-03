import catalogJson from "../data/dental.json" with { type: "json" }
import clinicJson from "../data/dental-clinics.json" with { type: "json" }

export const AGE_IDS = ["u60", "a60", "a65", "a75"] as const
export const SUBSIDY_IDS = [
  "none",
  "oala",
  "cssa",
  "ha-full",
  "ha-partial",
  "home-1",
  "home-2",
  "voucher-2",
  "voucher-other",
  "homeless",
  "other",
] as const
export const TREATMENT_IDS = ["exam", "filling", "extraction", "denture", "emergency", "other"] as const
export const CLINIC_TYPES = ["cdsp", "street", "jockey"] as const

export type AgeBand = (typeof AGE_IDS)[number]
export type SubsidyId = (typeof SUBSIDY_IDS)[number]
export type TreatmentId = (typeof TREATMENT_IDS)[number]
export type ClinicType = (typeof CLINIC_TYPES)[number]
export type Fit = "yes" | "check"

export type Needs = {
  age: AgeBand
  subsidy: SubsidyId
  treatment: TreatmentId
}

export type DentalDistrict = {
  id: string
  label: string
  lat: number | null
  lng: number | null
}

export type DentalClinic = {
  id: string
  type: ClinicType
  name: string
  org: string
  district: string
  address: string
  phone: string
  hours: string
  sourceUrl: string
  lat: number | null
  lng: number | null
  geoSource: string
}

export type DentalProgramme = {
  id: string
  name: string
  org: string
  urls: string[]
  verifiedOn: string
  fit: Fit
  eligibility: string
  scope: string
  fees: string
  howTo: string
}

export type LocatedClinic = {
  clinic: DentalClinic
  km: number | null
}

type Catalog = {
  verifiedOn: string
  collectedOn: string
  disclaimer: string
  about: string
  coverageNote: string
  districts: DentalDistrict[]
  links: Record<string, string>
  sources: { id: string, title: string, href: string }[]
}

type ClinicFile = {
  collectedOn: string
  clinics: DentalClinic[]
}

const catalog = catalogJson as Catalog
const clinicFile = clinicJson as ClinicFile

export const dentalMeta = {
  verifiedOn: catalog.verifiedOn,
  collectedOn: catalog.collectedOn,
  disclaimer: catalog.disclaimer,
  about: catalog.about,
  coverageNote: catalog.coverageNote,
  districts: catalog.districts,
  sources: catalog.sources,
  links: catalog.links,
}

export const dentalClinics: DentalClinic[] = clinicFile.clinics

export const AGE_OPTIONS: { id: AgeBand, label: string }[] = [
  { id: "u60", label: "未滿60歲" },
  { id: "a60", label: "60至64歲" },
  { id: "a65", label: "65至74歲" },
  { id: "a75", label: "75歲或以上" },
]

export const SUBSIDY_OPTIONS: { id: SubsidyId, label: string }[] = [
  { id: "none", label: "沒有下列身分" },
  { id: "oala", label: "長者生活津貼" },
  { id: "cssa", label: "綜合社會保障援助" },
  { id: "ha-full", label: "醫管局醫療費用減免（全數）" },
  { id: "ha-partial", label: "醫管局醫療費用減免（部分）" },
  { id: "home-1", label: "家居照顧或家居支援（第一級）" },
  { id: "home-2", label: "家居照顧或家居支援（第二級）" },
  { id: "voucher-2", label: "長者社區照顧服務券（第二級共同付款）" },
  { id: "voucher-other", label: "長者社區照顧服務券（其他級別）" },
  { id: "homeless", label: "無家者（經指定社工協助）" },
  { id: "other", label: "賽馬會健腔護齒計劃須知的其他身分" },
]

export const TREATMENT_OPTIONS: { id: TreatmentId, label: string }[] = [
  { id: "exam", label: "口腔檢查或洗牙" },
  { id: "filling", label: "補牙" },
  { id: "extraction", label: "拔牙" },
  { id: "denture", label: "鑲配活動假牙" },
  { id: "emergency", label: "緊急止痛或脫牙" },
  { id: "other", label: "根管治療、移除牙橋或牙冠" },
]

export const CLINIC_TYPE_LABEL: Record<ClinicType, string> = {
  cdsp: "社區牙科支援計劃",
  street: "牙科街症",
  jockey: "賽馬會健腔護齒計劃",
}

const CDSP_ELIGIBLE = new Set<SubsidyId>(["oala", "cssa", "ha-full", "ha-partial", "home-1", "home-2", "voucher-2", "homeless"])
const JOCKEY_ELIGIBLE = new Set<SubsidyId>(["oala", "ha-full", "ha-partial", "home-1", "home-2", "voucher-2", "other"])
const HCV_AGES = new Set<AgeBand>(["a65", "a75"])

export function ageLabel(id: AgeBand): string {
  return AGE_OPTIONS.find((item) => item.id === id)?.label ?? id
}

export function subsidyLabel(id: SubsidyId): string {
  return SUBSIDY_OPTIONS.find((item) => item.id === id)?.label ?? id
}

export function treatmentLabel(id: TreatmentId): string {
  return TREATMENT_OPTIONS.find((item) => item.id === id)?.label ?? id
}

export function districtLabel(id: string): string {
  return dentalMeta.districts.find((item) => item.id === id)?.label ?? id
}

export function normalizePlace(value: string): string {
  return value
    .toLowerCase()
    .replace(/臺/g, "台")
    .replace(/\s+/g, "")
    .replace(/[()（）[\]【】／/・·,，.。、;；:：'"'’\-—–]/g, "")
}

function districtKeys(district: DentalDistrict): string[] {
  const label = normalizePlace(district.label)
  const keys = [label]
  if (label.endsWith("區") && label.length > 2) keys.push(label.slice(0, -1))
  else if (!label.endsWith("區")) keys.push(`${label}區`)
  return keys
}

export function resolveDistrict(query: string, districts: readonly DentalDistrict[] = dentalMeta.districts): DentalDistrict | null {
  const key = normalizePlace(query.trim())
  if (!key) return null
  return districts.find((district) => districtKeys(district).includes(key)) ?? null
}

export function cdspFeeCategory(needs: Needs): "A" | "B" | "unset" {
  if (needs.subsidy === "home-1" || needs.subsidy === "ha-full" || needs.subsidy === "homeless") return "A"
  if (needs.subsidy === "oala" && needs.age === "a75") return "A"
  if (needs.subsidy === "cssa") return "unset"
  return "B"
}

function verified(text: string): string {
  return `${text}（核對 ${dentalMeta.verifiedOn}）`
}

function cdspFees(needs: Needs): string {
  const category = cdspFeeCategory(needs)
  const lead = category === "A"
    ? "按所選身分，簡介對應類別甲。"
    : category === "B"
      ? "按所選身分，簡介對應類別乙。"
      : "只領綜援本身不是簡介所列的類別甲條件。若同時符合類別甲，按類別甲；否則按類別乙。"
  return [
    lead,
    "類別甲：口腔檢查、X光檢查、緩解牙齒疼痛的藥物、補牙或拔牙、移除牙橋、移除牙冠、洗牙及根管治療的行政費由政府全數資助；每副活動假牙共付額$500。",
    "類別乙：口腔檢查、X光檢查及緩解牙齒疼痛的藥物免費；補牙或拔牙$50一顆牙齒；移除牙橋$100一條；移除牙冠$50一個；洗牙$50；根管治療$50一顆牙齒；每副活動假牙共付額$1,000。",
    "類別甲指體弱長者家居照顧服務或家居支援服務的第一級別收費或共同付款、醫管局醫療費用全數減免（簡介寫明包括75歲或以上長者生活津貼受惠人），或無家者。不符合類別甲者屬類別乙。",
    "每副指上顎或下顎。同時鑲配上顎及下顎視為一次鑲配服務，費用按兩副計算。長者可用長者醫療券繳付；常見問題第28題的答案是可以。",
    "常見問題對75歲或以上長者生活津貼行政費的寫法與簡介略有不同。本頁收費跟簡介，請同時對照常見問題。",
  ].join("")
}

function cdspEligibility(needs: Needs): string {
  const base = "須同時持有有效香港身份證或《豁免登記證明書》、已登記醫健通，以及簡介所列其中一項現有身分：長者生活津貼、長者社區照顧服務券第二級共同付款、體弱長者家居照顧服務或家居支援服務的第一或第二級、醫管局醫療費用減免（全數或部分），或經指定非政府組織社工協助的無家者。常見問題寫明沒有年齡限制。"
  if (needs.subsidy === "cssa") {
    return `${base}常見問題表示領取綜援人士可以參加，亦可同時使用綜援牙科治療費用津貼處理計劃範圍以外的服務。簡介的資格清單沒有把「只領綜援」單獨列出，參加前請對照簡介及常見問題。`
  }
  if (needs.age === "u60" || needs.age === "a60") {
    return `${base}計劃本身沒有年齡上限或下限。所選資助身分是否仍然有效，以發放機構的紀錄為準。`
  }
  return base
}

function hcvScope(treatment: TreatmentId): string {
  const base = "用於已登記參加計劃的私營基層醫療，包括已登記牙醫的預防、治療及復康服務。官方例子包括牙科檢查。除特別註明外，不可用於已獲政府資助的公共醫療服務、住院、日間手術或純粹購買物品。社區牙科支援計劃簡介及常見問題寫明，長者可用醫療券繳付該計劃的行政費或共付額。自2025年3月1日起，尚未載列於《基層醫療指南》的牙醫不能繼續接受醫療券，求診前請查看已登記名單。"
  if (treatment === "denture" || treatment === "other") {
    return `${base}本頁引用的官方頁沒有把鑲配活動假牙、根管治療或移除牙橋牙冠單獨寫成醫療券或獎賞的指定項目，請向已登記牙醫查詢該項能否使用。`
  }
  return base
}

function hcvFees(): string {
  return [
    "每名合資格長者每年$2,000，戶口累積上限$8,000（自2019年6月26日起；2020年起每年金額為$2,000）。未用金額可保留，但每年1月1日連同新發放金額不得超過上限。這是整體醫療券額度，不是牙科專用額度。",
    "獎賞先導計劃已延長至2028年12月31日。同一年度累計使用至少$1,000醫療券於指明基層醫療服務，可獲$500獎賞，每年度最多一次。2026年累積時段為2026年1月1日至2026年12月31日，該年獎賞須於2027年12月31日或之前使用。",
    "獎賞可用於指明基層醫療。牙醫的牙齒檢查、洗牙、脫牙、補牙等只是例子，同時包括西醫、中醫及其他指明服務，不是牙科專用加額。",
  ].join("")
}

function streetScope(): string {
  return "只提供緊急止痛或脫牙。不包括補牙、洗牙、鑲牙、拆除牙橋，亦不包括箍牙前的脫牙。常見問題寫明可以與社區牙科支援計劃一併使用。"
}

function streetFees(): string {
  return "由2026年1月1日起，符合資格人士免費。符合資格人士包括：按《人事登記條例》持有有效香港身份證的人士（如該證只憑已逾期或不再有效的入境或逗留准許而獲發，則除外）、身為香港居民的11歲以下兒童，以及衞生署署長認可的其他人士。其他人士的診症費用（包括拔牙及其他緊急口腔手術）為$850，處方藥物每項目$90，最多四星期。"
}

function jockeyScope(treatment: TreatmentId): string {
  const base = "每個為期365日的服務週期最多兩次資助到診，可作口腔檢查及洗牙；經牙醫評估後，每個週期只限一顆牙齒的補牙或簡單脫牙，另可包括X光、氟化物及緩解牙齒疼痛的藥物。未用次數不可累積至下一週期。範圍以外的項目須自費。全港只有大角咀這一間診所，不是分區網絡。"
  if (treatment === "emergency") {
    return `${base}緩解疼痛的藥物列在這兩次到診之內，不是牙科街症那種緊急應診。`
  }
  return base
}

function jockeyEligibility(needs: Needs): string {
  const base = "須同時符合參加者須知（2026年9月修訂）的全部條件：並非正領取綜援；持有有效香港身份證，未滿11歲則持有效香港出生證明書；以及符合須知其中一項身分，包括學生資助、在職家庭津貼、長者生活津貼、醫管局醫療費用減免、指定家居照顧的第一或第二級、社區照顧服務券第二級、住戶入息不高于統計處上年度第四季按住戶人數的入息中位數、照顧者生活津貼、申請前6個月內曾接受短期食物援助，或簡約公屋、過渡性房屋甲類或乙類住戶。"
  if (needs.subsidy === "other") return `${base}所選的是須知內其他身分，請帶同該項證明文件。`
  return base
}

function programme(partial: Omit<DentalProgramme, "verifiedOn"> & { verifiedOn?: string }): DentalProgramme {
  return { ...partial, verifiedOn: partial.verifiedOn ?? dentalMeta.verifiedOn }
}

export function filterProgrammes(needs: Needs): DentalProgramme[] {
  const rows: DentalProgramme[] = []
  const links = dentalMeta.links

  if (CDSP_ELIGIBLE.has(needs.subsidy)) {
    rows.push(programme({
      id: "cdsp",
      name: "社區牙科支援計劃",
      org: "衞生署",
      urls: [links.cdspIntro, links.cdspFaq, links.cdspEnrol, links.cdspClinics].filter(Boolean),
      fit: needs.subsidy === "cssa" ? "check" : "yes",
      eligibility: cdspEligibility(needs),
      scope: "每180日：口腔檢查、緩解牙齒疼痛的藥物（如需要）、X光、最多三個補牙或拔牙配額（每顆牙齒一個）、移除一條牙橋或兩個牙冠。每365日：洗牙一次、一顆牙齒根管治療。活動假牙每5年或以上最多兩次，須剩餘少於20顆牙齒，並經牙醫評定有進食或咀嚼困難。配額不可累積，亦不可與他人共用。同一循環期只可在一間參與診所接受資助。範圍以外的服務須自費。",
      fees: cdspFees(needs),
      howTo: "可直接聯絡參與計劃的非政府組織牙科診所，或由註冊社工安排。診所在10個工作天內聯絡申請人，提供首次約期。診症當日須帶同申請表、身份證明文件及資格證明正本。無家者須經指定非政府組織社工。診所名單見官方資料。",
    }))
  }

  if (needs.subsidy === "cssa") {
    rows.push(programme({
      id: "cssa-dental",
      name: "綜援牙科治療費用津貼",
      org: "社會福利署",
      urls: [links.cssaPdf, links.cssaPage].filter(Boolean),
      fit: "yes",
      eligibility: "綜合社會保障援助受助人可按個別情況申請特別津貼中的牙科治療費用津貼。2026年10月網上版指引沒有為這項寫明年齡下限，亦沒有加註只限長者、殘疾或健康欠佳人士。能否獲批由社會保障辦事處按個別情況決定。",
      scope: "指引所列項目為脫牙、假牙、牙冠、牙橋、牙柱、牙樁、刮除牙石（洗牙）、鑲補及根管治療。指引沒有把單獨的口腔檢查或止痛藥物列為這項津貼的項目。",
      fees: "不是實報實銷。須先向社署認可、並擬接受治療的牙科診所索取估價。在認可診所治療時，津貼為實際所需費用或社署所定該項目最高金額，以較低者為準。取得認可診所估價後，可改由本港任何註冊牙醫提供同樣治療；津貼則為認可診所的估價、非認可診所的收費，或社署最高金額，以較低者為準。這份指引沒有刊出各項目最高金額的數字。",
      howTo: "先向有關社會保障辦事處查詢程序，了解後才安排治療。申請須在支付款項日期起計的六個月內提出，並夾附全部開支單據。如要預支，須提供報價單或正式估價單。",
    }))
  }

  if (HCV_AGES.has(needs.age)) {
    rows.push(programme({
      id: "hcv",
      name: "長者醫療券",
      org: "衞生署",
      urls: [links.hcvAmount, links.hcvReward, links.hcvLimits, links.hcvProviders].filter(Boolean),
      fit: "yes",
      eligibility: "年滿65歲，並持有有效香港身份證或入境事務處發出的《豁免登記證明書》。如該身份證只憑已逾期或不再有效的入境或逗留准許而獲發，則除外。",
      scope: hcvScope(needs.treatment),
      fees: hcvFees(),
      howTo: "向已登記參加計劃的服務提供者使用，包括已登記牙醫。金額在合資格年度的1月1日存入醫療券戶口。獎賞由醫健通（資助）系統自動發放，不可與配偶共用。",
    }))
  }

  if (needs.treatment === "extraction" || needs.treatment === "emergency") {
    rows.push(programme({
      id: "street",
      name: "牙科街症",
      org: "衞生署",
      urls: [links.streetPublic, links.streetClinics, links.streetBooking].filter(Boolean),
      fit: "yes",
      eligibility: "須出示有效身份證明文件。18歲以下須家長或監護人陪同。收費按符合資格人士與非符合資格人士劃分，見費用一欄。服務名額以當日抽籤為準，本頁不知道尚餘名額。",
      scope: streetScope(),
      fees: streetFees(),
      howTo: "用牙科街症網上登記系統，為下一個工作天作實名登記。登記時間為早上6時至上午11時30分，每人每日在該時段只可登記一次，由電腦抽籤。翌日為星期六或公眾假期不接受登記。一半名額預留給65歲或以上；另有百分之五首輪名額給過去30日內多次登記仍未獲發的人士。中籤者須帶同登記所用的身份證明文件正本，到指定診所。早上8時30分至11時30分可到任何一間牙科街症診所，由職員協助登記。查詢熱線2892 2111。",
    }))
  }

  if (JOCKEY_ELIGIBLE.has(needs.subsidy) && (needs.treatment === "exam" || needs.treatment === "filling" || needs.treatment === "extraction" || needs.treatment === "emergency")) {
    rows.push(programme({
      id: "jockey",
      name: "賽馬會健腔護齒計劃",
      org: "九龍樂善堂",
      urls: [links.jockeyPage, links.jockeyNotes].filter(Boolean),
      fit: needs.treatment === "emergency" ? "check" : "yes",
      eligibility: jockeyEligibility(needs),
      scope: jockeyScope(needs.treatment),
      fees: "參加者每次資助到診支付$50。範圍以外的自選服務由參加者支付全數，計劃不承擔該等費用。須知的修訂日期為2026年9月。",
      howTo: "向樂善堂賽馬會基層健康牙科診所遞交申請表及證明文件正本。電話2323 5222。樂善堂先核對資格及文件是否齊全，再個別通知登記及預約。全港只有大角咀這一間，不是多區網絡。",
    }))
  }

  return rows
}

export function toggleSelection(selected: readonly string[], id: string, limit = 3): { selected: string[], limited: boolean } {
  if (selected.includes(id)) return { selected: selected.filter((item) => item !== id), limited: false }
  if (selected.length >= limit) return { selected: [...selected], limited: true }
  return { selected: [...selected, id], limited: false }
}

export function visibleSelection(selected: readonly string[], visibleIds: readonly string[], limit = 3): string[] {
  return selected.filter((id) => visibleIds.includes(id)).slice(0, limit)
}

export function syncCheckedClinicIds(
  checked: readonly string[],
  currentIds: readonly string[],
  knownIds: readonly string[],
): string[] {
  const current = new Set(currentIds)
  const known = new Set(knownIds)
  const kept = checked.filter((id) => current.has(id))
  const added = currentIds.filter((id) => !known.has(id))
  return [...kept, ...added]
}

// 只有這三個計劃編號在本頁有官方診所名單。長者醫療券（hcv）及綜援牙科治療費用津貼（cssa-dental）沒有名單，不可另造診所標記。
export function clinicTypesForProgrammeIds(programmeIds: readonly string[]): ClinicType[] {
  const wanted = new Set(programmeIds)
  return CLINIC_TYPES.filter((type) => wanted.has(type))
}

export function clinicTypesFromSelection(selectedIds: readonly string[]): {
  source: "all" | "derived" | "none"
  types: ClinicType[]
} {
  if (selectedIds.length === 0) return { source: "all", types: [...CLINIC_TYPES] }
  const types = clinicTypesForProgrammeIds(selectedIds)
  if (types.length === 0) return { source: "none", types: [] }
  return { source: "derived", types }
}

export function mapClinicTypeLine(selectedIds: readonly string[], programmeNames: readonly string[] = []): string {
  const { source, types } = clinicTypesFromSelection(selectedIds)
  const typeNames = types.map((type) => CLINIC_TYPE_LABEL[type]).join("、")
  if (source === "all") return `未剔選比較項目，地圖顯示全部三類診所：${typeNames}。`
  if (source === "derived") return `按已剔選比較，地圖顯示：${typeNames}。`
  const names = programmeNames.map((name) => name.trim()).filter(Boolean)
  if (names.length === 0) return "本頁沒有已剔選計劃的官方診所名單，不會顯示診所標記。"
  return `本頁沒有${names.map((name) => `「${name}」`).join("、")}的官方診所名單，不會顯示診所標記。`
}

export function nearbyClinicIntro(selectedIds: readonly string[], programmeNames: readonly string[] = []): string {
  const { source } = clinicTypesFromSelection(selectedIds)
  const line = mapClinicTypeLine(selectedIds, programmeNames)
  if (source === "none") return line
  if (source === "derived") return `${line}輸入地區、屋苑或地址後，地圖數字由近至遠對應名單，顏色仍代表診所類別。`
  return "未剔選比較項目時，三類診所都會顯示。社區牙科支援計劃是參與計劃的非政府組織診所。牙科街症只處理緊急止痛或脫牙。賽馬會健腔護齒計劃只有大角咀一間。輸入地區、屋苑或地址後，地圖數字由近至遠對應名單。"
}

export function dentalPlaceMapNote(input: {
  hasOrigin: boolean
  listedCount: number
  unpinnedCount: number
  status: string
  selectedIds: readonly string[]
  programmeNames: readonly string[]
}): string {
  if (input.status.startsWith("正在")) return input.status
  const { source } = clinicTypesFromSelection(input.selectedIds)
  const line = mapClinicTypeLine(input.selectedIds, input.programmeNames)
  if (!input.hasOrigin) {
    if (source === "none") {
      const failed = input.status.startsWith("公開地圖未定位") ? "公開地圖未定位到這個地名。" : ""
      return failed ? `${failed}${line}` : `${line}輸入地區、屋苑或地址後，仍可標示你輸入的地點。`
    }
    if (input.status) {
      return input.listedCount > 0 ? `${input.status}數字對應下面的診所及地圖標記。` : input.status
    }
    return "輸入地區、屋苑或地址後，地圖會標示該地點，以及有預先座標的附近診所。數字由近至遠，對應下面的診所；顏色仍代表診所類別。"
  }
  if (source === "none") {
    const place = "橙色「你」是你輸入的地點。"
    return input.status ? `${input.status}${place}${line}` : `${place}${line}`
  }
  const count = `橙色「你」是你輸入的地點，不設名單編號。數字由近至遠，對應下面的診所；顏色仍代表診所類別。現時顯示最近的 ${input.listedCount} 間。`
  const extra = input.unpinnedCount > 0 ? `另有 ${input.unpinnedCount} 間未有地圖座標。` : ""
  return input.status ? `${input.status}${count}${extra}` : `${count}${extra}`
}

export function distanceKm(from: { lat: number, lng: number }, to: { lat: number, lng: number }): number {
  const earth = 6371
  const lat1 = from.lat * Math.PI / 180
  const lat2 = to.lat * Math.PI / 180
  const dLat = lat2 - lat1
  const dLng = (to.lng - from.lng) * Math.PI / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function formatKm(km: number): string {
  if (km < 1) return `約${Math.max(1, Math.round(km * 1000))}米`
  return `約${km.toFixed(1)}公里`
}

export function nearestClinics(
  origin: { lat: number, lng: number } | null,
  clinics: readonly DentalClinic[] = dentalClinics,
  options?: { limit?: number, types?: readonly ClinicType[] },
): LocatedClinic[] {
  const limit = options?.limit ?? 8
  const types = options?.types
  return clinics
    .filter((clinic) => clinic.lat != null && clinic.lng != null && (!types || types.includes(clinic.type)))
    .map((clinic) => ({
      clinic,
      km: origin ? distanceKm(origin, { lat: clinic.lat as number, lng: clinic.lng as number }) : null,
    }))
    .sort((a, b) => (a.km ?? 0) - (b.km ?? 0) || a.clinic.name.localeCompare(b.clinic.name, "zh-Hant"))
    .slice(0, limit)
}

export type NumberedClinic = LocatedClinic & { number: number }

export function numberClinics(rows: readonly LocatedClinic[]): NumberedClinic[] {
  return rows.map((row, index) => ({ ...row, number: index + 1 }))
}

export function clinicPinLabel(point: { kind: "user" | ClinicType, number?: number }): string {
  if (point.kind === "user") return "你"
  return String(point.number)
}

export function spreadCloseCoordinates<T extends { lat: number, lng: number }>(points: readonly T[]): T[] {
  const placed: T[] = []
  for (const point of points) {
    let lat = point.lat
    let lng = point.lng
    let step = 0
    while (placed.some((other) => Math.abs(other.lat - lat) < 0.00018 && Math.abs(other.lng - lng) < 0.00018)) {
      step += 1
      const angle = step * 1.2
      lat = point.lat + Math.cos(angle) * 0.00028 * step
      lng = point.lng + Math.sin(angle) * 0.00028 * step
    }
    placed.push({ ...point, lat, lng })
  }
  return placed
}

export function clinicsMatchingText(query: string, clinics: readonly DentalClinic[] = dentalClinics): DentalClinic[] {
  const key = normalizePlace(query.trim())
  if (key.length < 2) return []
  return clinics.filter((clinic) => {
    const hay = normalizePlace([clinic.name, clinic.org, clinic.address, districtLabel(clinic.district)].join(""))
    return hay.includes(key)
  }).slice(0, 12)
}

export type PlaceSuggestion = {
  id: string
  label: string
  kind: "district" | "clinic"
}

export function suggestDentalPlaces(rawQuery: string, clinics: readonly DentalClinic[] = dentalClinics): PlaceSuggestion[] {
  const key = normalizePlace(rawQuery.trim())
  if (!key) return []
  const districts = dentalMeta.districts
    .filter((district) => districtKeys(district).some((item) => item.includes(key)))
    .slice(0, 4)
    .map((district) => ({ id: district.id, label: district.label, kind: "district" as const }))
  const clinicHits = clinics
    .filter((clinic) => normalizePlace(`${clinic.name}${clinic.address}`).includes(key))
    .slice(0, 6)
    .map((clinic) => ({ id: clinic.id, label: clinic.name, kind: "clinic" as const }))
  return [...districts, ...clinicHits].slice(0, 6)
}

export type WhatsAppClinicOption = LocatedClinic & { number: number | null }

function clinicLines(rows: readonly (LocatedClinic & { number?: number | null })[]): string {
  const usesListNumbers = rows.some((row) => row.number != null)
  return rows.map((row, index) => {
    const number = row.number != null ? row.number : usesListNumbers ? null : index + 1
    const head = number == null
      ? `${CLINIC_TYPE_LABEL[row.clinic.type]}｜${row.clinic.name}`
      : `${number}. ${CLINIC_TYPE_LABEL[row.clinic.type]}｜${row.clinic.name}`
    const lines = [
      head,
      `地址：${row.clinic.address}`,
      `電話：${row.clinic.phone || "名單未有電話"}`,
    ]
    if (row.km != null) lines.push(`距離：${formatKm(row.km)}`)
    if (row.clinic.type === "jockey") lines.push("全港只有這一間，不是多區網絡。")
    return lines.join("\n")
  }).join("\n\n")
}

export function whatsAppClinicOptions(input: {
  programmeIds: readonly string[]
  listed: readonly NumberedClinic[]
  origin: { lat: number, lng: number } | null
  clinics?: readonly DentalClinic[]
}): WhatsAppClinicOption[] {
  const clinics = input.clinics ?? dentalClinics
  const mappable = new Set(clinicTypesForProgrammeIds(input.programmeIds))
  const limitToTicked = input.programmeIds.length > 0
  const rows: WhatsAppClinicOption[] = []
  const seen = new Set<string>()
  for (const row of input.listed) {
    if (limitToTicked && !mappable.has(row.clinic.type)) continue
    if (seen.has(row.clinic.id)) continue
    seen.add(row.clinic.id)
    rows.push({ clinic: row.clinic, km: row.km, number: row.number })
  }
  if (!mappable.has("jockey")) return rows
  const clinic = clinics.find((item) => item.type === "jockey")
  if (!clinic || seen.has(clinic.id)) return rows
  const km = input.origin && clinic.lat != null && clinic.lng != null
    ? distanceKm(input.origin, { lat: clinic.lat, lng: clinic.lng })
    : null
  rows.push({ clinic, km, number: null })
  return rows
}

export function clinicsForCopy(
  programmes: readonly DentalProgramme[],
  origin: { lat: number, lng: number } | null,
  clinics: readonly DentalClinic[] = dentalClinics,
): LocatedClinic[] {
  const types = new Set(clinicTypesForProgrammeIds(programmes.map((item) => item.id)))
  const picked: LocatedClinic[] = []
  const seen = new Set<string>()
  function add(rows: readonly LocatedClinic[]) {
    for (const row of rows) {
      if (seen.has(row.clinic.id)) continue
      seen.add(row.clinic.id)
      picked.push(row)
    }
  }
  if (origin && types.has("cdsp")) add(nearestClinics(origin, clinics, { limit: 3, types: ["cdsp"] }))
  if (origin && types.has("street")) add(nearestClinics(origin, clinics, { limit: 3, types: ["street"] }))
  if (types.has("jockey")) {
    const clinic = clinics.find((item) => item.type === "jockey")
    if (clinic) {
      add([{
        clinic,
        km: origin && clinic.lat != null && clinic.lng != null
          ? distanceKm(origin, { lat: clinic.lat, lng: clinic.lng })
          : null,
      }])
    }
  }
  return picked
}

function programmeBlock(item: DentalProgramme, index: number): string {
  const lines = [
    `${index + 1}. ${item.name}`,
    `主辦或負責：${item.org}`,
    `資格：${item.eligibility}`,
    `服務範圍：${item.scope}`,
    `費用：${verified(item.fees)}`,
    `怎樣使用：${item.howTo}`,
  ]
  const urls = item.urls.map((url) => url.trim()).filter(Boolean)
  if (urls.length > 0) lines.push(`官方資料：${urls.join("\n")}`)
  return lines.join("\n")
}

export function buildWhatsApp(input: {
  needs: Needs
  programmes: readonly DentalProgramme[]
  includeAddresses: boolean
  origin: { lat: number, lng: number } | null
  clinics?: readonly DentalClinic[]
  copyClinics?: readonly (LocatedClinic & { number?: number | null })[]
}): string {
  const { needs, programmes, includeAddresses, origin } = input
  if (programmes.length === 0) return ""
  const clinics = input.clinics ?? dentalClinics
  const parts = [
    "您好，我們整理了幾項牙科服務資料，方便再向官方渠道查詢。資料只供參考，請先確認資格、名額及最新收費。",
    `所述情況：年齡是${ageLabel(needs.age)}；現有身分是${subsidyLabel(needs.subsidy)}；想了解的治療是${treatmentLabel(needs.treatment)}。`,
    programmes.map((item, index) => programmeBlock(item, index)).join("\n\n"),
  ]
  if (includeAddresses) {
    const rows = input.copyClinics ?? clinicsForCopy(programmes, origin, clinics)
    if (rows.length === 0) {
      if (input.copyClinics == null) parts.push("已選擇附上診所地址，但這次沒有可附的診所。請改看官方名單。")
    } else {
      parts.push(`診所地址（只供再核對，不是預約）：\n${clinicLines(rows)}`)
    }
  }
  parts.push("請先向官方渠道確認資格、名額及收費。這則文字不是申請，也不保證尚餘名額或最終收費。")
  return parts.join("\n\n")
}
