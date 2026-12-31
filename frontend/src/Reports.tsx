import {AIReports} from './AI'
import { useState } from 'react'
import { categories, dateKey, day, kinds, levels, metrics, states } from '../../shared/domain'
import {
  active,
  api,
  attempt,
  Button,
  Options,
  Panel,
  person,
  station,
  submit,
  Title,
  useData,
} from './core'
import { Chart, numeric, useRange } from './Dashboard'
import { csv, pdf } from './export'
const sdg =
  'SDG 6 Clean Water and Sanitation | SDG 11 Sustainable Cities and Communities | SDG 13 Climate Action'
function Export({ name, table, summary = '' }: { name: string; table: string[][]; summary?: string }) {
  const title = (useData().demo ? 'DEMO - ' : '') + name
  return (
    <div className="row">
      <Button variant="outline" onClick={() => csv(title, [[title], ...table, [summary], [sdg]])}>
        CSV
      </Button>
      <Button onClick={() => attempt(() => pdf(title, table, summary + ' ' + sdg))}>Download PDF</Button>
    </div>
  )
}
function Grid({ table }: { table: string[][] }) {
  return (
    <div className="wide">
      <table>
        <thead>
          <tr>
            {table[0].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.slice(1).map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.length === 1 && <p>No matching records.</p>}
    </div>
  )
}
export function Reports() {
  const d = useData(),
    { match, control } = useRange(),
    [name, set] = useState('Monthly'),
    [f, filter] = useState<Record<string, string>>({}),
    [brief, write] = useState<{ key: string; text: string }>()
  const staff = d.users.filter((u) => u.role === 'MAINTENANCE')
  const fields = {
    kind: kinds,
    zone: [...new Set(active(d).map((a) => a.zone))],
    severity: levels,
    status: states,
    staff: staff.map((u) => u.name),
    category: categories,
  }
  const assetMatch = (id?: string) => {
    const a = station(d, id)
    return (!f.kind || a?.kind === f.kind) && (!f.zone || a?.zone === f.zone)
  }
  const period = ['Daily', 'Weekly', 'Monthly'].indexOf(name)
  const rows = d.issues.filter(
    (i) =>
      match(i.createdAt) &&
      (period < 0 ||
        dateKey(Date.parse(i.createdAt)) >= dateKey(Date.now() - [0, 6, 29][period] * day)) &&
      assetMatch(i.asset) &&
      (!f.severity || i.severity === f.severity) &&
      (!f.status || i.status === f.status) &&
      (!f.staff || person(d, i.staff) === f.staff) &&
      (!f.category || i.category === f.category),
  )
  const m = metrics(rows),
    key = name + rows.map((i) => i.code + i.updatedAt).join()
  let table = [
    ['ID', 'Asset', 'Reported', 'Category', 'Severity', 'Status', 'Staff'],
    ...rows.map((i) => [
      i.code,
      i.asset || '—',
      i.createdAt.slice(0, 10),
      i.category,
      i.severity,
      i.status,
      person(d, i.staff),
    ]),
  ]
  if (name === 'Inspections')
    table = [
      ['Asset', 'Date', 'Inspector', 'Condition', 'Notes'],
      ...d.inspections
        .filter((i) => match(i.at) && assetMatch(i.asset) && (!f.staff || person(d, i.by) === f.staff))
        .map((i) => [i.asset, i.at.slice(0, 10), person(d, i.by), i.condition, i.notes]),
    ]
  if (name === 'Maintenance')
    table = [
      ['Staff', 'Assigned', 'Resolved', 'Median response (h)', 'Mean resolution (h)'],
      ...staff
        .filter((u) => !f.staff || u.name === f.staff)
        .map((u) => {
          const v = metrics(rows.filter((i) => i.staff === u._id))
          return [
            u.name,
            String(v.total),
            String(v.resolved),
            numeric(v.medianResponse),
            numeric(v.averageResolution),
          ]
        }),
    ]
  const snapshot = ['Risk assessment', 'Environmental health'].includes(name)
  if (snapshot)
    table = [
      ['Asset', 'Zone', 'Condition', 'Risk', 'Score', 'Next inspection'],
      ...active(d)
        .filter((a) => assetMatch(a.code))
        .sort((a, b) => b.risk.score - a.risk.score)
        .map((a) => [a.code, a.zone, a.health, a.risk.group, String(a.risk.score), a.next]),
    ]
  const issues = !snapshot && name !== 'Inspections'
  const summary = issues
    ? m.total +
      ' reports, ' +
      m.resolved +
      ' verified resolutions. ' +
      (brief?.key === key ? brief.text : '')
    : String(table.length - 1) + ' records.'
  return (
    <>
      <Title
        title="Reports"
        sub={
          period >= 0
            ? 'Rolling ' + [1, 7, 30][period] + ' days within selection'
            : snapshot
              ? 'Current inventory snapshot'
              : 'Selected period'
        }
      >
        <Export name={name} table={table} summary={summary} />
      </Title>
      <AIReports/><div className="filters">
        <select value={name} onChange={(e) => set(e.target.value)}>
          <Options
            items={[
              'Daily',
              'Weekly',
              'Monthly',
              'Complaints',
              'Inspections',
              'Maintenance',
              'Environmental health',
              'Risk assessment',
            ]}
          />
        </select>
        {!snapshot && control}
        {Object.entries(fields)
          .filter(([k]) => issues || ['kind', 'zone'].includes(k) || (!snapshot && k === 'staff'))
          .map(([k, values]) => (
            <select value={f[k] || ''} key={k} onChange={(e) => filter({ ...f, [k]: e.target.value })}>
              <option value="">Any {k}</option>
              <Options items={values} />
            </select>
          ))}
      </div>
      <Panel>
        <p>{summary}</p>
        {issues && d.ai && rows.length > 0 && (
          <Button
            onClick={() =>
              attempt(async () =>
                write({
                  key,
                  text: (await api<{ summary: string }>('ai/summary', { ids: rows.map((i) => i.code) }))
                    .summary,
                }),
              )
            }
          >
            Generate executive summary
          </Button>
        )}
        <Grid table={table} />
        <small>{sdg}</small>
      </Panel>
    </>
  )
}
export function Evaluation() {
  const d = useData(),
    { match, control } = useRange(),
    b = d.baseline,
    assets = active(d),
    samples = d.checks.filter((v) => match(v.at) && assets.some((a) => a.code === v.asset)),
    verified = new Set(samples.map((v) => v.asset)).size
  const m = metrics(d.issues.filter((i) => match(i.createdAt)))
  const data = [
    { name: 'Coverage', value: b ? (100 * verified) / b.known : null, target: 90, n: verified },
    {
      name: 'Geotag accuracy',
      value:
        b && samples.length
          ? (100 * samples.filter((v) => v.metres <= b.tolerance).length) / samples.length
          : null,
      target: 95,
      n: samples.length,
    },
    {
      name: 'Response improvement',
      value: b && m.medianResponse !== null ? (100 * (b.median - m.medianResponse)) / b.median : null,
      target: 20,
      n: m.responses,
    },
  ]
  const table = [
    ['Metric', 'Actual', 'Target', 'Sample size'],
    ...data.map((x) => [x.name, numeric(x.value, '%'), x.target + '%', String(x.n)]),
    ['Mean resolution', numeric(m.averageResolution, ' h'), '—', String(m.resolved)],
    ['Median response', numeric(m.medianResponse, ' h'), '—', String(m.responses)],
  ]
  return (
    <>
      <Title
        title="Project impact & evaluation"
        sub={
          d.demo
            ? 'Demonstration only · excluded from live evaluation'
            : 'Field samples and verified outcomes'
        }
      >
        {control}
        <Export name="Evaluation" table={table} />
      </Title>
      <Panel>
        <Grid table={table} />
        {(!b || !samples.length) && (
          <p>Enter a baseline and collect reference coordinates to evaluate coverage and accuracy.</p>
        )}
      </Panel>
      <Chart
        title="Actual vs target (%)"
        label="Actual"
        extra="Target"
        data={data
          .filter((x) => x.value !== null)
          .map((x) => ({ ...x, value: x.value!, extra: x.target, path: '/reports' }))}
      />
      <div className="two">
        <form
          className="panel stack"
          onSubmit={submit((v) =>
            api('baseline', { known: +v.known, median: +v.median, tolerance: +v.tolerance }, 'PUT'),
          )}
        >
          <h3>Evaluation baseline</h3>
          {(['known', 'median', 'tolerance'] as const).map((k, i) => (
            <label key={k}>
              {['Known campus assets', 'Baseline median response (hours)', 'Distance tolerance (m)'][i]}
              <input required name={k} type="number" step="any" defaultValue={b?.[k]} />
            </label>
          ))}
          <Button>Save baseline</Button>
        </form>
        <form
          className="panel stack"
          onSubmit={submit((v) => api('checks', { asset: v.asset, reference: [+v.lng, +v.lat] }))}
        >
          <h3>Field verification</h3>
          <select name="asset">
            <Options items={assets.map((a) => a.code)} />
          </select>
          <label>
            Reference longitude
            <input type="number" step="any" required name="lng" />
          </label>
          <label>
            Reference latitude
            <input type="number" step="any" required name="lat" />
          </label>
          <Button>Record sample</Button>
        </form>
      </div>
      <Panel title="Field checks">
        {samples.map((v) => (
          <p key={v.at}>
            {v.asset} · {v.at.slice(0, 10)} · {v.metres.toFixed(1)} m
          </p>
        ))}
      </Panel>
    </>
  )
}
