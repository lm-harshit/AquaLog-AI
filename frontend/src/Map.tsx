import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import L from 'leaflet'
import { MarkerClusterGroup } from 'leaflet.markercluster'
import { HeatLayer } from 'leaflet.heat'
import {
  MapContainer,
  TileLayer,
  Polygon,
  Marker,
  Popup,
  useMap,
  useMapEvents,
  ImageOverlay,
  CircleMarker,
} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import { LocateFixed, Expand, Plus, Navigation, X, Layers } from 'lucide-react'
import {
  conditions,
  defaults,
  finished,
  kinds,
  km,
  type Asset,
  type XY,
  type Issue,
} from '../../shared/domain'
import {
  active,
  Badge,
  Button,
  directions,
  format,
  Options,
  Panel,
  Photos,
  Title,
  toast,
  useData,
} from './core'
export const colors = ['#869399', '#159865', '#e79817', '#dc5050']
const ll = (p: XY): L.LatLngTuple => [p[1], p[0]]
const pin = (color: string, large = false) =>
  L.divIcon({
    className: 'pin',
    html:
      '<svg width="100%" height="100%" viewBox="0 0 36 44"><path d="M18 42C16 40 2 27 2 18a16 16 0 1 1 32 0c0 9-14 22-16 24Z" fill="' +
      color +
      '" stroke="white" stroke-width="3"/><circle cx="18" cy="18" r="6" fill="white"/></svg>',
    iconSize: large ? [39, 47] : [28, 35],
    iconAnchor: large ? [20, 46] : [14, 34],
  })
function Controller({ pick, point }: { pick?: (xy: XY) => void; point?: XY }) {
  const map = useMapEvents({ click: (e) => pick?.([e.latlng.lng, e.latlng.lat]) })
  useEffect(() => {
    if (point) map.panTo(ll(point))
  }, [point, map])
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}
function textLabel(text: string) {
  const label = document.createElement('span')
  label.textContent = text
  return label
}
function Cluster({
  assets,
  select,
  risk,
  heat,
}: {
  assets: Asset[]
  select: (a: Asset) => void
  risk: boolean
  heat: boolean
}) {
  const map = useMap()
  useEffect(() => {
    const group = new MarkerClusterGroup({
      maxClusterRadius: 32,
      showCoverageOnHover: false,
      iconCreateFunction: (c) =>
        L.divIcon({ className: 'cluster', html: String(c.getChildCount()), iconSize: [35, 35] }),
    })
    const layer = group as unknown as L.Layer
    assets.forEach((a) =>
      group.addLayer(
        L.marker(ll(a.location.coordinates), {
          title: a.name,
          icon: pin(
            risk
              ? colors[[1, 2, 2, 3][Math.min(3, Math.floor(a.risk.score / 25))]]
              : colors[conditions.indexOf(a.health)],
          ),
        })
          .bindTooltip(textLabel(a.code + ' · ' + a.name))
          .on('click', () => select(a)),
      ),
    )
    const gradient = heat
      ? (new HeatLayer(
          assets.map(
            (a) =>
              [a.location.coordinates[1], a.location.coordinates[0], a.risk.score / 100] as [
                number,
                number,
                number,
              ],
          ),
          { radius: 40, blur: 30, maxZoom: 17 },
        ) as unknown as L.Layer)
      : null
    if (gradient) map.addLayer(gradient)
    map.addLayer(layer)
    return () => {
      map.removeLayer(layer)
      if (gradient) map.removeLayer(gradient)
    }
  }, [assets, select, map, risk, heat])
  return null
}
export function gps(fn: (p: XY) => void) {
  if (!navigator.geolocation) return toast('Location unavailable')
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) => {
      fn([c.longitude, c.latitude])
      toast('GPS accuracy ±' + Math.round(c.accuracy) + ' m')
    },
    () => toast('GPS unavailable. Select the location on the map.'),
    { enableHighAccuracy: true, timeout: 10000 },
  )
}
export function Campus({
  assets = [],
  config = defaults,
  select = () => {},
  issues = [],
  point,
  pick,
  hero = false,
  heat = false,
  risk = false,
  boundary = false,
  focus,
}: {
  assets?: Asset[]
  config?: typeof defaults
  select?: (a: Asset) => void
  issues?: Issue[]
  point?: XY
  pick?: (xy: XY) => void
  hero?: boolean
  heat?: boolean
  risk?: boolean
  boundary?: boolean
  focus?: XY
}) {
  const [failed, error] = useState(false),
    [full, toggle] = useState(false),
    [street, change] = useState(!hero)
  const [x, y] = config.center
  return (
    <div className={'mapframe ' + (full ? 'full' : '')}>
      <MapContainer
        center={ll(point ?? config.center)}
        zoom={hero ? 17 : config.zoom}
        minZoom={hero && !street ? 16 : 4}
        maxZoom={20}
        zoomControl={!hero}
        scrollWheelZoom={!hero}
        attributionControl={true}
      >
        <Controller pick={pick} point={point ?? focus} />
        {street ? (
          <TileLayer
            eventHandlers={{ tileerror: () => error(true) }}
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            maxNativeZoom={19}
            maxZoom={20}
          />
        ) : (
          <ImageOverlay
            url="/campus.svg"
            bounds={[
              [y - 0.00365, x - 0.0036],
              [y + 0.00305, x + 0.0054],
            ]}
          />
        )}
        {boundary && (
          <Polygon
            positions={config.boundary.map(ll)}
            pathOptions={{ weight: 2, dashArray: '7 7', color: '#097766', fillOpacity: 0.035 }}
          />
        )}
        {hero ? (
          assets
            .filter((_, i) => [0, 1, 4, 9, 12, 15, 18, 20, 23, 27, 29].includes(i) || assets.length < 10)
            .map((a) => (
              <Marker
                key={a.code}
                title={a.name}
                position={ll(a.location.coordinates)}
                icon={pin(colors[conditions.indexOf(a.health)], true)}
                eventHandlers={{ click: () => select(a) }}
              />
            ))
        ) : (
          <Cluster assets={assets} select={select} heat={heat} risk={risk} />
        )}
        {issues
          .filter((i) => !finished(i.status))
          .map((i) => (
            <CircleMarker key={i.code} center={ll(i.location.coordinates)} radius={10} color="#d95635">
              <Popup>
                <Link to={'/issues/' + i.code}>
                  {i.code} · {i.category}
                </Link>
              </Popup>
            </CircleMarker>
          ))}
        {focus && <CircleMarker center={ll(focus)} radius={8} color="#1777db" />}
        {point && (
          <Marker
            icon={pin('#1253bb', true)}
            position={ll(point)}
            draggable={!!pick}
            eventHandlers={{
              dragend: (e) => {
                const p = e.target.getLatLng()
                pick?.([p.lng, p.lat])
              },
            }}
          />
        )}
      </MapContainer>
      <div className="maptools">
        {hero && (
          <button type="button" title="Switch map layer" onClick={() => change(!street)}>
            <Layers />
          </button>
        )}
        {pick && (
          <button type="button" title="My location" onClick={() => gps(pick)}>
            <LocateFixed />
          </button>
        )}
        <button type="button" title="Toggle full screen" onClick={() => toggle(!full)}>
          {full ? <X /> : <Expand />}
        </button>
      </div>
      {failed && street && (
        <small className="mapfail">Tiles unavailable · use coordinates or list</small>
      )}
      {hero && !street && <span className="mapnote">Illustrative map</span>}
    </div>
  )
}
export function MapPage() {
  const d = useData(),
    nav = useNavigate()
  const [q, search] = useState(''),
    [kind, type] = useState(''),
    [health, status] = useState(''),
    [zone, area] = useState(''),
    [layer, set] = useState('Condition'),
    [chosen, choose] = useState<Asset>(),
    [me, locate] = useState<XY>(),
    [boundary, outline] = useState(false),
    [issues, complaints] = useState(true)
  const assets = active(d).filter(
    (a) =>
      (!kind || a.kind === kind) &&
      (!health || a.health === health) &&
      (!zone || a.zone === zone) &&
      (a.code + ' ' + a.name).toLowerCase().includes(q.toLowerCase()),
  )
  const a = chosen && assets.find((x) => x.code === chosen.code)
  return (
    <>
      <Title title="Campus map" sub="BMSIT&M · Bengaluru">
        <Button variant="outline" onClick={() => gps(locate)}>
          <LocateFixed />
          My location
        </Button>
        {d.user.role === 'ADMIN' && (
          <Button onClick={() => nav('/assets/new')}>
            <Plus />
            Add asset
          </Button>
        )}
      </Title>
      <div className="filters">
        <input placeholder="Name or ID" value={q} onChange={(e) => search(e.target.value)} />
        <select onChange={(e) => type(e.target.value)}>
          <option value="">All types</option>
          <Options items={kinds} />
        </select>
        <select onChange={(e) => status(e.target.value)}>
          <option value="">All conditions</option>
          <Options items={conditions} />
        </select>
        <select onChange={(e) => area(e.target.value)}>
          <option value="">All zones</option>
          <Options items={[...new Set(active(d).map((a) => a.zone))]} />
        </select>
        <select onChange={(e) => set(e.target.value)}>
          <Options items={['Condition', 'Risk', 'Heatmap']} />
        </select>
        <label>
          <input type="checkbox" checked={boundary} onChange={() => outline(!boundary)} />
          Approx. boundary
        </label>
        <label>
          <input type="checkbox" checked={issues} onChange={() => complaints(!issues)} />
          Active reports
        </label>
      </div>
      <div className="maplayout">
        <div>
          <Campus
            config={d.config}
            focus={me}
            assets={assets}
            select={choose}
            heat={layer === 'Heatmap'}
            risk={layer === 'Risk'}
            boundary={boundary}
            issues={issues ? d.issues : []}
          />
          <div className="row mt-3">
            {(layer === 'Risk' ? ['Low', 'Moderate', 'High', 'Critical'] : conditions).map((s) => (
              <Badge key={s} value={s} />
            ))}
          </div>
        </div>
        {a ? (
          <Panel
            title={a.code}
            action={
              <button onClick={() => choose(undefined)} aria-label="Close">
                <X />
              </button>
            }
          >
            <div className="stack">
              <h2>{a.name}</h2>
              <Badge value={a.health} />
              <p>
                {a.kind} · {a.zone}
              </p>
              <p>{a.location.coordinates.map((n) => n.toFixed(6)).join(', ')}</p>
              <Photos
                ids={[
                  ...a.photos,
                  ...d.inspections
                    .filter((i) => i.asset === a.code)
                    .flatMap((i) => i.photos)
                    .slice(0, 1),
                ].slice(-1)}
              />
              <p>
                Risk {a.risk.score}/100 · {a.pending} open
              </p>
              <p>
                {a.staffName || 'Unassigned'} · Last visited {format(a.last)}
              </p>
              {d.inspections
                .filter((i) => i.asset === a.code)
                .slice(0, 3)
                .map((i) => (
                  <small key={i.at}>
                    {format(i.at)} · {i.condition}
                  </small>
                ))}
              <a href={directions(a.location.coordinates)} target="_blank" rel="noreferrer">
                <Navigation /> Directions{' '}
                {me && Math.round(km(me, a.location.coordinates) * 1000) + ' m'}
              </a>
              <Button asChild>
                <Link to={'/assets/' + a.code}>View full details</Link>
              </Button>
              {d.user.role !== 'MAINTENANCE' && (
                <Link to={'/report?asset=' + a.code}>Report an issue</Link>
              )}
            </div>
          </Panel>
        ) : (
          <Panel title={assets.length + ' assets'} className="scrollList">
            {assets.map((a) => (
              <button className="list" key={a.code} onClick={() => choose(a)}>
                <strong>{a.code}</strong> {a.name}
                <Badge value={a.health} />
              </button>
            ))}
          </Panel>
        )}
      </div>
    </>
  )
}
