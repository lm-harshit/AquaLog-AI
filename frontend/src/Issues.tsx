import {Evidence,GuidanceBox} from './AI'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { X } from 'lucide-react'
import {
  categories,
  dateKey,
  finished,
  levels,
  resolved,
  states,
  transitions,
  type Issue,
} from '../../shared/domain'
import {
  Badge,
  Button,
  Panel,
  Title,
  Photos,
  Upload,
  api,
  attempt,
  directions,
  Empty,
  format,
  invalidate,
  Options,
  person,
  station,
  submit,
  time,
  toast,
  upload,
  useData,
} from './core'
import { Review } from './Report'
export const overdue = (i: Issue) =>
  !!i.deadline && i.deadline < dateKey() && !finished(i.status) && i.status !== 'Pending Verification'
export function Issues() {
  const d = useData(),
    [params] = useSearchParams(),
    staff = d.user.role === 'MAINTENANCE'
  const [view, set] = useState('List'),
    [status, filter] = useState(params.get('status') || ''),
    [priority, level] = useState(''),
    [q, search] = useState(''),
    [drawer, open] = useState(''),
    [month, change] = useState(dateKey().slice(0, 7))
  const items = d.issues.filter(
    (i) =>
      (!params.get('ids') || params.get('ids')!.split(',').includes(i.code)) &&
      (!status ||
        status === i.status ||
        (status === 'Open' && !finished(i.status)) ||
        (status === 'Overdue' && overdue(i)) ||
        (status === 'Today' && i.deadline === dateKey())) &&
      (!priority || i.priority === priority) &&
      (i.code + i.description + i.category + i.asset).toLowerCase().includes(q.toLowerCase()),
  )
  const card = (i: Issue) => (
    <button className={view === 'List' ? 'dataRow' : 'list'} key={i.code} onClick={() => open(i.code)}>
      <strong>{i.code}</strong>
      <b>
        {i.category}
        <small>{i.asset || 'Unregistered'}</small>
      </b>
      <Badge value={i.status} />
      <Badge value={i.priority} />
      <small className={overdue(i) ? 'late' : ''}>
        {overdue(i) && 'Overdue · '}
        {format(i.deadline)}
      </small>
    </button>
  )
  return (
    <>
      <Title title={staff ? 'My work orders' : 'Complaints'} sub={items.length + ' matching reports'}>
        {!staff && (
          <Button asChild>
            <Link to="/report">Report an issue</Link>
          </Button>
        )}
      </Title>
      <div className="filters">
        <input placeholder="Search complaints" value={q} onChange={(e) => search(e.target.value)} />
        <select value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">All statuses</option>
          <Options items={['Open', 'Overdue', 'Today', ...states]} />
        </select>
        <select value={priority} onChange={(e) => level(e.target.value)}>
          <option value="">All priorities</option>
          <Options items={levels} />
        </select>
        {['List', 'Board', 'Calendar'].map((v) => (
          <Button key={v} variant={view === v ? 'primary' : 'outline'} onClick={() => set(v)}>
            {v}
          </Button>
        ))}
      </div>
      {!items.length ? (
        <Empty />
      ) : view === 'List' ? (
        <Panel>{items.map(card)}</Panel>
      ) : view === 'Board' ? (
        <div className="board">
          {states.map((s) => {
            const rows = items.filter((i) => i.status === s)
            return rows.length ? (
              <Panel key={s} title={s + ' · ' + rows.length}>
                {rows.map(card)}
              </Panel>
            ) : null
          })}
        </div>
      ) : (
        <Panel>
          <input type="month" value={month} onChange={(e) => change(e.target.value)} />
          <div className="calendar">
            {Array.from(
              { length: new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate() },
              (_, i) => {
                const dt = month + '-' + String(i + 1).padStart(2, '0')
                return (
                  <div key={dt}>
                    <b>
                      {new Date(dt).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}
                    </b>
                    {items.filter((i) => i.deadline === dt).map(card)}
                  </div>
                )
              },
            )}
          </div>
          <h3>No deadline</h3>
          {items.filter((i) => !i.deadline).map(card)}
        </Panel>
      )}
      {drawer && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal()
          }}
          onCancel={() => open('')}
        >
          <div className="between">
            <Link to={'/issues/' + drawer}>Open full page</Link>
            <button onClick={() => open('')} aria-label="Close drawer">
              <X />
            </button>
          </div>
          <Detail code={drawer} />
        </dialog>
      )}
    </>
  )
}
export function Detail({ code }: { code?: string }) {
  const d = useData(),
    params = useParams(),
    i = d.issues.find((i) => i.code === (code || params.id)),
    admin = d.user.role === 'ADMIN',
    staff = d.user.role === 'MAINTENANCE'
  const [before, b] = useState<File[]>([]),
    [after, a] = useState<File[]>([]),
    [notes, n] = useState(''),

    [busy, set] = useState(false)
  if (!i) return <Empty>Report unavailable for this account</Empty>
  const path = 'issues/' + i.code
  const update = (data: Record<string, unknown>) => api(path, data, 'PATCH')
  function change(values: Record<string, unknown>) {
    set(true)
    void attempt(async () => {
      await update({
        ...values,
        note: notes,
        ...(before.length ? { before: await upload(before) } : {}),
        ...(after.length ? { after: await upload(after) } : {}),
      })
      b([])
      a([])
      n('')
      await invalidate()
      toast('Work order updated')
    }).finally(() => set(false))
  }

  return (
    <>
      <Title title={i.title||i.category} sub={i.code + ' · ' + time(i.createdAt)}>
        <Badge value={i.priority} />
        <Badge value={i.status} />
      </Title>
      <div className={code ? 'stack' : 'two'}>
        <div className="stack">
          <Panel
            title={station(d, i.asset)?.name || 'Unregistered location'}
            action={
              <a href={directions(i.location.coordinates)} target="_blank" rel="noreferrer">
                Directions
              </a>
            }
          >
            {i.title&&<b>{i.category}</b>}<p>{i.description}</p>
            <Photos ids={i.photos} />
            <p>
              {person(d, i.staff)} · Due {format(i.deadline)}
            </p>
            {i.asset && <Link to={'/assets/' + i.asset}>{i.asset}</Link>}
            {i.analysis && <Review a={i.analysis} />}
          </Panel>
          <Evidence issue={i} key={i.updatedAt}/>
{staff&&<GuidanceBox issue={i} key={i.code}/>}
<Panel title="Activity timeline">
            {[...i.history].reverse().map((h, j) => (
              <div key={j} className="list">
                <b>
                  {h.status} {h.internal && '· Internal'}
                </b>
                <p>{h.note.replace(/Staff ([a-f0-9]{24})/g, (_, id) => 'Staff ' + person(d, id))}</p>
                <Photos ids={h.photos || []} />
                <small>
                  {person(d, h.by)} · {time(h.at)}
                </small>
              </div>
            ))}
          </Panel>
        </div>
        <div className="stack">
          {admin && (
            <Panel title="Manage work order">
              {(transitions[i.status].includes('Assigned') || i.status === 'Assigned') && (
                <form
                  className="stack"
                  onSubmit={submit(async (v) =>
                    {if(i.status==='Pending Verification'&&!confirm('Reject completion and reassign this work?')) throw Error('Cancelled');return update({ ...v, ...(i.status !== 'Assigned' ? { status: 'Assigned' } : {}) })},
                  )}
                >
                  <label>
                    Maintenance staff
                    <select name="staff" required defaultValue={i.staff || ''}>
                      <option value="">Select staff</option>
                      {d.users
                        .filter((u) => !u.disabled && u.role === 'MAINTENANCE')
                        .map((u) => (
                          <option key={u._id} value={u._id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Deadline
                    <input type="date" required name="deadline" defaultValue={i.deadline} />
                  </label>
                  <label>
                    Priority
                    <select name="priority" defaultValue={i.priority}>
                      <Options items={levels} />
                    </select>
                  </label>
                  <textarea name="note" required={i.status==='Pending Verification'} placeholder={i.status==='Pending Verification'?'Rejection reason (required)':'Work instructions'} />
                  <Button>{i.status==='Pending Verification'?'Reject and Reassign':i.status === 'Assigned' ? 'Reassign' : 'Assign work'}</Button>
                </form>
              )}
              <details>
                <summary>Correct classification or deadline</summary>
                <form className="stack" onSubmit={submit(async (v) => update(v))}>
                  <select name="category" defaultValue={i.category}>
                    <Options items={categories} />
                  </select>
                  <select name="priority" defaultValue={i.priority}>
                    <Options items={levels} />
                  </select>
                  {i.deadline && (
                    <input type="date" required name="deadline" defaultValue={i.deadline} />
                  )}
                  <Button>Update classification</Button>
                </form>
              </details>
              <label>
                Decision notes {i.status==='Pending Verification'&&'· required to request more evidence'}
                <textarea value={notes} onChange={(e) => n(e.target.value)} />
              </label>
              <div className="row">
                {transitions[i.status]
                  .filter(
                    (s) =>
                      s !== 'Assigned' &&
                      s !== 'Pending Verification' &&
                      (s !== 'In Progress' || i.status === 'Pending Verification'),
                  )
                  .map((s) => (
                    <Button
                      disabled={busy}
                      key={s}
                      variant={s === 'Resolved' ? 'primary' : 'outline'}
                      onClick={() => {
                        if (confirm('Change status to ' + s + '?')) change({ status: s })
                      }}
                    >
                      {s === 'Resolved'
                        ? 'Approve and Resolve'
                        : s === 'In Progress'
                          ? 'Request Additional Evidence'
                          : s === 'Reopened'
                            ? 'Reopen'
                            : s}
                    </Button>
                  ))}
              </div>
            </Panel>
          )}
          {staff && ['Assigned', 'In Progress'].includes(i.status) && (
            <Panel title="Maintenance" className="stack">
              {i.status === 'Assigned' ? (
                <Button
                  disabled={busy}
                  onClick={() => change(i.accepted ? { status: 'In Progress' } : { accept: true })}
                >
                  {i.accepted ? 'Start work' : 'Accept task'}
                </Button>
              ) : (
                <>
                  <h3>Before photos</h3>
                  <Upload files={before} set={b} />
                  <h3>After photos</h3>
                  <Upload files={after} set={a} />
                  <label>
                    Maintenance notes
                    <textarea value={notes} onChange={(e) => n(e.target.value)} />
                  </label>
                  <Button disabled={busy} variant="outline" onClick={() => change({ internal: true })}>
                    Save progress
                  </Button>
                  <Button disabled={busy} onClick={() => change({ status: 'Pending Verification' })}>
                    Submit for verification
                  </Button>
                </>
              )}
            </Panel>
          )}
          {(!staff || ['Assigned', 'In Progress'].includes(i.status)) && (
            <form className="panel stack" onSubmit={submit(async (v) => update(v))}>
              <h3>Public comment</h3>
              {resolved(i.status) && (
                <select name="action">
                  <Options items={['Comment', 'Feedback', 'Request reopening']} />
                </select>
              )}
              <textarea required name="note" placeholder="Write a comment" />
              <Button variant="outline">Post</Button>
            </form>
          )}
        </div>
      </div>
    </>
  )
}
