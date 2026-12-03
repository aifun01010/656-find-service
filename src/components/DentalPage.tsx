import { useEffect, useMemo, useRef, useState } from "react"
import type { FormEvent } from "react"
import { DentalMap } from "./DentalMap.tsx"
import type { DentalPoint } from "./DentalMap.tsx"
import { SiteNav } from "./SiteNav.tsx"
import { geocodePlace } from "../lib/geocode.ts"
import {
  AGE_OPTIONS,
  CLINIC_TYPE_LABEL,
  SUBSIDY_OPTIONS,
  TREATMENT_OPTIONS,
  buildWhatsApp,
  clinicTypesFromSelection,
  clinicsMatchingText,
  dentalClinics,
  dentalMeta,
  dentalPlaceMapNote,
  districtLabel,
  filterProgrammes,
  formatKm,
  mapClinicTypeLine,
  nearbyClinicIntro,
  nearestClinics,
  numberClinics,
  resolveDistrict,
  suggestDentalPlaces,
  syncCheckedClinicIds,
  toggleSelection,
  visibleSelection,
  whatsAppClinicOptions,
} from "../lib/dental.ts"
import type { AgeBand, DentalProgramme, SubsidyId, TreatmentId } from "../lib/dental.ts"

function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  const first = digits.slice(0, 8)
  return first.length === 8 ? `tel:+852${first}` : ""
}

function buildDentalView(input: {
  selectedKey: string
  hitKey: string
  originLat: number | null
  originLng: number | null
  originLabel: string
  matchedDistrictId: string
  query: string
}) {
  const selectedIds = input.selectedKey.length === 0 ? [] : input.selectedKey.split(",")
  const types = clinicTypesFromSelection(selectedIds).types
  const hits = input.hitKey.length === 0 ? [] : input.hitKey.split("\0")
  const here = input.originLat != null && input.originLng != null
    ? { lat: input.originLat, lng: input.originLng, label: input.originLabel }
    : null
  const listed = here
    ? nearestClinics(here, dentalClinics, { limit: 8, types })
    : dentalClinics
      .filter((clinic) => hits.includes(clinic.id) && types.includes(clinic.type) && clinic.lat != null && clinic.lng != null)
      .map((clinic) => ({ clinic, km: null as number | null }))
  const numbered = numberClinics(listed)
  const pinnedIds = new Set(numbered.map((row) => row.clinic.id))
  const addressOnly = dentalClinics.filter((clinic) => {
    if (!types.includes(clinic.type) || clinic.lat != null || pinnedIds.has(clinic.id)) return false
    if (hits.includes(clinic.id)) return true
    return input.matchedDistrictId !== "" && clinic.district === input.matchedDistrictId
  })
  const points: DentalPoint[] = []
  if (here) {
    points.push({
      id: "origin",
      kind: "user",
      lat: here.lat,
      lng: here.lng,
      title: input.query.trim() || "你輸入的地點",
      detail: here.label,
    })
  }
  for (const row of numbered) {
    if (row.clinic.lat == null || row.clinic.lng == null) continue
    points.push({
      id: row.clinic.id,
      kind: row.clinic.type,
      number: row.number,
      lat: row.clinic.lat,
      lng: row.clinic.lng,
      title: row.clinic.name,
      detail: row.km == null ? row.clinic.address : `${row.clinic.address}（${formatKm(row.km)}）`,
    })
  }
  return { numbered, addressOnly, points }
}

export default function DentalPage({ onNavigate }: { onNavigate: (to: string) => void }) {
  const [age, setAge] = useState<AgeBand | "">("")
  const [subsidy, setSubsidy] = useState<SubsidyId | "">("")
  const [treatment, setTreatment] = useState<TreatmentId | "">("")
  const [picked, setPicked] = useState<string[]>([])
  const [includeAddresses, setIncludeAddresses] = useState(false)
  const [checkedClinicIds, setCheckedClinicIds] = useState<string[]>([])
  const [knownOptionKey, setKnownOptionKey] = useState("")
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState("")
  const [query, setQuery] = useState("")
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [activeSuggest, setActiveSuggest] = useState(-1)
  const [placeError, setPlaceError] = useState("")
  const [geoStatus, setGeoStatus] = useState("")
  const [origin, setOrigin] = useState<{ lat: number, lng: number, label: string } | null>(null)
  const [matchedDistrictId, setMatchedDistrictId] = useState("")
  const [textHits, setTextHits] = useState<string[]>([])
  const wasReady = useRef(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const requestId = useRef(0)

  const ready = age !== "" && subsidy !== "" && treatment !== ""
  const needs = ready ? { age, subsidy, treatment } : null
  const matches = needs ? filterProgrammes(needs) : []
  const selected = visibleSelection(picked, matches.map((item) => item.id))
  const selectedRows = selected
    .map((id) => matches.find((item) => item.id === id))
    .filter((item): item is DentalProgramme => Boolean(item))
  const suggestions = useMemo(() => (query.trim().length >= 1 ? suggestDentalPlaces(query) : []), [query])
  const answered = [age, subsidy, treatment].filter(Boolean).length
  const programmeNames = selectedRows.map((item) => item.name)
  const mapSelection = clinicTypesFromSelection(selected)
  const typeLine = mapClinicTypeLine(selected, programmeNames)
  const { numbered, addressOnly, points } = useMemo(() => {
    const matchIds = age !== "" && subsidy !== "" && treatment !== ""
      ? filterProgrammes({ age, subsidy, treatment }).map((item) => item.id)
      : []
    return buildDentalView({
      selectedKey: visibleSelection(picked, matchIds).join(","),
      hitKey: textHits.join("\0"),
      originLat: origin?.lat ?? null,
      originLng: origin?.lng ?? null,
      originLabel: origin?.label ?? "",
      matchedDistrictId,
      query,
    })
  }, [age, subsidy, treatment, picked, textHits, origin, matchedDistrictId, query])
  const waOptions = whatsAppClinicOptions({
    programmeIds: selected,
    listed: numbered,
    origin,
  })
  const optionIds = waOptions.map((row) => row.clinic.id)
  const optionKey = optionIds.join("\0")
  const knownIds = knownOptionKey === "" ? [] : knownOptionKey.split("\0")
  const activeChecked = optionKey === knownOptionKey
    ? checkedClinicIds.filter((id) => optionIds.includes(id))
    : syncCheckedClinicIds(checkedClinicIds, optionIds, knownIds)
  if (optionKey !== knownOptionKey) {
    setKnownOptionKey(optionKey)
    setCheckedClinicIds(activeChecked)
  }
  const copyClinics = waOptions.filter((row) => activeChecked.includes(row.clinic.id))
  const message = needs && selectedRows.length > 0
    ? buildWhatsApp({ needs, programmes: selectedRows, includeAddresses, origin, copyClinics })
    : ""

  const mapNote = dentalPlaceMapNote({
    hasOrigin: origin != null,
    listedCount: numbered.length,
    unpinnedCount: addressOnly.length,
    status: geoStatus,
    selectedIds: selected,
    programmeNames,
  })

  useEffect(() => {
    document.title = "搵牙科服務｜搵資源"
    return () => {
      document.title = "搵服務｜搵資源"
    }
  }, [])

  useEffect(() => {
    if (ready && !wasReady.current) {
      document.getElementById("dental-results")?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
    wasReady.current = ready
  }, [ready])

  function onToggle(id: string) {
    const next = toggleSelection(selected, id)
    setPicked(next.selected)
    setCopied(false)
    setCopyError("")
  }

  function toggleClinic(id: string) {
    const base = optionKey === knownOptionKey
      ? checkedClinicIds.filter((item) => optionIds.includes(item))
      : activeChecked
    setCheckedClinicIds(base.includes(id) ? base.filter((item) => item !== id) : [...base, id])
    setCopied(false)
    setCopyError("")
  }

  function resetAnswers() {
    setAge("")
    setSubsidy("")
    setTreatment("")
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

  async function findClinics(nextQuery: string) {
    const trimmed = nextQuery.trim()
    if (!trimmed) {
      setPlaceError("請輸入地區、屋苑或地址。")
      setOrigin(null)
      setMatchedDistrictId("")
      setTextHits([])
      return
    }
    setPlaceError("")
    const district = resolveDistrict(trimmed)
    const current = ++requestId.current
    if (district?.lat != null && district.lng != null) {
      setOrigin({ lat: district.lat, lng: district.lng, label: district.label })
      setMatchedDistrictId(district.id)
      setTextHits([])
      setGeoStatus("")
      return
    }
    const named = dentalClinics.find((clinic) => clinic.name === trimmed && clinic.lat != null && clinic.lng != null)
    if (named && named.lat != null && named.lng != null) {
      setOrigin({ lat: named.lat, lng: named.lng, label: named.address })
      setMatchedDistrictId(named.district)
      setTextHits([])
      setGeoStatus("已用這間診所的預先座標作為地點。")
      return
    }
    setGeoStatus("正在用 OpenStreetMap Nominatim 為這個地名定位…")
    const hit = await geocodePlace(trimmed)
    if (requestId.current !== current) return
    if (hit) {
      setOrigin({ lat: hit.lat, lng: hit.lng, label: hit.label })
      setMatchedDistrictId("")
      setTextHits([])
      setGeoStatus("")
      return
    }
    const matched = clinicsMatchingText(trimmed)
    setOrigin(null)
    setMatchedDistrictId("")
    setTextHits(matched.map((clinic) => clinic.id))
    setGeoStatus(matched.length
      ? "公開地圖未定位到這個地名。下面列出名稱或地址對上的診所，請以地址為準。"
      : "公開地圖未定位到這個地名，名單內亦沒有對上的診所。請改用地區名稱，或直接查看官方名單。")
  }

  function onFind(event: FormEvent) {
    event.preventDefault()
    setShowSuggestions(false)
    void findClinics(query)
  }

  return (
    <div className="page page-dental">
      <header className="mast mast-dental">
        <div className="wrap mast-inner">
          <p className="mark">搵資源 · CP 參考工具 · 不是官方申請渠道</p>
          <h1>搵牙科服務</h1>
          <p className="lede">按年齡、現有資助或減免，以及治療類別比較牙科計劃。亦可輸入地區、屋苑或地址，查看附近診所。</p>
          <SiteNav current="dental" onNavigate={onNavigate} />
        </div>
      </header>

      <div className="wrap">
        <p className="disclaimer">{dentalMeta.disclaimer}</p>

        <form className="finder tool-finder" onSubmit={(event) => event.preventDefault()}>
          <div className="tool-head">
            <p>已答 {answered}／3。三項都選好就會列出比較表。</p>
            <button type="button" className="text-button" onClick={resetAnswers}>重新回答</button>
          </div>
          <ChoiceRow legend="年齡屬於哪一組？" name="age" value={age} options={AGE_OPTIONS} onChange={setAge} step="1" />
          <fieldset className="step">
            <legend><span>2</span>現時有哪一項身分？</legend>
            <label className="field" htmlFor="dental-subsidy">
              <span className="sr-only">資助或減免身分</span>
              <select
                id="dental-subsidy"
                value={subsidy}
                onChange={(event) => {
                  setSubsidy(event.target.value as SubsidyId | "")
                  setCopied(false)
                }}
              >
                <option value="">請選擇</option>
                {SUBSIDY_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <p className="step-note">若同時有多於一項，請選與今次治療最相關的一項，再對照表格內的資格。社區照顧服務券只有第二級共同付款列在有關計劃的資格內。</p>
          </fieldset>
          <ChoiceRow legend="想了解哪類治療？" name="treatment" value={treatment} options={TREATMENT_OPTIONS} onChange={setTreatment} step="3" />
        </form>

        <section id="dental-results" className="tool-results" aria-live="polite">
          {!needs ? (
            <div className="intro">
              <h2>答完上面 3 項再比較</h2>
              <p>比較表會列出資格、服務範圍、行政費或共付額，以及官方渠道。最多可剔選 3 項。</p>
            </div>
          ) : matches.length === 0 ? (
            <div className="empty">
              <h2>沒有同時符合的計劃</h2>
              <p>可以改年齡、身分或治療類別。</p>
            </div>
          ) : (
            <>
              <div className="result-head">
                <h2>可對照的計劃：{matches.length} 項</h2>
                <p>剔選 1 至 3 項，就可以並排比較及複製 WhatsApp 文字。費用不是報價，名額亦未核實。</p>
              </div>
              <p className="step-note">表格欄位較多，可以左右捲動。計劃名稱會留在左邊。</p>
              <ProgrammeTable rows={matches} selected={selected} onToggle={onToggle} caption="符合所選條件的牙科計劃" />
              <p className="step-note" role="status">
                {selected.length >= 3
                  ? "已選 3 項，這是比較上限。取消一項就可以改選。"
                  : selected.length === 0
                    ? "請剔選 1 至 3 項。"
                    : `已選 ${selected.length} 項。`}
              </p>
              {selectedRows.length >= 2 ? (
                <div className="picked-compare">
                  <h2>已剔選比較</h2>
                  <ProgrammeTable rows={selectedRows} caption="已剔選的牙科計劃" />
                </div>
              ) : null}
            </>
          )}
        </section>

        <form className="finder" onSubmit={onFind}>
          <div className="field suggest-field">
            <label htmlFor="dental-place"><span>1</span>地區、屋苑或地址</label>
            <input
              id="dental-place"
              name="place"
              value={query}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showSuggestions && suggestions.length > 0}
              aria-controls="dental-suggestions"
              aria-activedescendant={activeSuggest >= 0 ? `dental-option-${activeSuggest}` : undefined}
              autoComplete="off"
              placeholder="例如沙田、瀝源邨，或一條街道"
              onChange={(event) => {
                setQuery(event.target.value)
                setShowSuggestions(true)
                setActiveSuggest(-1)
              }}
              onFocus={() => setShowSuggestions(true)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setShowSuggestions(false)
                  setActiveSuggest(-1)
                  return
                }
                if (!showSuggestions || suggestions.length === 0) return
                if (event.key === "ArrowDown") {
                  event.preventDefault()
                  setActiveSuggest((index) => (index + 1) % suggestions.length)
                } else if (event.key === "ArrowUp") {
                  event.preventDefault()
                  setActiveSuggest((index) => (index <= 0 ? suggestions.length - 1 : index - 1))
                } else if (event.key === "Enter" && activeSuggest >= 0) {
                  event.preventDefault()
                  const place = suggestions[activeSuggest]
                  if (!place) return
                  setQuery(place.label)
                  setShowSuggestions(false)
                  setActiveSuggest(-1)
                }
              }}
            />
            {showSuggestions && suggestions.length > 0 ? (
              <ul id="dental-suggestions" className="suggestions" role="listbox" aria-label="地名建議">
                {suggestions.map((place, index) => (
                  <li key={`${place.kind}-${place.id}`} role="presentation">
                    <button
                      id={`dental-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeSuggest}
                      className={index === activeSuggest ? "active" : undefined}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setQuery(place.label)
                        setShowSuggestions(false)
                        setActiveSuggest(-1)
                      }}
                    >
                      <strong>{place.label}</strong>
                      <small>{place.kind === "district" ? "地區" : "診所"}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="step-note" role="status">{typeLine}</p>
          {placeError ? <p className="form-error" role="alert">{placeError}</p> : null}
          <div className="actions">
            <button type="submit" className="search">查找附近診所</button>
          </div>
        </form>

        <div className="layout">
          <section className="results" aria-live="polite">
            {numbered.length === 0 && addressOnly.length === 0 ? (
              <div className="intro">
                <h2>附近診所</h2>
                <p>{nearbyClinicIntro(selected, programmeNames)}</p>
              </div>
            ) : (
              <ol className="cards">
                {numbered.map((row) => {
                  const phoneLink = telHref(row.clinic.phone)
                  return (
                    <li key={row.clinic.id} className={`card type-${row.clinic.type}`}>
                      <p className="kicker">{CLINIC_TYPE_LABEL[row.clinic.type]} · {districtLabel(row.clinic.district)}{row.km != null ? ` · ${formatKm(row.km)}` : ""}</p>
                      <h3><span className="clinic-index">{row.number}</span>{row.clinic.name}</h3>
                      {row.clinic.org ? <p className="operator">{row.clinic.org}</p> : null}
                      <dl>
                        <div><dt>地址</dt><dd>{row.clinic.address}</dd></div>
                        <div><dt>電話</dt><dd>{phoneLink ? <a href={phoneLink}>{row.clinic.phone}</a> : row.clinic.phone || "名單未有電話"}</dd></div>
                        {row.clinic.hours ? <div><dt>時間</dt><dd>{row.clinic.hours}</dd></div> : null}
                      </dl>
                      <p className="links">
                        <a href={row.clinic.sourceUrl} target="_blank" rel="noreferrer">官方名單</a>
                      </p>
                    </li>
                  )
                })}
                {addressOnly.map((clinic) => (
                  <li key={clinic.id} className={`card type-${clinic.type}`}>
                    <p className="kicker">{CLINIC_TYPE_LABEL[clinic.type]} · 未有地圖座標</p>
                    <h3>{clinic.name}</h3>
                    <dl>
                      <div><dt>地址</dt><dd>{clinic.address}</dd></div>
                      <div><dt>電話</dt><dd>{clinic.phone || "名單未有電話"}</dd></div>
                    </dl>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <div className="map-column">
            <DentalMap points={points} note={mapNote} shownTypes={mapSelection.types} />
            <p className="privacy">
              診所使用預先查核的座標。只有你輸入的地名不在地區座標內時，瀏覽器才把該地名送到 OpenStreetMap Nominatim，不會送到本網站的伺服器。定位失敗就只顯示對上的地址。
            </p>
          </div>
        </div>

        {needs && matches.length > 0 ? (
          <form className="wa-panel" onSubmit={copyMessage}>
            <fieldset className="step">
              <legend>複製時是否附上診所地址？</legend>
              <div className="choices tool-choices cols-2">
                <label className={!includeAddresses ? "choice on" : "choice"}>
                  <input type="radio" name="addresses" checked={!includeAddresses} onChange={() => { setIncludeAddresses(false); setCopied(false) }} />
                  <strong>不附上診所地址</strong>
                </label>
                <label className={includeAddresses ? "choice on" : "choice"}>
                  <input type="radio" name="addresses" checked={includeAddresses} onChange={() => { setIncludeAddresses(true); setCopied(false) }} />
                  <strong>附上診所地址</strong>
                </label>
              </div>
              <p className="step-note">選擇「附上診所地址」時，只寫入下面已剔選的診所。未輸入地點時，社區牙科支援計劃及牙科街症不會有地址。賽馬會健腔護齒計劃若已剔選該計劃，可以決定是否寫上大角咀那一間。</p>
            </fieldset>
            <fieldset className="step">
              <legend>WhatsApp 文字包含哪些診所</legend>
              {waOptions.length === 0 ? (
                <p className="step-note">未有可附的診所。</p>
              ) : (
                <>
                  <p className="step-note">號碼與地圖及名單相同。預設全部包含。取消後就不會寫入該診所的名稱或地址。</p>
                  <div className="choices clinic-picks">
                    {waOptions.map((row) => {
                      const on = activeChecked.includes(row.clinic.id)
                      return (
                        <label key={row.clinic.id} className={on ? "choice on" : "choice"}>
                          <input type="checkbox" checked={on} onChange={() => toggleClinic(row.clinic.id)} />
                          <strong>
                            {row.number != null ? `${row.number}. ` : ""}
                            {CLINIC_TYPE_LABEL[row.clinic.type]}｜{row.clinic.name}
                          </strong>
                          <small>
                            {row.clinic.address}
                            {row.km != null ? ` · ${formatKm(row.km)}` : ""}
                            {row.number == null ? " · 全港只有這一間" : ""}
                          </small>
                        </label>
                      )
                    })}
                  </div>
                </>
              )}
            </fieldset>
            <label className="field" htmlFor="dental-wa-text">
              <span className="plain-label">WhatsApp 文字</span>
              <textarea
                id="dental-wa-text"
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
        ) : null}

        <section className="sources">
          <h2>資料來源</h2>
          <p>{dentalMeta.about}</p>
          <p>{dentalMeta.coverageNote}</p>
          <ul className="source-list">
            {dentalMeta.sources.map((source) => (
              <li key={source.id}>
                <a href={source.href} target="_blank" rel="noreferrer">{source.title}</a>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <footer className="wrap foot">
        <p>搵牙科服務是搵資源裡的參考頁，不是社會福利署、衞生署、醫院管理局或任何機構的官方申請渠道，也不保證尚餘名額或最終收費。</p>
      </footer>
    </div>
  )
}

function ChoiceRow<T extends string>({ legend, name, value, options, onChange, step }: {
  legend: string
  name: string
  value: T | ""
  options: { id: T, label: string }[]
  onChange: (id: T) => void
  step: string
}) {
  return (
    <fieldset className="step">
      <legend><span>{step}</span>{legend}</legend>
      <div className={`choices tool-choices cols-${Math.min(options.length, 4)}`}>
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

function ProgrammeTable({ rows, selected = [], onToggle, caption }: {
  rows: DentalProgramme[]
  selected?: string[]
  onToggle?: (id: string) => void
  caption: string
}) {
  const full = selected.length >= 3
  return (
    <div className="table-scroll dental-table">
      <table className="compare">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">計劃</th>
            <th scope="col">資格</th>
            <th scope="col">服務範圍</th>
            <th scope="col">行政費或共付額</th>
            <th scope="col">官方渠道</th>
            <th scope="col" className="scroll-spacer" aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => {
            const checked = selected.includes(item.id)
            const url = item.urls.find((href) => href.trim().length > 0)
            return (
              <tr key={item.id} className={checked ? "picked" : undefined}>
                <td className="org-cell">
                  {onToggle ? (
                    <label className="pick-label">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={full && !checked}
                        onChange={() => onToggle(item.id)}
                      />
                      <strong>{item.name}</strong>
                    </label>
                  ) : <strong>{item.name}</strong>}
                  <small>{item.org}{item.fit === "check" ? " · 請再核對" : ""}</small>
                  {url ? <a href={url} target="_blank" rel="noreferrer">官方資料</a> : null}
                </td>
                <td>{item.eligibility}</td>
                <td>{item.scope}</td>
                <td>{item.fees}<small>（核對 <time dateTime={item.verifiedOn}>{item.verifiedOn}</time>）</small></td>
                <td>{item.howTo}</td>
                <td className="scroll-spacer" aria-hidden="true" />
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
