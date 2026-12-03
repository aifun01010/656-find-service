import { useEffect, useRef } from "react"
import L from "leaflet"
import { CLINIC_TYPE_LABEL, clinicPinLabel, spreadCloseCoordinates } from "../lib/dental.ts"
import type { ClinicType } from "../lib/dental.ts"

export type DentalPoint = {
  id: string
  lat: number
  lng: number
  title: string
  detail: string
  kind: "user" | ClinicType
  number?: number
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
    return map[character] ?? character
  })
}

export function DentalMap({ points, note, shownTypes }: {
  points: DentalPoint[]
  note: string
  shownTypes: readonly ClinicType[]
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    const element = containerRef.current
    if (!element || mapRef.current) return
    const map = L.map(element, { scrollWheelZoom: false, zoomControl: true })
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者',
    }).addTo(map)
    layerRef.current = L.layerGroup().addTo(map)
    map.setView([22.35, 114.15], 11)
    mapRef.current = map
    const timer = window.setTimeout(() => map.invalidateSize(), 180)
    return () => {
      window.clearTimeout(timer)
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const visible = spreadCloseCoordinates(points)
    for (const point of visible) {
      const label = clinicPinLabel(point)
      const title = point.kind === "user" || point.number == null ? point.title : `${point.number}. ${point.title}`
      const icon = L.divIcon({
        className: "pin",
        html: `<span class="pin-dot ${point.kind}">${escapeHtml(label)}</span>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -16],
      })
      L.marker([point.lat, point.lng], { icon, title })
        .bindPopup(`<strong>${escapeHtml(title)}</strong><br/>${escapeHtml(point.detail)}`)
        .addTo(layer)
    }
    if (visible.length === 1) {
      const only = visible[0]
      if (only) map.setView([only.lat, only.lng], 16)
    } else if (visible.length > 1) {
      map.fitBounds(L.latLngBounds(visible.map((point) => [point.lat, point.lng])), { padding: [32, 32], maxZoom: 16 })
    } else {
      map.setView([22.35, 114.15], 11)
    }
    map.invalidateSize()
  }, [points])

  return (
    <section className="map-panel" aria-label="牙科診所地圖">
      <div className="map-head">
        <h2>地圖</h2>
        <p>{note}</p>
      </div>
      <div ref={containerRef} className="map-canvas" />
      <div className="legend dental-legend">
        <span><i className="swatch user" />你輸入的地點</span>
        {shownTypes.map((type) => (
          <span key={type}><i className={`swatch ${type}`} />{CLINIC_TYPE_LABEL[type]}</span>
        ))}
      </div>
      <ul className="pin-list">
        {points.length === 0 ? <li>未有標記。</li> : points.map((point) => (
          <li key={point.id}>
            <strong>
              {point.kind === "user"
                ? `地點 · ${point.title}`
                : `${point.number}. ${CLINIC_TYPE_LABEL[point.kind]} · ${point.title}`}
            </strong>
            <span>{point.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
