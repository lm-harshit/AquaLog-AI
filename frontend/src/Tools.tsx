import {ServiceStatus,CopyText,useAction} from './AI'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Markdown from 'react-markdown'
import { Send, Sparkles } from 'lucide-react'
import { dateKey, roles } from '../../shared/domain'
import {
  api,
  attempt,
  Button,
  Empty,
  invalidate,
  Options,
  Panel,
  request,
  submit,
  time,
  Title,
  useData,
} from './core'
export function Chat({compact=false}:{compact?:boolean}){
const d=useData(),[q,set]=useState(''),[buffer,stream]=useState(''),job=useAction()
const [chosen,select]=useState<string>()
const threads=[...new Set(d.chat.map(m=>m.thread||'default'))].reverse()
const thread=chosen||threads[0]||'default'
const messages=d.chat.filter(m=>(m.thread||'default')===thread).slice(compact?-2:-40)
function ask(question:string){
void job.run(async signal=>{
stream('')
const reader=(await request('ai/ask',{question,thread},'POST',true,signal)).body!.pipeThrough(new TextDecoderStream()).getReader()
let content=''
try{for(;;){const chunk=await reader.read();if(chunk.done)break;signal.throwIfAborted();content+=chunk.value;stream(content)}
await invalidate();set('')}finally{stream('')}
})
}
return <Panel title="Aqua" action={<Sparkles/>} className="stack"><div className="between"><ServiceStatus/><small>{d.ai?'Read-only tools':'Local record search'} · {d.user.role}</small></div>
{!compact&&<div className="row"><select aria-label="Conversation" disabled={job.busy} value={thread} onChange={e=>{job.reset();select(e.target.value);set('')}}>{[...new Set([thread,...threads])].map(id=><option key={id} value={id}>{d.chat.find(m=>(m.thread||'default')===id)?.question.slice(0,55)||'New conversation'}</option>)}</select>
<Button variant="outline" disabled={job.busy} onClick={()=>{job.reset();select(crypto.randomUUID());set('')}}>New conversation</Button></div>}
<div className="conversation" aria-live="polite">{job.busy&&<div>{buffer||'Aqua is checking your records…'}</div>}{[...messages].reverse().map((m,i)=><div key={i}><b>{m.question}</b><Markdown skipHtml allowedElements={['a','p','strong','em','ul','li','code']} urlTransform={url=>/^\/(assets\/[A-Z0-9-]+|issues(\/[A-Z0-9-]+)?|weather|map)$/.test(url)?url:''}>{m.answer}</Markdown><CopyText text={m.answer}/></div>)}</div>
{job.status}<div className="row">{['Critical assets',d.user.role==='MAINTENANCE'?'My assigned tasks':'My pending complaints','Before rain','Resolved this month'].map(v=><button disabled={job.busy} key={v} className="chip" onClick={()=>ask(v)}>{v}</button>)}</div>
<form className="row" onSubmit={e=>{e.preventDefault();ask(q)}}><input disabled={job.busy} required minLength={2} maxLength={400} placeholder="Ask about a record…" value={q} onChange={e=>set(e.target.value)}/><Button aria-label="Ask" disabled={job.busy}><Send/></Button></form>
{compact?<Link to="/aqua">Open assistant</Link>:<button disabled={job.busy||!messages.length} onClick={()=>{if(confirm('Clear this conversation?'))void job.run(async signal=>{await request('ai/ask?thread='+thread,undefined,'DELETE',true,signal);select(crypto.randomUUID());await invalidate()})}}>Clear conversation</button>}</Panel>
}
export function Weather() {
  const w = useData().weather
  if (!w) return <Empty>Weather unavailable. No cached forecast.</Empty>
  const hourly = w.hourly.time
    .map((t, i) => ({ t, i }))
    .filter((x) => Date.parse(x.t + '+05:30') > Date.now())
    .slice(0, 24)
  return (
    <>
      <Title
        title={'Campus weather · ' + w.current.temperature_2m + ' °C'}
        sub={'Rain ' + w.current.rain + ' mm · Updated ' + time(w.at)}
      />
      <p>
        Forecasts are advisory. <a href="https://open-meteo.com/">Weather by Open-Meteo</a>
      </p>
      <div className="two">
        <Panel title="Seven-day forecast">
          {w.daily.time.map(
            (t, i) =>
              t >= dateKey(Date.parse(w.at)) && (
                <div key={t} className="between list">
                  <b>{t}</b>
                  <span>
                    {w.daily.rain_sum[i]} mm · {w.daily.precipitation_probability_max[i]}%
                  </span>
                </div>
              ),
          )}
        </Panel>
        <Panel title="Next 24 hours · IST">
          {hourly.map(({ t, i }) => (
            <div key={t} className="between list">
              <b>{t.replace('T', ' ')}</b>
              <span>
                {w.hourly.rain[i]} mm · {w.hourly.precipitation_probability[i]}%
              </span>
            </div>
          ))}
        </Panel>
      </div>
    </>
  )
}
export function Notifications() {
  const d = useData()
  const read = async (id: string) => {
    await api('notifications/' + id, {}, 'PATCH')
    await invalidate()
  }
  return (
    <>
      <Title title="Notifications">
        <Button onClick={() => attempt(() => read('all'))}>Mark all read</Button>
      </Title>
      <Panel>
        {!d.notifications.length && <Empty />}
        {d.notifications.map((n) => (
          <Link className="list" key={n._id} to={n.url} onClick={() => attempt(() => read(n._id))}>
            {!n.read && '● '}
            {n.message}
            <small>{time(n.at)}</small>
          </Link>
        ))}
      </Panel>
    </>
  )
}
export function Profile() {
  const u = useData().user
  return (
    <form
      className="narrow stack panel"
      onSubmit={submit(async (v) =>
        api('auth/profile', {
          name: v.name,
          alerts: !!v.alerts,
          ...(v.password ? { password: v.password, current: v.current } : {}),
        }),
      )}
    >
      <h2>My profile</h2>
      <p>
        {u.email} · {u.role}
      </p>
      <label>
        Display name
        <input name="name" defaultValue={u.name} required />
      </label>
      <label>
        <input type="checkbox" name="alerts" defaultChecked={u.alerts} />
        Rain and inspection reminders
      </label>
      <label>
        Current password
        <input name="current" type="password" />
      </label>
      <label>
        New password
        <input type="password" name="password" minLength={10} />
      </label>
      <Button>Save profile</Button>
    </form>
  )
}
export function Users() {
  const d = useData()
  return (
    <>
      <Title title="User management" />
      <details className="panel">
        <summary>Add account</summary>
        <form className="filters" onSubmit={submit((v) => api('auth/users', v))}>
          <input name="name" required placeholder="Full name" />
          <input name="email" type="email" required placeholder="Email" />
          <input
            name="password"
            required
            type="password"
            minLength={10}
            placeholder="Initial password"
          />
          <select name="role">
            <Options items={roles} />
          </select>
          <Button>Create</Button>
        </form>
      </details>
      <Panel>
        {d.users.map((u) => (
          <form
            key={u._id}
            className="list between"
            onSubmit={submit(async (v) => {
              if (!confirm('Update permissions and revoke existing sessions?')) throw Error('Cancelled')
              await api('auth/users/' + u._id, { role: v.role, disabled: !!v.disabled }, 'PATCH')
            })}
          >
            <div>
              <b>{u.name}</b>
              <small>{u.email}</small>
            </div>
            <div className="row">
              <select name="role" defaultValue={u.role}>
                <Options items={roles} />
              </select>
              <label>
                <input type="checkbox" name="disabled" defaultChecked={u.disabled} />
                Disabled
              </label>
              <Button disabled={d.user._id === u._id} variant="outline">
                Apply
              </Button>
            </div>
          </form>
        ))}
      </Panel>
    </>
  )
}
export function Settings() {
  const c = useData().config
  return (
    <form
      className="stack narrow panel"
      onSubmit={submit((v) =>
        api(
          'settings',
          {
            center: JSON.parse(v.center),
            boundary: JSON.parse(v.boundary),
            zoom: +v.zoom,
            radius: +v.radius,
            similarity: +v.similarity,
            heavyRain: +v.heavyRain,
            weights: Object.fromEntries(Object.keys(c.weights).map((k) => [k, +v[k]])),
          },
          'PUT',
        ),
      )}
    >
      <h2>Campus settings</h2>
      <label>
        Map center [longitude, latitude]
        <input name="center" defaultValue={JSON.stringify(c.center)} />
      </label>
      <label>
        Boundary points
        <textarea name="boundary" defaultValue={JSON.stringify(c.boundary)} />
      </label>
      <div className="two">
        {(['zoom', 'radius', 'similarity', 'heavyRain'] as const).map((k, i) => (
          <label key={k}>
            {['Map zoom', 'Duplicate radius (m)', 'Text similarity (0–1)', 'Rain alert (mm)'][i]}
            <input required type="number" step="any" name={k} defaultValue={c[k]} />
          </label>
        ))}
      </div>
      <h3>Risk weights</h3>
      {Object.entries(c.weights).map(([k, v]) => (
        <label key={k}>
          {k}
          <input type="number" min={0} max={100} name={k} defaultValue={v} />
        </label>
      ))}
      <Button>Save settings</Button>
    </form>
  )
}
export function Audit() {
  const d = useData(),
    [search, set] = useState('')
  return (
    <>
      <Title title="Audit history" sub="Latest 500 events">
        <input placeholder="Filter history" onChange={(e) => set(e.target.value)} />
      </Title>
      <Panel>
        {d.audit
          .filter((a) => JSON.stringify(a).toLowerCase().includes(search.toLowerCase()))
          .map((a, i) => (
            <div key={i} className="list">
              <b>
                {a.action} · {a.target}
              </b>
              <small>
                {time(a.at)} · {d.users.find((u) => u._id === a.by)?.name || a.by}
              </small>
            </div>
          ))}
      </Panel>
    </>
  )
}
