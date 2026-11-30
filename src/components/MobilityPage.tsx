import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { SiteNav } from "./SiteNav.tsx"
import {
  buildWhatsApp,
  filterOptions,
  mobilityMeta,
  toggleSelection,
  visibleSelection,
} from "../lib/mobility.ts"
import type {
  CostChoice,
  DeliveryChoice,
  DistrictId,
  EquipmentChoice,
  GateChoice,
  MobilityOption,
  Needs,
  PeriodChoice,
} from "../lib/mobility.ts"

const EQUIPMENT: { id: EquipmentChoice, label: string }[] = [
  { id: "manual", label: "手推輪椅" },
  { id: "electric", label: "電動輪椅" },
  { id: "highback", label: "高背輪椅" },
  { id: "walker", label: "助行架" },
  { id: "bath", label: "沐浴椅" },
  { id: "hoist", label: "移位機" },
  { id: "bed", label: "復康床" },
  { id: "unsure", label: "未肯定" },
]
const COST: { id: CostChoice, label: string }[] = [
  { id: "free", label: "想優先免費或資助" },
  { id: "any", label: "自費也可以" },
]
const PERIOD: { id: PeriodChoice, label: string }[] = [
  { id: "short", label: "約 1–2 星期" },
  { id: "month", label: "約 1 個月" },
  { id: "quarter", label: "約 2–3 個月" },
  { id: "open", label: "未定或更長" },
]
const GATE: { id: GateChoice, label: string }[] = [
  { id: "accept", label: "可以接受" },
  { id: "avoid", label: "想免轉介、免會員" },
  { id: "unsure", label: "未肯定" },
]
const DELIVERY: { id: DeliveryChoice, label: string }[] = [
  { id: "need", label: "需要送到屋企" },
  { id: "pickup", label: "可以自取" },
  { id: "either", label: "兩樣都可以" },
]

function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, "").slice(0, 8)
  return digits.length === 8 ? `tel:+852${digits}` : ""
}

export default function MobilityPage({ onNavigate }: { onNavigate: (to: string) => void }) {
  const [equipment, setEquipment] = useState<EquipmentChoice | "">("")
  const [cost, setCost] = useState<CostChoice | "">("")
  const [district, setDistrict] = useState<DistrictId | "">("")
  const [period, setPeriod] = useState<PeriodChoice | "">("")
  const [gate, setGate] = useState<GateChoice | "">("")
  const [delivery, setDelivery] = useState<DeliveryChoice | "">("")
  const [picked, setPicked] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState("")
  const wasReady = useRef(false)
  const textRef = useRef<HTMLTextAreaElement>(null)

  const ready = equipment !== "" && cost !== "" && district !== "" && period !== "" && gate !== "" && delivery !== ""
  const needs: Needs | null = ready
    ? { equipment, cost, district, period, gate, delivery }
    : null
  const matches = needs ? filterOptions(needs) : []
  const selected = visibleSelection(picked, matches.map((option) => option.id))
  const selectedRows = selected
    .map((id) => matches.find((option) => option.id === id))
    .filter((option): option is MobilityOption => Boolean(option))
  const message = needs && selectedRows.length > 0
    ? buildWhatsApp({ needs, options: selectedRows })
    : ""

  useEffect(() => {
    document.title = "搵輔助工具｜搵資源"
    return () => {
      document.title = "搵服務｜搵資源"
    }
  }, [])

  useEffect(() => {
    if (ready && !wasReady.current) {
      document.getElementById("tool-results")?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
    wasReady.current = ready
  }, [ready])

  function changeEquipment(id: EquipmentChoice) {
    setEquipment(id)
    setCopied(false)
  }

  function onToggle(id: string) {
    const next = toggleSelection(selected, id)
    setPicked(next.selected)
    setCopied(false)
    setCopyError("")
  }

  function resetAnswers() {
    setEquipment("")
    setCost("")
    setDistrict("")
    setPeriod("")
    setGate("")
    setDelivery("")
    setPicked([])
    setCopied(false)
    setCopyError("")
    wasReady.current = false
  }

  async function copyMessage(event: FormEvent) {
    event.preventDefault()
    if (!message) return
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
      setCopyError("")
    } catch {
      setCopied(false)
      setCopyError("未能寫入剪貼簿。請在文字框選取後複製。")
      textRef.current?.focus()
      textRef.current?.select()
    }
  }

  const answered = [equipment, cost, district, period, gate, delivery].filter(Boolean).length

  return (
    <div className="page page-tools">
      <header className="mast mast-tools">
        <div className="wrap mast-inner">
          <p className="mark">搵資源 · CP 參考工具 · 不是租借申請</p>
          <h1>搵輔助工具</h1>
          <p className="lede">答幾條短問題，比較手推輪椅、電動輪椅、高背輪椅、助行架、沐浴椅、移位機或復康床的借用選擇，剔選後產生可貼上 WhatsApp 的文字。</p>
          <SiteNav current="tools" onNavigate={onNavigate} />
        </div>
      </header>

      <div className="wrap">
        <p className="disclaimer">{mobilityMeta.disclaimer}</p>

        <form className="finder tool-finder" onSubmit={(event) => event.preventDefault()}>
          <div className="tool-head">
            <p>已答 {answered}／6。答完就會列出比較表。</p>
            <button type="button" className="text-button" onClick={resetAnswers}>重新回答</button>
          </div>

          <ChoiceRow legend="要哪種輔助工具？" name="equipment" value={equipment} options={EQUIPMENT} onChange={changeEquipment} step="1" layout="span-4" />
          <ChoiceRow legend="收費取向？" name="cost" value={cost} options={COST} onChange={setCost} step="2" />

          <fieldset className="step">
            <legend><span>3</span>邊區取還或居住？</legend>
            <label className="field" htmlFor="tool-district">
              <span className="sr-only">地區</span>
              <select
                id="tool-district"
                value={district}
                onChange={(event) => setDistrict(event.target.value as DistrictId | "")}
              >
                <option value="">請選擇</option>
                {mobilityMeta.districts.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </label>
            <p className="step-note">選港島東或灣仔，手推輪椅會多列《社區資源錦囊：輪椅借用》的區內中心。選港島其他，會列出錦囊寫明須住港島的中心。其他器材只列出官方頁有寫收費或借用期的機構。</p>
          </fieldset>

          <ChoiceRow legend="預計借多久？" name="period" value={period} options={PERIOD} onChange={setPeriod} step="4" />
          <ChoiceRow legend="轉介或會員可以接受嗎？" name="gate" value={gate} options={GATE} onChange={setGate} step="5" />
          <ChoiceRow legend="要不要送到戶？" name="delivery" value={delivery} options={DELIVERY} onChange={setDelivery} step="6" />
        </form>

        <section id="tool-results" className="tool-results" aria-live="polite">
          {!needs ? (
            <div className="intro">
              <h2>答完上面 6 題再比較</h2>
              <p>可以比較手推輪椅、電動輪椅、高背輪椅、助行架、沐浴椅、移位機同復康床。答完上面 6 題就會出比較表。</p>
            </div>
          ) : matches.length === 0 ? (
            <div className="empty">
              <h2>沒有同時符合的選擇</h2>
              <p>可以改「未肯定」、「自費也可以」、「不限／可跨區」或「兩樣都可以」，再看多一點選擇。</p>
            </div>
          ) : (
            <>
              <div className="result-head">
                <h2>符合的選擇：{matches.length} 項</h2>
                <p>剔選 1 至 3 項，就可以並排比較同複製 WhatsApp 文字。參考價不是報價。</p>
                {equipment === "manual" || equipment === "unsure" ? (
                  district === "hke" || district === "wc" ? (
                    <p className="hint">港島東及灣仔多出的中心，來自東區醫院《社區資源錦囊：輪椅借用》（2026年9月），只適用於手推輪椅。</p>
                  ) : district === "hko" ? (
                    <p className="hint">港島其他列出錦囊寫明須住港島的中心，來自東區醫院《社區資源錦囊：輪椅借用》（2026年9月），只適用於手推輪椅。</p>
                  ) : null
                ) : district === "hke" || district === "wc" || district === "hko" ? (
                  <p className="hint">這類器材沒有加入輪椅錦囊的區內中心。《社區資源錦囊：復康器材借用》（2026年9月）有列出部分中心，但多數未寫收費及借用期，所以不在表內。</p>
                ) : null}
              </div>
              <p className="step-note">表格欄位較多，可以左右捲動。機構名稱會留在左邊。</p>
              <OptionTable
                rows={matches}
                selected={selected}
                onToggle={onToggle}
                caption="符合條件的借用選擇"
              />
              <p className="step-note" role="status">
                {selected.length >= 3
                  ? "已選 3 項，這是比較上限。取消一項就可以改選。"
                  : selected.length === 2
                    ? "已選 2 項。還可以再選 1 項。"
                    : selected.length === 1
                      ? "已選 1 項。再選一項就可以並排比較，現在也可以複製文字。"
                      : "請剔選 1 至 3 項。"}
              </p>

              {selectedRows.length >= 2 ? (
                <div className="picked-compare">
                  <h2>已剔選比較</h2>
                  <OptionTable rows={selectedRows} caption="已剔選的借用選擇" />
                </div>
              ) : null}

              <form className="wa-panel" onSubmit={copyMessage}>
                <label className="field" htmlFor="wa-text">
                  <span className="plain-label">WhatsApp 文字</span>
                  <textarea
                    id="wa-text"
                    ref={textRef}
                    readOnly
                    rows={14}
                    value={message}
                    placeholder="先剔選最少 1 項。"
                  />
                </label>
                <div className="actions">
                  <button type="submit" className="search" disabled={message.length === 0}>複製 WhatsApp 文字</button>
                  {copied ? <p className="copied" role="status">已複製，可以貼上 WhatsApp。</p> : null}
                  {copyError ? <p className="form-error" role="alert">{copyError}</p> : null}
                </div>
              </form>
            </>
          )}
        </section>

        <section className="sources">
          <h2>資料來源</h2>
          <p>{mobilityMeta.about}</p>
          <ul className="source-list">
            {mobilityMeta.sources.map((source) => (
              <li key={source.id}>
                <a href={source.href} target="_blank" rel="noreferrer">{source.title}</a>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <footer className="wrap foot">
        <p>搵輔助工具是搵資源裡的 CP 參考頁，不是社會福利署、醫院管理局或任何機構的官方服務，也不保證可以借到。</p>
      </footer>
    </div>
  )
}

function ChoiceRow<T extends string>({ legend, name, value, options, onChange, step, layout }: {
  legend: string
  name: string
  value: T | ""
  options: { id: T, label: string }[]
  onChange: (id: T) => void
  step: string
  layout?: string
}) {
  return (
    <fieldset className="step">
      <legend><span>{step}</span>{legend}</legend>
      <div className={`choices tool-choices ${layout ? layout : `cols-${options.length}`}`}>
        {options.map((option) => (
          <label key={option.id} className={value === option.id ? "choice on" : "choice"}>
            <input type="radio" name={name} checked={value === option.id} onChange={() => onChange(option.id)} />
            <strong>{option.label}</strong>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function OptionTable({ rows, selected = [], onToggle, caption }: {
  rows: MobilityOption[]
  selected?: string[]
  onToggle?: (id: string) => void
  caption: string
}) {
  const full = selected.length >= 3
  return (
    <div className="table-scroll">
      <table className="compare">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">機構</th>
            <th scope="col">器材</th>
            <th scope="col">參考收費</th>
            <th scope="col">按金</th>
            <th scope="col">借用期</th>
            <th scope="col">地區／取還</th>
            <th scope="col">申請條件</th>
            <th scope="col">到戶</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((option) => {
            const checked = selected.includes(option.id)
            const phoneLink = telHref(option.phone)
            return (
              <tr key={option.id} className={checked ? "picked" : undefined}>
                <td className="org-cell">
                  {onToggle ? (
                    <label className="pick-label">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={full && !checked}
                        onChange={() => onToggle(option.id)}
                      />
                      <strong>{option.org}</strong>
                    </label>
                  ) : <strong>{option.org}</strong>}
                  <small>{phoneLink ? <a href={phoneLink}>{option.phone}</a> : option.phone}</small>
                  <a href={option.url} target="_blank" rel="noreferrer">官方資料</a>
                </td>
                <td>{option.equipment}</td>
                <td>{option.fee}<small>（核對 <time dateTime={option.verifiedOn}>{option.verifiedOn}</time>）</small></td>
                <td>{option.deposit}</td>
                <td>{option.loan}</td>
                <td>{option.place}</td>
                <td>{option.conditions}</td>
                <td>{option.deliveryLabel}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
