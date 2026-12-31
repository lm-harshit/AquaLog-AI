import { useEffect, useState, useRef } from 'react'
import { Copy, Expand, LoaderCircle, RefreshCw, Sparkles, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import {
  type Brief,
  type Comparison,
  type Guidance,
  reportNames,
  type Service,
} from '../../shared/intelligence'
import { type Issue } from '../../shared/domain'
import { api, attempt, Button, Panel, photo, request, time, toast, useData } from './core'
import { csv, pdf } from './export'
export function useAction() {
  const ref = useRef<AbortController | null>(null),
    last = useRef<((signal: AbortSignal) => Promise<void>) | null>(null)
  const [busy, set] = useState(false),
    [error, fail] = useState('')
  useEffect(
    () => () => {
      ref.current?.abort()
    },
    [],
  )
  async function run(fn: (signal: AbortSignal) => Promise<void>) {
    if (ref.current) return
    last.current = fn
    const c = new AbortController()
    ref.current = c
    fail('')
    set(true)
    try {
      await fn(c.signal)
    } catch (e) {
      if (!c.signal.aborted)
        fail(
          e instanceof TypeError ? 'Connection unavailable. Retry when online.' : (e as Error).message,
        )
    } finally {
      if (ref.current === c) {
        ref.current = null
        set(false)
      }
    }
  }
  function reset() {
    ref.current?.abort()
    ref.current = null
    last.current = null
    fail('')
    set(false)
  }
  const status = busy ? (
    <div className="aiPending between" role="status">
      <span>
        <LoaderCircle /> Processing…
      </span>
      <button type="button" onClick={() => ref.current?.abort()}>
        Cancel
      </button>
    </div>
  ) : error ? (
    <div className="aiError between" role="alert">
      {error}
      <button type="button" onClick={() => last.current && run(last.current)}>
        <RefreshCw /> Retry
      </button>
    </div>
  ) : null
  return { run, busy, status, reset, cancel: () => ref.current?.abort() }
}
export async function postAI<T>(path: string, body: unknown, signal: AbortSignal): Promise<T> {
  const result = await (await request('ai/' + path, body, 'POST', true, signal)).json()
  signal.throwIfAborted()
  return result
}
export function ServiceStatus() {
  const d = useData(),
    [state, set] = useState<Service>(),
    job = useAction()
  const info = state || d.service
  if (!d.ai) return <small>AI unavailable · manual tools remain available.</small>
  return (
    <div>
      {job.status}
      <button
        className="aiLabel"
        type="button"
        title="Check provider availability"
        disabled={job.busy}
        onClick={() =>
          job.run(async (signal) =>
            set(await (await request('ai/status?verify=1', undefined, 'GET', true, signal)).json()),
          )
        }
      >
        <Sparkles /> {info.provider} · {info.state} <RefreshCw />
      </button>
    </div>
  )
}
export function CopyText({ text }: { text: string }) {
  return (
    <button
      type="button"
      className="textlink"
      onClick={() =>
        attempt(async () => {
          await navigator.clipboard.writeText(text)
          toast('Copied')
        })
      }
    >
      <Copy /> Copy
    </button>
  )
}
export function GuidanceBox({ issue, asset }: { issue?: Issue; asset?: string }) {
  const d = useData(),
    job = useAction(),
    [value, set] = useState<Guidance>()
  const label = asset ? 'Explain Risk with AI' : 'Get AI Maintenance Guidance'
  const hasImage = issue && (issue.photos.length || issue.before.length)
  function run(refresh = false) {
    if (
      hasImage &&
      !confirm(
        'Send the latest report photo and redacted task details to ' +
          d.service.provider +
          ' for advisory guidance?',
      )
    )
      return
    void job.run(async (signal) =>
      set(
        await postAI(
          asset ? 'risk' : 'guidance',
          { code: asset || issue?.code, consent: !!hasImage, refresh },
          signal,
        ),
      ),
    )
  }
  return (
    <div className="aiBox stack">
      <div className="between">
        <Button
          type="button"
          variant="outline"
          disabled={(!d.ai && !asset) || job.busy}
          onClick={() => run(!!value)}
        >
          <Sparkles />
          {value?.fallback ? 'Retry explanation' : value ? 'Regenerate suggestions' : label}
        </Button>
        <ServiceStatus />
      </div>
      {job.status}
      {value && (
        <>
          <div className="between">
            <b>
              {value.fallback
                ? 'Rule-based explanation · AI unavailable or response failed validation'
                : asset
                  ? 'AI-generated explanation · ' + value.model
                  : 'AI-selected guidance · ' + value.model}
            </b>
            <CopyText
              text={Object.entries(value.sections)
                .map(([k, v]) => [k, ...v].join('\n'))
                .join('\n')}
            />
          </div>
          {Object.entries(value.sections).map(([k, v]) => (
            <div key={k}>
              <strong>{k}</strong>
              {v.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          ))}
          <small>Advisory only · confirm with the facilities supervisor.</small>
        </>
      )}
    </div>
  )
}
export function TaskGuidance() {
  const d = useData(),
    [code, set] = useState(''),
    list = d.issues.filter((i) => ['Assigned', 'In Progress'].includes(i.status))
  const task = list.find((i) => i.code === code) ?? list[0]
  if (!task)
    return (
      <Panel title="Maintenance guidance" className="mt-5">
        <small>Guidance becomes available when you have an assigned or in-progress task.</small>
      </Panel>
    )
  return (
    <Panel title="Maintenance guidance" className="mt-5">
      <select aria-label="Guidance task" value={task.code} onChange={(e) => set(e.target.value)}>
        {list.map((i) => (
          <option key={i.code} value={i.code}>
            {i.code} · {i.category}
          </option>
        ))}
      </select>
      <GuidanceBox issue={task} key={task.code + task.updatedAt} />
    </Panel>
  )
}
type Saved = { before: string; after: string; model: string; at: string; result: Comparison }
export function Evidence({ issue: i }: { issue: Issue }) {
  const d = useData(),
    admin = d.user.role === 'ADMIN',
    job = useAction(),
    dialog = useRef<HTMLDialogElement>(null)
  const originals = [...i.before, ...i.photos]
  const [before, pick] = useState(originals[0]),
    [after, select] = useState(i.after.at(-1)),
    [expanded, view] = useState(''),
    [comparison, set] = useState<Saved>()
  const history = useQuery({
    queryKey: ['comparison', i.code],
    queryFn: () => api<Saved[]>('ai/compare/' + i.code),
    enabled: admin,
  })
  const current = comparison ?? history.data?.find((r) => r.before === before && r.after === after)
  const result = current?.result
  function image(
    label: string,
    options: string[],
    id: string | undefined,
    change: (key: string) => void,
  ) {
    return (
      <div className="stack">
        <div className="between">
          <b>{label}</b>
          {options.length > 1 && (
            <select
              aria-label={label + ' evidence'}
              value={id}
              onChange={(e) => {
                job.reset()
                change(e.target.value)
                set(undefined)
              }}
              disabled={job.busy}
            >
              {options.map((v, j) => (
                <option key={v} value={v}>
                  Photo {j + 1}
                </option>
              ))}
            </select>
          )}
        </div>
        {id ? (
          <button
            className="evidencePhoto"
            aria-label={'Expand ' + label}
            onClick={() => {
              view(id)
              dialog.current?.showModal()
            }}
          >
            <img alt={label} src={photo(id)} />
            <Expand />
          </button>
        ) : (
          <small>No photo attached</small>
        )}
      </div>
    )
  }
  return (
    <Panel title="Evidence" className="stack">
      <div className="evidencePair">
        {image('Before', originals, before, pick)}
        {image('After', i.after, after, select)}
      </div>
      <dialog className="zoomPhoto" ref={dialog}>
        <button aria-label="Close photo" onClick={() => dialog.current?.close()}>
          <X />
        </button>
        {expanded && <img src={photo(expanded)} alt="Expanded evidence" />}
      </dialog>
      {admin && i.status === 'Pending Verification' && (
        <>
          <Button
            variant="outline"
            disabled={!before || !after || !d.ai || job.busy}
            onClick={() => {
              if (
                confirm(
                  'Send the selected BEFORE and AFTER images to ' +
                    d.service.provider +
                    ' for visual review?',
                )
              )
                void job.run(async (signal) => {
                  set(
                    await postAI(
                      'compare',
                      { code: i.code, before, after, consent: true, refresh: !!result },
                      signal,
                    ),
                  )
                  void history.refetch()
                })
            }}
          >
            <Sparkles />
            {result ? 'Regenerate comparison' : 'Compare Before & After with AI'}
          </Button>
          {!before || !after ? (
            <small>Comparison requires both photos. You can request additional evidence.</small>
          ) : (
            <ServiceStatus />
          )}
          {job.status}
        </>
      )}
      {admin && result && (
        <div className="aiBox stack">
          <div className="between">
            <b>AI comparison · {current?.model}</b>
            <CopyText text={Object.values(result).join('\n')} />
          </div>
          <small>
            {time(current?.at)} · {result.imagesComparable ? 'Comparable views' : 'Comparison limited'}
          </small>
          <h3>{result.workAssessment}</h3>
          <p>{result.sameLocationAssessment}</p>
          {Object.entries({
            Before: result.beforeObservations,
            After: result.afterObservations,
            'Visible improvements': result.visibleImprovements,
            'Remaining issues': result.remainingIssues,
            Uncertainties: result.uncertainties,
          }).map(([k, v]) => (
            <div key={k}>
              <b>{k}</b>
              <p>{v.join(' ') || 'None reported'}</p>
            </div>
          ))}
          <strong>{result.recommendedDecision}</strong>
          <p>{result.reasoningSummary}</p>
          <small>Advisory only. An administrator must decide.</small>
        </div>
      )}
      {admin && history.isError && (
        <button type="button" onClick={() => void history.refetch()}>
          Retry comparison history
        </button>
      )}
      {admin && !!history.data?.length && (
        <details>
          <summary>Comparison history</summary>
          {history.data.map((r) => (
            <p key={r.at}>
              {time(r.at)} · {r.result.workAssessment} · {r.result.reasoningSummary}
            </p>
          ))}
        </details>
      )}
    </Panel>
  )
}
export function AIReports() {
  const d = useData(),
    job = useAction(),
    [report, set] = useState<Brief>()
  const history = useQuery({ queryKey: ['ai-reports'], queryFn: () => api<Brief[]>('ai/reports') })
  function generate(title: string, refresh = false) {
    void job.run(async (signal) => {
      set(await postAI('reports', { title, refresh }, signal))
      void history.refetch()
    })
  }
  const name = (d.demo ? 'DEMO - ' : '') + (report?.title || 'Report')
  return (
    <Panel className="stack mb-5" title="AI reports" action={<ServiceStatus />}>
      <p>
        Campus-wide summaries use the selected reporting period. Maintenance and impact summaries cover
        the last 30 days.
      </p>
      <div className="row">
        {reportNames.map((title) => (
          <Button
            key={title}
            variant="outline"
            disabled={job.busy || !d.ai}
            onClick={() => generate(title)}
          >
            <Sparkles />
            Generate {title}
          </Button>
        ))}
      </div>
      {job.status}
      {history.isLoading && <small role="status">Loading saved reports…</small>}
      {history.isError && <button onClick={() => void history.refetch()}>Retry report history</button>}
      {history.data?.length === 0 && !report && <small>No saved AI reports yet.</small>}
      {history.data?.length ? (
        <label>
          Previous AI reports
          <select
            disabled={job.busy}
            value={report?.at || ''}
            onChange={(e) => {
              job.reset()
              set(history.data?.find((r) => r.at === e.target.value))
            }}
          >
            <option value="">Select a report</option>
            {history.data.map((r) => (
              <option key={r.at} value={r.at}>
                {r.title} · {time(r.at)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {report && (
        <div className="aiBox stack">
          <div className="between">
            <h3>{name}</h3>
            <CopyText text={report.summary} />
          </div>
          <small>
            {time(report.at)} · {report.model} · Verified figures with AI-selected priorities
          </small>
          <div className="proseLines">{report.summary}</div>
          <div className="row">
            <Button disabled={!d.ai || job.busy} onClick={() => generate(report.title, true)}>
              Regenerate
            </Button>
            <Button
              variant="outline"
              onClick={() => attempt(() => pdf(name, report.table, report.summary))}
            >
              Save AI report PDF
            </Button>
            <Button variant="outline" onClick={() => csv(name, report.table)}>
              Export source CSV
            </Button>
          </div>
        </div>
      )}
    </Panel>
  )
}
