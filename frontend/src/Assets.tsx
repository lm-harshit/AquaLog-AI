import {GuidanceBox} from './AI'
import { useState, useEffect } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Plus, Grid2X2, Table2, Download } from 'lucide-react'
import { kinds, conditions, dateKey, day, type Asset } from '../../shared/domain'
import {
  Badge,
  Panel,
  Title,
  Upload,
  Photos,
  Options,
  Button,
  active,
  api,
  attempt,
  directions,
  format,
  invalidate,
  jobs,
  sendJob,
  station,
  submit,
  toast,
  upload,
  useData,
  Empty,
} from './core'
import { Picker } from './Report'
import { csv, labels } from './export'
export function Assets() {
  const d = useData(),
    admin = d.user.role === 'ADMIN',
    [params] = useSearchParams()
  const [search, q] = useState(params.get('q') || ''),
    [status, set] = useState(params.get('status') || ''),
    [kind, k] = useState(params.get('kind') || ''),
    [sort, s] = useState('ID'),
    [grid, g] = useState(false),
    [archive, toggle] = useState(false),
    [page, p] = useState(0)
  const rows = d.assets
    .filter(
      (a) =>
        a.archived === archive &&
        (!kind || kind === a.kind) &&
        (!status || a.health === status) &&
        (a.name + a.code + a.zone).toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'Risk'
        ? b.risk.score - a.risk.score
        : sort === 'Inspection'
          ? a.next.localeCompare(b.next)
          : sort === 'Name'
            ? a.name.localeCompare(b.name)
            : a.code.localeCompare(b.code),
    )
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1))
  return (
    <>
      <Title title="Asset inventory" sub={rows.length + ' records'}>
        {admin && (
          <>
            <Button
              variant="outline"
              disabled={!rows.length}
              onClick={() => labels(rows, d.base, d.demo)}
            >
              QR labels
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                csv(d.demo ? 'Demo assets' : 'Assets', [
                  ['Code', 'Name', 'Type', 'Zone', 'Status', 'Risk', 'Longitude', 'Latitude'],
                  ...rows.map((a) => [
                    a.code,
                    a.name,
                    a.kind,
                    a.zone,
                    a.health,
                    String(a.risk.score),
                    ...a.location.coordinates.map(String),
                  ]),
                ])
              }
            >
              <Download />
              CSV
            </Button>
            <Button asChild>
              <Link to="/assets/new">
                <Plus />
                Add asset
              </Link>
            </Button>
          </>
        )}
      </Title>
      <div className="filters">
        <input placeholder="Search assets" value={search} onChange={(e) => q(e.target.value)} />
        <select value={status} onChange={(e) => set(e.target.value)}>
          <option value="">All conditions</option>
          <Options items={conditions} />
        </select>
        <select value={kind} onChange={(e) => k(e.target.value)}>
          <option value="">All types</option>
          <Options items={kinds} />
        </select>
        <select aria-label="Sort" onChange={(e) => s(e.target.value)}>
          <Options items={['ID', 'Name', 'Risk', 'Inspection']} />
        </select>
        {admin && (
          <label>
            <input type="checkbox" onChange={() => toggle(!archive)} />
            Archived
          </label>
        )}
        <Button variant="outline" onClick={() => g(!grid)}>
          {grid ? <Table2 /> : <Grid2X2 />}
          {grid ? 'Table' : 'Grid'}
        </Button>
      </div>
      <div className={grid ? 'three' : 'panel'}>
        {!rows.length && <Empty />}
        {rows.slice(current * 12, current * 12 + 12).map((a) => (
          <Link key={a.code} to={'/assets/' + a.code} className={grid ? 'panel stack' : 'dataRow'}>
            <strong>{a.code}</strong>
            <b>{a.name}</b>
            <Badge value={a.health} />
            <span>Risk {a.risk.score}</span>
            <small>Due {format(a.next)}</small>
          </Link>
        ))}
      </div>
      <div className="between mt-4">
        <Button variant="outline" disabled={!current} onClick={() => p(current - 1)}>
          Previous
        </Button>
        Page {current + 1}
        <Button
          variant="outline"
          disabled={(current + 1) * 12 >= rows.length}
          onClick={() => p(current + 1)}
        >
          Next
        </Button>
      </div>
    </>
  )
}
export function AssetForm() {
  const d = useData(),
    { id } = useParams(),
    a = station(d, id),
    nav = useNavigate()
  const [xy, move] = useState(a?.location.coordinates ?? d.config.center),
    [files, set] = useState<File[]>([]),
    [kept, keep] = useState(a?.photos || [])
  return (
    <div className="narrow">
      <Title title={a ? 'Edit asset' : 'New asset'} />
      <form
        className="panel stack"
        onSubmit={submit(async (v) => {
          const code = v.code.toUpperCase()
          await api(
            'assets/' + code,
            {
              ...v,
              code,
              version: a?.version,
              frequency: Number(v.frequency),
              coordinates: xy,
              photos: [...kept, ...(await upload(files))],
            },
            'PUT',
          )
          nav('/assets/' + code)
        })}
      >
        <div className="two">
          <label>
            Asset ID
            <input
              name="code"
              required
              pattern="[A-Za-z0-9\-]{2,32}"
              defaultValue={a?.code}
              readOnly={!!a}
            />
          </label>
          <label>
            Name
            <input name="name" required defaultValue={a?.name} />
          </label>
          <label>
            Type
            <select name="kind" defaultValue={a?.kind}>
              <Options items={kinds} />
            </select>
          </label>
          <label>
            Zone
            <input name="zone" required defaultValue={a?.zone} />
          </label>
          <label>
            Inspection interval in days
            <input type="number" min="1" max="365" name="frequency" defaultValue={a?.frequency || 14} />
          </label>
          <label>
            Next inspection
            <input name="next" type="date" defaultValue={a?.next || dateKey(Date.now() + 14 * day)} />
          </label>
        </div>
        <label>
          Responsible staff
          <select name="responsible" defaultValue={a?.responsible}>
            <option value="">Unassigned</option>
            {d.users
              .filter((u) => u.role === 'MAINTENANCE' && !u.disabled)
              .map((u) => (
                <option key={u._id} value={u._id}>
                  {u.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Description
          <textarea name="description" defaultValue={a?.description} />
        </label>
        <Picker xy={xy} set={move} />
        {kept.map((id) => (
          <div className="row" key={id}>
            <Photos ids={[id]} />
            <button
              type="button"
              onClick={() => {
                if (confirm('Remove photo from asset on save?')) keep(kept.filter((k) => k !== id))
              }}
            >
              Remove photo
            </button>
          </div>
        ))}
        <Upload files={files} set={set} />
        <Button>Save asset</Button>
      </form>
    </div>
  )
}
function Label({ a }: { a: Asset }) {
  const d = useData(),
    [src, set] = useState('')
  useEffect(() => {
    void import('qrcode')
      .then((q) => q.toDataURL(d.base + '/assets/' + a.code, { width: 480 }))
      .then(set)
  }, [d.base, a.code])
  return (
    <Panel className="printlabel">
      <h3>AquaLog · {a.code}</h3>
      {src && <img width="185" src={src} alt="Asset QR code" />}
      <div className="row">
        <a download={a.code + '.png'} href={src}>
          Download PNG
        </a>
        <button onClick={() => window.print()}>Print</button>
        <button onClick={() => labels([a], d.base, d.demo)}>PDF</button>
      </div>
    </Panel>
  )
}
export function AssetDetail() {
  const d = useData(),
    { id } = useParams(),
    a = station(d, id),
    nav = useNavigate(),
    admin = d.user.role === 'ADMIN'
  const [files, set] = useState<File[]>([])
  if (!a) return <Empty>Asset unavailable</Empty>
  const history = d.inspections.filter((i) => i.asset === id)
  return (
    <>
      <Title title={a.name} sub={a.code + ' · ' + a.kind + ' · ' + a.zone}>
        {admin && (
          <>
            <Button asChild variant="outline">
              <Link to={'/assets/' + id + '/edit'}>Edit</Link>
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                attempt(async () => {
                  if (confirm('Change archive status?')) {
                    await api('assets/' + id, { archived: !a.archived }, 'PATCH')
                    await invalidate()
                    nav('/assets')
                  }
                })
              }
            >
              {a.archived ? 'Restore' : 'Archive'}
            </Button>
          </>
        )}
        {!a.archived && d.user.role !== 'MAINTENANCE' && (
          <Button asChild>
            <Link to={'/report?asset=' + id}>Report an issue</Link>
          </Button>
        )}
      </Title>
      <div className="two">
        <div className="stack">
          <Panel title="Condition" action={<Badge value={a.health} />}>
            <p>{a.description}</p>
            <Photos ids={a.photos} />
            <p>
              {a.staffName || 'Unassigned'} · Next inspection {format(a.next)}
            </p>
            <a target="_blank" rel="noreferrer" href={directions(a.location.coordinates)}>
              Directions · {a.location.coordinates.map((x) => x.toFixed(6)).join(', ')}
            </a>
            <p>{a.pending} open reports</p>
            {d.issues
              .filter((i) => i.asset === id)
              .map((i) => (
                <Link key={i.code} className="list" to={'/issues/' + i.code}>
                  {i.code} · {i.status}
                </Link>
              ))}
          </Panel>
          <Panel title={'Rule-based risk · ' + a.risk.group + ' · ' + a.risk.score + '/100'}>
            {Object.entries(a.risk.factors).map(([k, v]) => (
              <div className="between list" key={k}>
                <b>{k}</b>
                <span>
                  {v === null ? 'Unavailable' : Math.round(v * 100) + '%'} · weight{' '}
                  {d.config.weights[k as keyof typeof d.config.weights]}
                </span>
              </div>
            ))}
            <p>
              Weighted average of available factors.{' '}
              {a.risk.score >= 50 ? 'Prioritize inspection.' : 'Follow the inspection schedule.'}
            </p>
            <small>{new Date(a.risk.at).toLocaleString()}</small><GuidanceBox asset={a.code} key={JSON.stringify([a.code,a.next,a.pending,a.risk.factors,a.risk.score,d.config.weights])}/>
          </Panel>
          {admin && <Label a={a} />}
        </div>
        <div className="stack">
          {!a.archived && (admin || a.responsible === d.user._id) && (
            <form
              className="panel stack"
              onSubmit={submit(async (v) => {
                const job = {
                  key: crypto.randomUUID(),
                  owner: d.user._id,
                  path: 'inspections' as const,
                  files,
                  payload: { asset: id, version: a.version, ...v },
                }
                if (!navigator.onLine) {
                  await jobs.put(job)
                  nav('/sync')
                } else {
                  await sendJob(job)
                  set([])
                  toast('Inspection recorded')
                }
              })}
            >
              <h3>Record inspection</h3>
              <label>
                Observed condition
                <select name="condition">
                  <Options items={conditions.slice(1)} />
                </select>
              </label>
              <textarea required name="notes" placeholder="Inspection notes" />
              <Upload files={files} set={set} />
              <Button>Save inspection</Button>
            </form>
          )}
          <Panel title="Inspection history">
            {!history.length && <Empty />}
            {history.map((i) => (
              <div key={i.at} className="list">
                <b>
                  {format(i.at)} · {i.condition}
                </b>
                <p>{i.notes}</p>
                <Photos ids={i.photos} />
              </div>
            ))}
          </Panel>
        </div>
      </div>
    </>
  )
}
export function Inspections() {
  const d = useData()
  return (
    <>
      <Title title="Inspection schedule" sub="Open an asset to inspect it or adjust its schedule." />
      <Panel>
        {active(d)
          .filter((a) => d.user.role === 'ADMIN' || a.responsible === d.user._id)
          .sort((a, b) => a.next.localeCompare(b.next))
          .map((a) => (
            <Link className="dataRow" key={a.code} to={'/assets/' + a.code}>
              <b>{a.code}</b>
              {a.name}
              <Badge value={a.next < dateKey() ? 'Overdue' : a.health} />
              <small>{a.staffName}</small>
              {format(a.next)}
            </Link>
          ))}
      </Panel>
    </>
  )
}
