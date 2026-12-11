import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { SiteNav } from "./SiteNav.tsx"
import {
  SERVICE_ITEM_GROUPS,
  SERVICE_LABEL,
  buildWhatsApp,
  districtLabel,
  filterVoucherUnits,
  formatQuota,
  serviceItemLabel,
  serviceLines,
  toggleSelection,
  visibleSelection,
  voucherMeta,
  voucherUnits,
} from "../lib/voucher.ts"
import type { DistrictFilter, ServiceFilter, VoucherUnit } from "../lib/voucher.ts"

const SERVICES: { id: ServiceFilter, label: string }[] = [
  { id: "all", label: SERVICE_LABEL.all },
  { id: "centre", label: SERVICE_LABEL.centre },
  { id: "home", label: SERVICE_LABEL.home },
]

function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  return digits.length === 8 ? `tel:+852${digits}` : ""
}

export default function VoucherPage({ onNavigate }: { onNavigate: (to: string) => void }) {
  const [district, setDistrict] = useState<DistrictFilter>("all")
  const [service, setService] = useState<ServiceFilter>("all")
  const [serviceItem, setServiceItem] = useState("all")
  const [picked, setPicked] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState("")
  const textRef = useRef<HTMLTextAreaElement>(null)

  const matches = filterVoucherUnits(voucherUnits, district, service, serviceItem)
  const selected = visibleSelection(picked, matches.map((unit) => unit.id))
  const selectedRows = selected
    .map((id) => matches.find((unit) => unit.id === id))
    .filter((unit): unit is VoucherUnit => Boolean(unit))
  const message = selectedRows.length > 0
    ? buildWhatsApp({ units: selectedRows })
    : ""

  useEffect(() => {
    document.title = "搵社區券服務｜搵資源"
    return () => {
      document.title = "搵服務｜搵資源"
    }
  }, [])

  function onToggle(id: string) {
    const next = toggleSelection(selected, id)
    setPicked(next.selected)
    setCopied(false)
    setCopyError("")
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

  const sortNote = service === "centre"
    ? "現按中心為本名額由多至少排列。沒有中心為本名額的單位不會列出。"
    : service === "home"
      ? "現按家居為本名額由多至少排列。沒有家居為本名額的單位不會列出。"
      : "現按中心為本與家居為本名額相加，由多至少排列。空白的一類不計入，也不會因此剔除單位。兩類都空白則排在最後。"

  return (
    <div className="page page-voucher">
      <header className="mast mast-voucher">
        <div className="wrap mast-inner">
          <p className="mark">搵資源 · 非官方參考頁 · 不是申請渠道</p>
          <h1>搵社區券服務</h1>
          <p className="lede">按地區、服務類別及服務項目查看「長者社區照顧服務券計劃」認可服務單位。名額由多至少排列，可剔選後比較，並複製書面中文 WhatsApp 文字。</p>
          <SiteNav current="voucher" onNavigate={onNavigate} />
        </div>
      </header>

      <div className="wrap">
        <p className="disclaimer">{voucherMeta.disclaimer}</p>

        <form className="finder tool-finder" onSubmit={(event) => event.preventDefault()}>
          <fieldset className="step">
            <legend><span>1</span>哪個地區？</legend>
            <label className="field" htmlFor="voucher-district">
              <span className="sr-only">地區</span>
              <select
                id="voucher-district"
                value={district}
                onChange={(event) => {
                  setDistrict(event.target.value)
                  setCopied(false)
                }}
              >
                <option value="all">全部地區</option>
                {voucherMeta.districts.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </label>
            <p className="step-note">18 區名單表示單位服務該區，地址不一定在該區。同一單位可以出現在多於一個區。</p>
          </fieldset>

          <fieldset className="step">
            <legend><span>2</span>哪一類服務名額？</legend>
            <div className="choices tool-choices cols-3">
              {SERVICES.map((option) => (
                <label key={option.id} className={service === option.id ? "choice on" : "choice"}>
                  <input
                    type="radio"
                    name="voucher-service"
                    checked={service === option.id}
                    onChange={() => {
                      setService(option.id)
                      setCopied(false)
                    }}
                  />
                  <strong>{option.label}</strong>
                </label>
              ))}
            </div>
            <p className="step-note">{sortNote}名額相同時，保留該區名單原本的次序。括號內的附註會一併顯示，排序只用前面的數字。</p>
          </fieldset>

          <fieldset className="step">
            <legend><span>3</span>哪一項服務？</legend>
            <label className="field" htmlFor="voucher-item">
              <span className="sr-only">服務項目</span>
              <select
                id="voucher-item"
                value={serviceItem}
                onChange={(event) => {
                  setServiceItem(event.target.value)
                  setCopied(false)
                }}
              >
                <option value="all">全部</option>
                {SERVICE_ITEM_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.choices.map((choice) => (
                      <option key={choice.id} value={choice.id}>{choice.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <p className="step-note">每次只選一項，預設是全部。選了全部，不會因服務項目剔除單位。家居照顧和家居支援各有「在正常服務時間以外提供的家居為本服務」，只看所選那一組有沒有列出。</p>
          </fieldset>
        </form>

        <section id="voucher-results" className="tool-results" aria-live="polite">
          <div className="result-head">
            <h2>
              {districtLabel(district)} · {SERVICE_LABEL[service]}
              {serviceItem === "all" ? "" : ` · ${serviceItemLabel(serviceItem)}`}
              ：{matches.length} 項
            </h2>
            <p>剔選 1 至 3 項，就可以並排比較及複製 WhatsApp 文字。名額是服務名額，不是即時空缺。</p>
          </div>
          <p className="step-note">表格欄位較多，可以左右捲動。機構名稱會留在左邊。</p>
          <UnitTable
            rows={matches}
            selected={selected}
            onToggle={onToggle}
            caption={`${districtLabel(district)}的社區券認可服務單位`}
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
              <UnitTable rows={selectedRows} caption="已剔選的認可服務單位" />
            </div>
          ) : null}

          <form className="wa-panel" onSubmit={copyMessage}>
            <label className="field" htmlFor="voucher-wa-text">
              <span className="plain-label">WhatsApp 文字</span>
              <textarea
                id="voucher-wa-text"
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
        </section>

        <section className="sources">
          <h2>資料來源</h2>
          <p>{voucherMeta.about}名單頁修訂日期是 <time dateTime={voucherMeta.revisedOn}>{voucherMeta.revisedOn}</time>，本頁核對日期是 <time dateTime={voucherMeta.verifiedOn}>{voucherMeta.verifiedOn}</time>。</p>
          <ul className="source-list">
            <li>
              <a href={voucherMeta.sourcePage} target="_blank" rel="noreferrer">社會福利署：長者社區照顧服務券計劃認可服務單位資料</a>
            </li>
            {voucherMeta.districts.map((district) => (
              <li key={district.id}>
                <a href={district.pdfUrl} target="_blank" rel="noreferrer">{district.label}認可服務單位名單（PDF）</a>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <footer className="wrap foot">
        <p>搵社區券服務是搵資源裡的參考頁，不是社會福利署或任何機構的官方申請渠道，也不保證尚有空缺。</p>
      </footer>
    </div>
  )
}

function UnitTable({ rows, selected = [], onToggle, caption }: {
  rows: VoucherUnit[]
  selected?: string[]
  onToggle?: (id: string) => void
  caption: string
}) {
  const full = selected.length >= 3
  return (
    <div className="table-scroll voucher-table">
      <table className="compare">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">機構／單位</th>
            <th scope="col">地址</th>
            <th scope="col">中心為本名額</th>
            <th scope="col">家居為本名額</th>
            <th scope="col">服務項目</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((unit) => {
            const checked = selected.includes(unit.id)
            const lines = serviceLines(unit)
            return (
              <tr key={unit.id} className={checked ? "picked" : undefined}>
                <td className="org-cell">
                  {onToggle ? (
                    <label className="pick-label">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={full && !checked}
                        onChange={() => onToggle(unit.id)}
                      />
                      <strong>{unit.org}</strong>
                    </label>
                  ) : <strong>{unit.org}</strong>}
                  <small>{unit.name}</small>
                  <small>{districtLabel(unit.districtId)} · 名單第 {unit.no} 項</small>
                  <small>
                    {unit.phones.map((phone, index) => {
                      const href = telHref(phone)
                      return (
                        <span key={phone}>
                          {index > 0 ? " / " : ""}
                          {href ? <a href={href}>{phone}</a> : phone}
                        </span>
                      )
                    })}
                  </small>
                  {unit.infoUrl ? <a href={unit.infoUrl} target="_blank" rel="noreferrer">長者資訊網</a> : null}
                  {unit.infoUrl ? " " : null}
                  <a href={unit.pdfUrl} target="_blank" rel="noreferrer">該區名單</a>
                </td>
                <td>{unit.address}</td>
                <td className={unit.centreQuota ? undefined : "quota-blank"}>{formatQuota(unit.centreQuota)}</td>
                <td className={unit.homeQuota ? undefined : "quota-blank"}>{formatQuota(unit.homeQuota)}</td>
                <td>
                  {lines.length > 0 ? (
                    <ul className="svc-list">
                      {lines.map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  ) : "沒有列出"}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
