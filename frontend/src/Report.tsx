import { VoiceInput } from './Voice'
import { type Suggestion } from '../../shared/intelligence'
import { ServiceStatus, useAction, CopyText, postAI } from './AI'
import { useEffect, useState, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle, ArrowRight, CloudUpload, LocateFixed, ScanLine } from 'lucide-react'
import { categories, levels, report, type Analysis, type XY } from '../../shared/domain'
import {
  Button,
  Panel,
  Title,
  Options,
  Upload,
  active,
  attempt,
  jobs,
  photo,
  request,
  sendJob,
  station,
  time,
  toast,
  upload,
  useData,
  type Job,
  type FieldSource,
  type PhotoReview,
  photoHashes,
} from './core'
import { Campus, gps } from './Map'
export function Picker({ xy, set }: { xy: XY; set: (p: XY) => void }) {
  const d = useData()
  return (
    <>
      <Campus config={d.config} point={xy} pick={set} />
      <div className="row">
        <Button type="button" variant="outline" onClick={() => gps(set)}>
          <LocateFixed />
          Use GPS
        </Button>
        {['Longitude', 'Latitude'].map((s, i) => (
          <label key={s}>
            {s}
            <input
              type="number"
              step="any"
              value={Number(xy[i].toFixed(7))}
              onChange={(e) => {
                const next: XY = [...xy]
                next[i] = Number(e.target.value)
                set(next)
              }}
            />
          </label>
        ))}
      </div>
    </>
  )
}
export function Review({ a }: { a: Analysis | Suggestion }) {
  if (!a.relevantImage)
    return (
      <div className="aiError" role="alert">
        This photo does not appear relevant to drainage or water infrastructure. Choose another photo or
        enter details manually.
      </div>
    )
  const severity = 'severity' in a ? a.severity : a.suggestedSeverity
  const description = 'description' in a ? a.description : a.suggestedDescription
  return (
    <div className="tint stack">
      <b>
        AI-generated suggestion · {a.category} · {severity}
      </b>
      <p>{description}</p>
      <CopyText text={description} />
      <p>Observed · {a.visibleObservations.join(' ')}</p>
      <p>Suggested work · {a.recommendedActions.join(' ')}</p>
      <p>Limitations · {a.uncertainties.join(' ') || 'Visual evidence only.'} Human review required.</p>
    </div>
  )
}
type Match = {
  code: string
  metres: number
  category: string
  status: string
  createdAt: string
  photo?: string
  description: string
  reason: string
}
const initialFields = { title: '', category: String(categories[0]), severity: 'Medium', description: '' }
type Fields = typeof initialFields
function clearPhoto(fields: Fields, sources: FieldSource) {
  const next = { ...fields }
  for (const key of Object.keys(initialFields) as (keyof Fields)[]) {
    if (sources[key] === 'photo') {
      next[key] = initialFields[key]
      delete sources[key]
    }
  }
  return next
}
export function Report() {
  const [query] = useSearchParams()
  const d = useData()
  return <ComplaintForm key={d.user._id + query.toString()} />
}
function ComplaintForm() {
  const d = useData(),
    [query] = useSearchParams(),
    nav = useNavigate()
  const [asset, choose] = useState(station(d, query.get('asset') || '')?.code || ''),
    [xy, set] = useState<XY>(station(d, asset)?.location.coordinates || d.config.center)
  const [step, go] = useState(0),
    [files, photos] = useState<File[]>([]),
    [key, setKey] = useState<string>(crypto.randomUUID()),
    [fields, setFields] = useState(initialFields),
    [ai, analysis] = useState<PhotoReview>(),
    [restoring, restore] = useState(query.has('draft')),
    [semantic, enable] = useState(false),
    [matching, info] = useState(''),
    [busy, wait] = useState(false),
    [matches, similar] = useState<Match[]>([]),
    [done, finish] = useState<{ code: string; supported?: boolean }>()
  const aiJob = useAction()
  const [voiceBusy, setVoiceBusy] = useState(false)
  const revision = useRef(0),
    sources = useRef<FieldSource>({})
  const { category, severity, title, description } = fields
  function change(values: Partial<Fields>, source: NonNullable<FieldSource['category']>) {
    const edits: Partial<Fields> = {}
    for (const k of Object.keys(values) as (keyof Fields)[]) {
      if (source !== 'manual' && sources.current[k] === 'manual') continue
      edits[k] = values[k]
      sources.current[k] = source
    }
    setFields((old) => ({ ...old, ...edits }))
  }
  function resetPhoto() {
    revision.current++
    aiJob.reset()
    analysis(undefined)
    setFields(clearPhoto(fields, sources.current))
    similar([])
  }
  function analyze() {
    if (
      !files.length ||
      !confirm(
        'Send up to three selected photographs to ' +
          d.service.provider +
          '? Confirm that they contain no personal information.',
      )
    )
      return
    const version = revision.current
    void aiJob.run(async (signal) => {
      const [hashes, ids] = await Promise.all([photoHashes(files), upload(files.slice(0, 3), signal)])
      signal.throwIfAborted()
      const data = await postAI<Omit<PhotoReview, 'hashes'>>(
        'analyze',
        { consent: true, refresh: !!ai, photos: ids },
        signal,
      )
      if (signal.aborted || version !== revision.current) return
      analysis({ ...data, hashes })
      const r = data.result
      if (r.relevantImage)
        change(
          {
            category: r.category,
            severity: r.severity,
            description: r.description,
            title: r.suggestedTitle,
          },
          'photo',
        )
      else {
        const previous = { ...sources.current }
        const obsolete: Partial<Fields> = {}
        if (previous.title === 'photo') obsolete.title = ''
        if (previous.description === 'photo') obsolete.description = ''
        change({ ...obsolete, category: 'Other', severity: 'Low' }, 'photo')
      }
    })
  }
  const controls = (
    <>
      <div className="between">
        <Button
          type="button"
          variant="outline"
          disabled={!files.length || !d.ai || aiJob.busy || voiceBusy || busy}
          onClick={analyze}
        >
          {ai ? 'Regenerate suggestions' : 'Analyze with AI'}
        </Button>
        <ServiceStatus />
      </div>
      {aiJob.status}
      {ai && (
        <>
          <Review a={ai.result} />
          <div className="between">
            <small>
              {ai.model} ·{' '}
              {ai.result.relevantImage
                ? 'Review the editable fields in Classification. Manual edits take priority.'
                : 'No issue suggested. Check your manual entries.'}
            </small>
            <button disabled={aiJob.busy || voiceBusy} onClick={resetPhoto}>
              Dismiss
            </button>
          </div>
        </>
      )}
    </>
  )
  const payload = {
    title,
    asset: asset || undefined,
    coordinates: xy,
    category,
    severity,
    description,
    analysisId: ai?.result.relevantImage ? ai.id : undefined,
  }
  const job: Job = {
    key,
    files,
    owner: d.user._id,
    path: 'issues',
    payload,
    sources: { ...sources.current },
    review: ai,
  }
  useEffect(() => {
    const id = query.get('draft')
    if (!id) {
      restore(false)
      return
    }
    let cancelled = false
    async function load() {
      const j = await jobs.get(id!)
      if (!j || j.owner !== d.user._id || j.path !== 'issues') throw Error('Draft unavailable')
      const review = j.review
      const valid =
        review &&
        j.files.length > 0 &&
        review.id &&
        (!review.result.relevantImage || j.payload.analysisId === review.id) &&
        JSON.stringify(review.hashes) === JSON.stringify(await photoHashes(j.files).catch(() => []))
      if (cancelled) return
      const p = j.payload as zReport
      const saved = {
        category: p.category,
        severity: p.severity,
        description: p.description,
        title: p.title || '',
      }
      sources.current = j.sources ?? {
        category: 'manual',
        severity: 'manual',
        description: 'manual',
        title: 'manual',
      }
      choose(p.asset || '')
      setKey(j.key)
      set(p.coordinates)
      photos(j.files)
      setFields(valid ? saved : clearPhoto(saved, sources.current))
      if (valid) analysis(review)
      else if (review || p.analysisId) toast('Photo review expired. Analyze again or continue manually.')
    }
    void load()
      .catch(() => {
        if (!cancelled) toast('Could not restore this draft.')
      })
      .finally(() => {
        if (!cancelled) restore(false)
      })
    return () => {
      cancelled = true
    }
  }, [query, d.user._id])
  const run = (fn: () => Promise<unknown>) => {
    wait(true)
    void attempt(fn).finally(() => wait(false))
  }
  async function proceed() {
    if (step === 0 && !asset && navigator.geolocation && navigator.permissions) {
      const permission = await navigator.permissions.query({ name: 'geolocation' }).catch(() => null)
      if (
        permission?.state === 'granted' ||
        (permission?.state === 'prompt' &&
          confirm(
            'Use your current GPS position for this report? You can also choose a point manually.',
          ))
      )
        gps(set)
    }
    if (step === 2) {
      if (description.trim().length < 5) return toast('Describe the problem in at least 5 characters')
      report.parse({ ...payload, key, photos: [] })
      info('')
      if (navigator.onLine) {
        try {
          const response = await request('duplicates', { ...payload, key, semantic })
          similar(await response.json())
          if (response.headers.get('X-Aqua-Matching'))
            info('AI matching unavailable. Showing location and category matches.')
        } catch {
          similar([])
          info('Matching is unavailable. You may still file a separate report.')
        }
      } else similar([])
    }
    go(step + 1)
  }
  function send(support?: string) {
    run(async () => {
      const entry = { ...job, payload: { ...job.payload, support } }
      if (!navigator.onLine) {
        await jobs.put(entry)
        toast('Queued for synchronization')
        nav('/sync')
        return
      }
      try {
        finish(await sendJob(entry))
      } catch (e) {
        if (e instanceof TypeError) {
          await jobs.put(entry)
          nav('/sync')
        } else throw e
      }
    })
  }
  if (restoring)
    return (
      <div className="skeleton" role="status">
        Restoring draft…
      </div>
    )
  if (done)
    return (
      <Panel className="narrow center">
        <CheckCircle className="success" />
        <h1>{done.supported ? 'Evidence received' : 'Report submitted'}</h1>
        <p>Tracking ID · {done.code}</p>
        <Button asChild>
          <Link to={done.supported ? '/dashboard' : '/issues/' + done.code}>
            {done.supported ? 'Dashboard' : 'Track report'}
          </Link>
        </Button>
      </Panel>
    )
  return (
    <div className="narrow">
      <Title
        title="Report an issue"
        sub={
          'Step ' + (step + 1) + ' of 4 · ' + ['Evidence', 'Location', 'Classification', 'Review'][step]
        }
      >
        <Button
          variant="outline"
          disabled={busy || aiJob.busy || voiceBusy}
          onClick={() =>
            run(async () => {
              await jobs.put({ ...job, draft: true })
              toast('Draft saved')
              nav('/sync')
            })
          }
        >
          Save draft
        </Button>
      </Title>
      <div className="progress">
        <div style={{ width: (step + 1) * 25 + '%' }} />
      </div>
      <Panel className="stack">
        {step === 0 && (
          <>
            <h2>Add photographs</h2>
            <p>
              Show the affected area without faces or personal details. Up to 5 images, 6 MB each. Photos
              are optional.
            </p>
            <Upload
              files={files}
              set={(f) => {
                resetPhoto()
                photos(f)
              }}
            />
            {files.length > 0 && controls}
          </>
        )}
        {step === 1 && (
          <>
            {query.get('asset') && !station(d, query.get('asset')!) && (
              <p role="alert">
                Unknown asset code. Select a registered asset or confirm an unregistered location.
              </p>
            )}
            <label>
              Campus asset
              <select
                value={asset}
                onChange={(e) => {
                  choose(e.target.value)
                  set(station(d, e.target.value)?.location.coordinates || xy)
                }}
              >
                <option value="">Unregistered location</option>
                {active(d).map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
            </label>
            <p>Click the map or drag the pin to adjust the report location.</p>
            <Picker xy={xy} set={set} />
          </>
        )}
        {step === 2 && (
          <>
            <h2>What did you see?</h2>
            {controls}
            <VoiceInput
              disabled={busy || aiJob.busy}
              onBusy={setVoiceBusy}
              apply={(v) => {
                const f = v.fields
                change(
                  f
                    ? {
                        title: f.suggestedTitle,
                        category: f.category,
                        severity: f.severity,
                        description: f.description || v.transcript,
                      }
                    : { description: v.transcript },
                  'voice',
                )
              }}
              choose={(id) => {
                choose(id)
                set(station(d, id)?.location.coordinates || xy)
              }}
            />
            <label>
              Complaint title
              <input
                value={title}
                maxLength={120}
                placeholder="Short issue title"
                onChange={(e) => change({ title: e.target.value }, 'manual')}
              />
            </label>
            <div className="two">
              <label>
                Category
                <select
                  value={category}
                  onChange={(e) => change({ category: e.target.value }, 'manual')}
                >
                  <Options items={categories} />
                </select>
              </label>
              <label>
                Severity
                <select
                  value={severity}
                  onChange={(e) => change({ severity: e.target.value }, 'manual')}
                >
                  <Options items={levels} />
                </select>
              </label>
            </div>
            <label>
              Description
              <textarea
                maxLength={2000}
                value={description}
                onChange={(e) => change({ description: e.target.value }, 'manual')}
              />
            </label>
            {d.ai && (
              <label>
                <input type="checkbox" checked={semantic} onChange={(e) => enable(e.target.checked)} />
                Compare redacted text with {d.service.provider} for similar reports
              </label>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <h2>
              {category} · {severity}
            </h2>
            {title && <b>{title}</b>}
            <p>{description}</p>
            {matching && <p role="alert">{matching}</p>}
            <p>
              {asset || 'Unregistered'} · {xy.map((n) => n.toFixed(6)).join(', ')} · {files.length}{' '}
              photos
            </p>
            {matches.length > 0 ? (
              <>
                <h3>Possible duplicates</h3>
                <p>Support a match with this evidence or submit a separate report.</p>
                {matches.map((m) => (
                  <div className="list" key={m.code}>
                    {m.photo && <img className="thumb" src={photo(m.photo)} />}
                    <b>
                      {m.code} · {m.category}
                    </b>
                    <p>{m.description}</p>
                    <span>{m.reason}</span>
                    <small>
                      {m.metres} m · {m.status} · {time(m.createdAt)}
                    </small>
                    <Button variant="outline" disabled={busy} onClick={() => send(m.code)}>
                      Support with evidence
                    </Button>
                  </div>
                ))}
              </>
            ) : (
              <p>
                {navigator.onLine
                  ? matching
                    ? ''
                    : 'No nearby matches found.'
                  : 'Offline · nearby matching unavailable.'}
              </p>
            )}
          </>
        )}
        <div className="between">
          {step > 0 ? (
            <Button
              variant="outline"
              disabled={busy || aiJob.busy || voiceBusy}
              onClick={() => go(step - 1)}
            >
              Back
            </Button>
          ) : (
            <Link to="/scan">Scan asset QR</Link>
          )}
          <Button
            disabled={busy || aiJob.busy || voiceBusy}
            onClick={() => (step === 3 ? send() : run(proceed))}
          >
            {busy
              ? 'Working…'
              : step === 3
                ? navigator.onLine
                  ? 'Submit report'
                  : 'Queue report'
                : 'Continue'}
            <ArrowRight />
          </Button>
        </div>
      </Panel>
    </div>
  )
}
type zReport = ReturnType<typeof report.parse>
export function Scanner() {
  const ref = useRef<HTMLVideoElement>(null),
    nav = useNavigate(),
    [message, set] = useState('Allow camera access to scan a label.')
  useEffect(() => {
    let stop: (() => void) | undefined,
      cancelled = false
    import('@zxing/browser')
      .then(async ({ BrowserQRCodeReader }) => {
        if (cancelled) return
        const reader = new BrowserQRCodeReader()
        const controls = await reader.decodeFromVideoDevice(undefined, ref.current!, (result) => {
          const id = result?.getText().match(/\/assets\/([A-Z0-9-]+)$/)?.[1]
          if (id && !cancelled) nav('/assets/' + id)
        })
        stop = () => controls.stop()
        if (cancelled) stop()
      })
      .catch(() => set('Camera unavailable. Enter the code instead.'))
    return () => {
      cancelled = true
      stop?.()
    }
  }, [nav])
  return (
    <Panel className="narrow stack">
      <h2>
        <ScanLine /> Scan asset label
      </h2>
      <p>{message}</p>
      <video ref={ref} />
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          nav('/assets/' + String(new FormData(e.currentTarget).get('code')).toUpperCase())
        }}
      >
        <input required name="code" pattern="[a-zA-Z0-9\-]+" placeholder="DRN-001" />
        <Button>Open asset</Button>
      </form>
    </Panel>
  )
}
let syncing = false
export async function sync(owner: string, manual = false) {
  if (syncing || !navigator.onLine) return
  syncing = true
  try {
    const list = (await jobs.where('owner').equals(owner).toArray()).filter(
      (j) => !j.draft && (manual || !j.error),
    )
    for (const [i, j] of list.entries()) {
      if (localStorage.getItem('account') !== owner) break
      toast('Syncing ' + (i + 1) + ' of ' + list.length)
      try {
        const result = await sendJob(j)
        toast('Synced ' + result.code)
      } catch (e) {
        await jobs.update(j.key, { error: (e as Error).message })
        toast('Sync needs review')
      }
    }
  } finally {
    syncing = false
    window.dispatchEvent(new Event('queue'))
  }
}
export function Queue() {
  const d = useData(),
    [list, set] = useState<Job[]>([])
  const owner = d.user._id
  useEffect(() => {
    const reload = () => {
      void jobs.where('owner').equals(owner).toArray().then(set)
    }
    reload()
    window.addEventListener('queue', reload)
    return () => window.removeEventListener('queue', reload)
  }, [owner])
  return (
    <>
      <Title title="Offline drafts & sync" sub={list.length + ' local items'}>
        <Button disabled={!navigator.onLine} onClick={() => sync(owner, true)}>
          <CloudUpload />
          Sync now
        </Button>
      </Title>
      <Panel>
        {!list.length && <p>All caught up.</p>}
        {list.map((j) => (
          <div key={j.key} className="list">
            <b>
              {j.path} · {String(j.payload.asset || 'New location')}
            </b>
            <span>
              {j.error || (j.draft ? 'Draft' : 'Waiting to sync')} · {j.files.length} photos
            </span>
            <div className="row">
              {j.path === 'issues' && <Link to={'/report?draft=' + j.key}>Edit</Link>}
              {j.path === 'inspections' && j.error && (
                <button
                  onClick={() =>
                    attempt(async () => {
                      if (
                        confirm(
                          'Latest condition is ' +
                            station(d, String(j.payload.asset))?.condition +
                            '. Apply this inspection on top?',
                        )
                      ) {
                        await jobs.update(j.key, {
                          payload: {
                            ...j.payload,
                            version: station(d, String(j.payload.asset))?.version,
                          },
                        })
                        await sync(owner, true)
                      }
                    })
                  }
                >
                  Review conflict
                </button>
              )}
              <button
                onClick={async () => {
                  if (confirm('Discard this local item?')) {
                    await jobs.delete(j.key)
                    set(list.filter((i) => i !== j))
                  }
                }}
              >
                Discard
              </button>
            </div>
          </div>
        ))}
      </Panel>
    </>
  )
}
