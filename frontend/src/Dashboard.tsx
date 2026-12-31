import {TaskGuidance,AIReports} from './AI'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BarChart, Bar, CartesianGrid, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts'
import { CloudRain, Plus, ArrowUpRight, LocateFixed } from 'lucide-react'
import {
  km,
  type XY,
  conditions,
  dateKey,
  day,
  finished,
  hours,
  mean,
  metrics,
  type Asset,
  type Issue,
} from '../../shared/domain'
import {
  active,
  Panel,
  Title,
  Button,
  format,
  person,
  time,
  useData,
  Empty,
  Badge,
  station,
} from './core'
import { Campus, gps } from './Map'
import { overdue } from './Issues'
import { Chat } from './Tools'
export function useRange() {
  const [range, r] = useState('All dates'),
    [start, s] = useState(''),
    [end, e] = useState('')
  const match = (t: string) => {
    const date = dateKey(Date.parse(t))
    return (!start || date >= start) && (!end || date <= end)
  }
  const control = (
    <div className="row">
      <select
        aria-label="Date range"
        value={range}
        onChange={(ev) => {
          const v = ev.target.value
          r(v)
          s(
            v === 'All dates' || v === 'Custom'
              ? ''
              : dateKey(Date.now() - (Number(v.split(' ')[0]) || 1) * day + day),
          )
          e(v === 'All dates' || v === 'Custom' ? '' : dateKey())
        }}
      >
        {['All dates', 'Today', '7 days', '30 days', '90 days', 'Custom'].map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      {range === 'Custom' && (
        <>
          <input type="date" aria-label="Start" value={start} onChange={(ev) => s(ev.target.value)} />
          <input aria-label="End" type="date" value={end} onChange={(ev) => e(ev.target.value)} />
        </>
      )}
    </div>
  )
  return { control, match }
}
export type Series = { name: string; value: number; extra?: number; path: string }
export function Chart({
  title,
  data,
  label = 'Count',
  extra,
}: {
  title: string
  data: Series[]
  label?: string
  extra?: string
}) {
  const nav = useNavigate()
  return (
    <Panel title={title}>
      {data.length ? (
        <ResponsiveContainer width="100%" height={210}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#d9e3e2" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => String(v).slice(0, 12)}
            />
            <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ color: '#152d36', borderRadius: 8 }} />
            <Bar
              dataKey="value"
              name={label}
              fill="#118575"
              radius={[4, 4, 0, 0]}
              maxBarSize={38}
              cursor="pointer"
              onClick={(_, i) => nav(data[i].path)}
            />
            {extra && (
              <Bar
                dataKey="extra"
                name={extra}
                fill="#75b9e2"
                radius={[4, 4, 0, 0]}
                cursor="pointer"
                onClick={(_, i) => nav(data[i].path)}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <Empty />
      )}
    </Panel>
  )
}
export const numeric = (n: number | null, unit = '') =>
  n === null ? 'Insufficient data' : Number(n.toFixed(1)) + unit
const issuePath = (rows: Issue[]) => '/issues?ids=' + (rows.map((i) => i.code).join(',') || 'none')
export function Dashboard({ analytics = false }: { analytics?: boolean }) {
  const d = useData(),
    admin = d.user.role === 'ADMIN',
    staff = d.user.role === 'MAINTENANCE',
    nav = useNavigate()
  const { match, control } = useRange(),
    items = d.issues.filter((i) => match(i.createdAt)),
    assets = active(d),
    m = metrics(items)
  const risk = [...assets].sort((a, b) => b.risk.score - a.risk.score)
  const subset = (fn: (i: Issue) => boolean) => issuePath(items.filter(fn))
  const path = issuePath(items)
  const good = assets.filter((a) => a.health === 'Good').length
  const kpis: [string, string | number, string][] = [
    ...(admin
      ? ([
          ['Registered assets', assets.length, '/assets'],
          [
            'Campus health',
            numeric(assets.length ? (100 * good) / assets.length : null, '%'),
            '/assets?status=Good',
          ],
        ] as [string, string | number, string][])
      : []),
    [staff ? 'Assigned to me' : 'Total reports', items.length, path],
    ['Open', m.open, subset((i) => !finished(i.status))],
    ['Resolved', m.resolved, subset((i) => !!i.resolution)],
    [
      'Awaiting verification',
      items.filter((i) => i.status === 'Pending Verification').length,
      subset((i) => i.status === 'Pending Verification'),
    ],
    ['Overdue', items.filter(overdue).length, subset(overdue)],
    ['Median response', numeric(m.medianResponse, ' h'), subset((i) => !!i.response)],
    ['Mean response', numeric(m.averageResponse, ' h'), subset((i) => !!i.response)],
    ['Mean resolution', numeric(m.averageResolution, ' h'), subset((i) => !!i.resolution)],
    ['Resolution rate', numeric(items.length ? (100 * m.resolved) / items.length : null, '%'), path],
    [
      'Inspection coverage',
      numeric(assets.length ? (100 * assets.filter((a) => a.last).length) / assets.length : null, '%'),
      '/assets',
    ],
    ...conditions.map(
      (s) =>
        [s, assets.filter((a) => a.health === s).length, '/assets?status=' + s] as [
          string,
          number,
          string,
        ],
    ),
  ]
  const group = (by: (i: Issue) => string, rows = items, measure = (list: Issue[]) => list.length) =>
    [...new Set(rows.map(by))].sort().map((name) => {
      const list = rows.filter((i) => by(i) === name)
      return { name, value: measure(list), path: issuePath(list) }
    })
  const inventory = (by: (a: Asset) => string, param: string) =>
    [...new Set(assets.map(by))].map((name) => ({
      name,
      value: assets.filter((a) => by(a) === name).length,
      path: '/assets?' + param + '=' + encodeURIComponent(name),
    }))
  const w = d.weather
  const [location, locate] = useState<XY>()
  const nearby = assets
    .filter((a) => a.pending)
    .map((a) => ({
      a,
      metres: Math.round(km(location || d.config.center, a.location.coordinates) * 1000),
    }))
    .sort((a, b) => a.metres - b.metres)
    .slice(0, 5)
  const rain =
    w?.daily.time
      .slice(0, 8)
      .filter((t) => match(t))
      .map((t) => {
        const list = items.filter((i) => dateKey(Date.parse(i.createdAt)) === t)
        return {
          name: t.slice(5),
          value: list.length,
          extra: w.daily.rain_sum[w.daily.time.indexOf(t)],
          path: issuePath(list),
        }
      }) ?? []
  return (
    <>
      <Title
        title={
          analytics
            ? 'Campus analytics'
            : admin
              ? 'Campus overview'
              : staff
                ? 'Maintenance overview'
                : 'Welcome, ' + d.user.name.split(' ')[0]
        }
        sub="Reports by submission date · current asset conditions"
      >
        {control}
        {!staff && (
          <Button asChild>
            <Link to="/report">
              <Plus />
              Report an issue
            </Link>
          </Button>
        )}
      </Title>
      <div className="kpis">
        {kpis.slice(0, analytics ? kpis.length : admin ? 8 : 4).map(([label, n, url]) => (
          <Link className="panel" key={label} to={url}>
            <div className="between">
              {label}
              <ArrowUpRight />
            </div>
            <strong>{n}</strong>
          </Link>
        ))}
      </div>
      {staff&&!analytics&&<TaskGuidance/>}{admin&&analytics&&<AIReports/>}
      {!analytics && (
        <div className="split">
          <Panel title="Campus conditions" action={<Link to="/map">Open map ↗</Link>}>
            <Campus
              config={d.config}
              assets={assets}
              select={(a) => nav('/assets/' + a.code)}
              issues={items}
            />
            <p>
              {good} of {assets.length} assets in good condition
            </p>
          </Panel>
          <Panel
            title={staff ? 'Priority work' : 'Recent activity'}
            action={<Link to="/issues">View all</Link>}
          >
            {!items.length && <Empty />}
            {[...items]
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
              .slice(0, 5)
              .map((i) => (
                <Link className="list" key={i.code} to={'/issues/' + i.code}>
                  <div className="between">
                    <b>{i.category}</b>
                    <Badge value={i.priority} />
                  </div>
                  <small>
                    {i.code} · {i.status} · {format(i.updatedAt)}
                  </small>
                </Link>
              ))}
          </Panel>
        </div>
      )}
      <div className="two mt-5">
        <Chart title="Monthly complaints" data={group((i) => i.createdAt.slice(0, 7))} />
        <Chart title="Asset health" data={inventory((a) => a.health, 'status')} />
        {analytics && (
          <>
            <Chart title="Issue categories" data={group((i) => i.category)} />
            <Chart
              title="Monthly resolutions"
              data={group(
                (i) => i.resolution!.slice(0, 7),
                items.filter((i) => i.resolution),
              )}
            />
            <Chart
              title="Mean resolution time"
              label="Hours"
              data={group(
                (i) => i.resolution!.slice(0, 7),
                items.filter((i) => i.resolution),
                (rows) => Number(mean(rows.map((i) => hours(i.createdAt, i.resolution)))?.toFixed(1)),
              )}
            />
            <Chart
              title="Staff workload"
              data={group(
                (i) => person(d, i.staff),
                items.filter((i) => !finished(i.status)),
              )}
            />
            <Chart title="Asset types" data={inventory((a) => a.kind, 'kind')} />
            <Chart
              title="Recurring blockages"
              data={group(
                (i) => i.asset || 'Unknown',
                items.filter((i) => i.category === 'Drain blockage'),
              ).filter((x) => x.value > 1)}
            />
            <Chart
              title="Average risk by zone"
              label="Risk"
              data={inventory((a) => a.zone, 'q').map((x) => ({
                ...x,
                value: Math.round(
                  mean(assets.filter((a) => a.zone === x.name).map((a) => a.risk.score))!,
                ),
              }))}
            />
            <Chart title="Rain and reports" label="Reports" extra="Rain (mm)" data={rain} />
            <Panel title="Geographical risk">
              <Campus heat assets={assets} config={d.config} select={(a) => nav('/assets/' + a.code)} />
            </Panel>
          </>
        )}
        <Panel title="Risk ranking" action={<Link to="/map">Map ↗</Link>}>
          {risk.slice(0, analytics ? 10 : 5).map((a) => (
            <Link key={a.code} className="between list" to={'/assets/' + a.code}>
              <b>{a.name}</b>
              <span>
                {a.risk.score} · {a.risk.group}
              </span>
            </Link>
          ))}
        </Panel>
        <Panel title="Campus weather" action={<Link to="/weather">Forecast ↗</Link>}>
          {w ? (
            <>
              <h2>
                <CloudRain /> {w.current.temperature_2m} °C
              </h2>
              <p>
                Current rain {w.current.rain} mm · {time(w.at)}
              </p>
            </>
          ) : (
            <Empty>Weather unavailable</Empty>
          )}
          <h3>Upcoming inspections</h3>
          {[...assets]
            .sort((a, b) => a.next.localeCompare(b.next))
            .slice(0, 4)
            .map((a) => (
              <Link className="between list" key={a.code} to={'/assets/' + a.code}>
                {a.name}
                <small>{format(a.next)}</small>
              </Link>
            ))}
        </Panel>
        {!analytics && (
          <>
            {!staff && !admin && (
              <Panel
                title="Nearby issues"
                action={
                  <button onClick={() => gps(locate)}>
                    <LocateFixed /> Use GPS
                  </button>
                }
              >
                <p>
                  Distances from {location ? 'your GPS position' : 'campus center'}. Location stays on
                  this device.
                </p>
                {!nearby.length && <Empty />}
                {nearby.map(({ a, metres }) => (
                  <Link className="between list" key={a.code} to={'/assets/' + a.code}>
                    {a.name}
                    <span>
                      {metres} m · {a.pending} open
                    </span>
                  </Link>
                ))}
              </Panel>
            )}
            {admin && (
              <Panel title="Staff assignments">
                {d.users
                  .filter((u) => u.role === 'MAINTENANCE' && !u.disabled)
                  .map((u) => {
                    const rows = items.filter((i) => i.staff === u._id && !finished(i.status))
                    return (
                      <Link className="between list" key={u._id} to={issuePath(rows)}>
                        {u.name}
                        <span>{rows.length} active</span>
                      </Link>
                    )
                  })}
              </Panel>
            )}
            {staff && (
              <Panel title="My performance">
                <p>
                  {m.resolved} verified · {numeric(m.averageResolution, ' h')} average resolution
                </p>
                <Link to="/issues?status=Today">
                  Due today · {items.filter((i) => i.deadline === dateKey()).length}
                </Link>
              </Panel>
            )}
            <Panel title="Critical alerts">
              {!items.some((i) => i.priority === 'Critical' && !finished(i.status)) && <Empty />}
              {items
                .filter((i) => i.priority === 'Critical' && !finished(i.status))
                .slice(0, 6)
                .map((i) => (
                  <Link className="list" key={i.code} to={'/issues/' + i.code}>
                    {i.code} · {station(d, i.asset)?.name || i.category}
                  </Link>
                ))}
            </Panel>
            <Chat compact />
          </>
        )}
      </div>
    </>
  )
}
