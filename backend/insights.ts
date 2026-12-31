import { z } from 'zod'
import { dateKey, day, metrics, finished, type User, type Issue, type Asset } from '../shared/domain.js'
import {
  actions,
  maintenanceProfile,
  precautions,
  reportNames,
  type Brief,
} from '../shared/intelligence.js'
import { Inspections, Issues, Reports, settingsData } from './models.js'
import { inventory, weather } from './services.js'
import { forecastRain, contributors } from './risk.js'
import { imageBytes } from './evidence.js'
import { now } from './config.js'
import { availability, models, selected, structured, safeText, fingerprint, cached } from './provider.js'
const choice = z.enum(Object.keys(actions) as [keyof typeof actions, ...(keyof typeof actions)[]])
const choices = z.array(choice).min(1).max(5)
const plan = z.object({ checklist: choices, interventions: choices, verify: choices, escalate: choices })
const render = (items: (keyof typeof actions)[]) => [...new Set(items)].map((k) => actions[k])
function rainLine(rain: number | null) {
  return rain === null
    ? 'Rain forecast unavailable or stale.'
    : 'Forecast rain today ' + rain + ' mm. This is an advisory.'
}
const rounded = (value: number | null) =>
  value === null ? 'insufficient data' : value.toFixed(1) + ' hours'
// The model composes a short explanation with fact slots. Only the server can fill a slot.
export async function riskExplanation(a: Asset, refresh: boolean, signal: AbortSignal) {
  const [config, w, issues, last, visits] = await Promise.all([
    settingsData(),
    weather(),
    Issues.find({ asset: a.code }, 'createdAt category status resolution response').lean(),
    Inspections.findOne({ asset: a.code }, 'at condition').sort({ at: -1 }).lean(),
    Inspections.countDocuments({ asset: a.code }),
  ])
  const recent = issues.filter((x) => Date.parse(x.createdAt) >= Date.parse(a.risk.at) - 90 * day)
  const counts = new Map<string, number>()
  for (const i of recent) counts.set(i.category, (counts.get(i.category) || 0) + 1)
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]
  const resolutions = issues.flatMap((i) => (i.resolution ? [i.resolution] : [])).sort()
  const factors = contributors(a.risk, config.weights)
  const weighted = factors.filter((f) => f.points > 0)
  const bands: Record<string, string> = {
    Low: '0–24',
    Moderate: '25–49',
    High: '50–74',
    Critical: '75–100',
  }
  const score =
    a.risk.group === 'Insufficient data'
      ? 'insufficient data for a risk classification'
      : a.risk.score + '/100, in the ' + a.risk.group + ' band (' + bands[a.risk.group] + ')'
  const drivers =
    weighted
      .slice(0, 2)
      .map((f) => f.label + ' (' + f.points.toFixed(1) + ' points)')
      .join(' and ') || 'no positive weighted inputs'
  const pattern =
    recent.length + ' reports in 90 days' + (top ? ', including ' + top[1] + ' for ' + top[0] : '')
  const active = issues.filter((i) => !finished(i.status)).length + ' unresolved complaints'
  const inspection =
    visits +
    ' inspections' +
    (last
      ? ', most recently ' + dateKey(Date.parse(last.at)) + ' (' + last.condition + ')'
      : ' on record')
  const work =
    resolutions.length +
    ' verified resolutions' +
    (resolutions.length ? ', latest ' + dateKey(Date.parse(resolutions.at(-1)!)) : '')
  const rain = rainLine(forecastRain(w))
  const facts = { score, drivers, pattern, active, inspection, work, rain }
  const reasons: Record<string, string> = {
    history: pattern,
    active: active + ', inspection condition ' + a.condition,
    rain: rain,
    recurrence:
      top && top[1] > 1
        ? top[0] + ' occurred ' + top[1] + ' times in 90 days'
        : 'no repeated category in 90 days',
    overdue: 'next inspection ' + a.next + ', scheduled every ' + a.frequency + ' days',
  }
  const details = factors.map(
    (f) =>
      f.label +
      ' · ' +
      (f.value === null
        ? 'unavailable, excluded'
        : f.points.toFixed(1) + ' points (weight ' + f.weight + ')') +
      ' · ' +
      reasons[f.key],
  )
  const profile = maintenanceProfile(top?.[0])
  const renderRisk = (text: string, advice: (keyof typeof actions)[], fallback = false) => {
    const narrative = text.replace(
      /\{(score|drivers|pattern|active|inspection|work)\}/g,
      (_, k: keyof typeof facts) => facts[k],
    )
    return {
      model: fallback ? 'Local rules' : models.text,
      fallback,
      sections: {
        'Why this rating': [a.name + ' · ' + a.code + '. ' + narrative],
        'Rule-based contributors': details,
        'Records reviewed': [
          pattern + '. ' + active + '.',
          inspection + '. Next due ' + a.next + '.',
          work + '.',
        ],
        Rainfall: [rain],
        'Preventive actions': [profile.action, ...render(advice)],
        Precautions: [precautions],
      },
    }
  }
  const fallback = () =>
    renderRisk(
      'The weighted result is {score}. The main contributors are {drivers}. Records show {pattern} and {active}.',
      ['records', 'revisit'],
      true,
    )
  if (!availability().configured) return fallback()
  try {
    return await cached(
      fingerprint('risk-v3', models.text, a.code, a.name, a.next, JSON.stringify([facts, details])),
      async () => {
        const schema = z.object({ explanation: z.string().max(350), prevent: choices }).strict()
        const prompt =
          'Write a natural-language risk explanation using unmodified curly-brace slots. Compose three sentences, each ending in a period. For sentence one start with "The weighted result is " or "This asset scores " then {score}. For sentence two use "The main contributors are {drivers}." or "The largest contributions come from {drivers}." For sentence three use "Records show " or "The site has " then two distinct relevant slots from {pattern}, {active}, {inspection}, {work} joined with " and ". Return the slots literally, never substitute values. Select preventive keys from the catalog. ' +
          JSON.stringify({ facts, details, catalog: actions })
        const output = await structured(schema, prompt, [], selected, signal)
        const valid =
          /^(?:The weighted result is|This asset scores) \{score\}\. (?:The main contributors are|The largest contributions come from) \{drivers\}\. (?:Records show|The site has) \{(pattern|active|inspection|work)\} and \{(pattern|active|inspection|work)\}\.$/.exec(
            output.explanation,
          )
        if (!valid || valid[1] === valid[2]) throw Error('Ungrounded explanation')
        return renderRisk(output.explanation, output.prevent)
      },
      300000,
      refresh,
    )
  } catch {
    signal.throwIfAborted()
    return fallback()
  }
}
export async function guidance(
  user: User,
  a: Asset | undefined,
  i: Issue | undefined,
  includePhoto: boolean,
  refresh: boolean,
  signal: AbortSignal,
) {
  if (!i && a) return riskExplanation(a, refresh, signal)
  const profile = maintenanceProfile(i?.category)
  const w = await weather(),
    rain = forecastRain(w)
  const images: Buffer[] = []
  const key = i?.photos.at(-1) ?? i?.before.at(-1)
  if (includePhoto && key) images.push(await imageBytes(user, key))
  const model = images.length ? models.vision : models.text
  const details = {
    type: a?.kind,
    condition: a?.health,
    inspectionDue: a?.next,
    score: a?.risk.score,
    factors: a?.risk.factors,
    rain,
    task: i && {
      category: i.category,
      priority: i.priority,
      description: safeText(i.description),
      history: i.history.map((h) => h.status).slice(-8),
    },
  }
  return cached(
    fingerprint(user._id, model, JSON.stringify(details), ...images),
    async () => {
      const advice = await structured(
        plan,
        'Choose the most relevant advisory checklist, interventions, escalation and verification steps by their exact action keys. Consider historical patterns, the latest weather, visible evidence and the supplied deterministic risk factors. Prefer safe observations and qualified personnel only. Catalog ' +
          JSON.stringify(actions) +
          ' Data ' +
          JSON.stringify({ details, profile }),
        images,
        selected,
        signal,
      )
      const sections: Record<string, string[]> = {}
      sections['Recommended response'] = [profile.action]
      sections['Rainfall'] = [rainLine(rain)]
      sections['Inspection checklist'] = render(advice.checklist)
      sections['Preventive actions'] = render(advice.interventions)
      sections['Equipment'] = [profile.equipment, actions.documentation, actions.inventory]
      sections['Precautions'] = [precautions]
      sections['Escalation'] = [
        ...new Set([profile.escalation, ...render([...advice.escalate, 'specialist'])]),
      ]
      sections['Before completion'] = render(advice.verify)
      return { model, sections }
    },
    300000,
    refresh,
  )
}
export async function brief(
  user: User,
  title: (typeof reportNames)[number],
  refresh: boolean,
  signal: AbortSignal,
) {
  const days = [1, 7, 30, 30, 30][reportNames.indexOf(title)],
    start = dateKey(Date.now() - (days - 1) * day)
  const since = new Date(start + 'T00:00:00+05:30').toISOString(),
    prior = new Date(Date.parse(since) - days * day).toISOString()
  const [assets, items, visits, w] = await Promise.all([
    inventory(),
    Issues.find(
      { createdAt: { $gte: prior } },
      'code category priority status asset createdAt resolution response staff',
    )
      .sort({ createdAt: -1 })
      .lean(),
    Inspections.find({ at: { $gte: prior } }, 'condition at').lean(),
    weather(),
  ])
  const rows = items.filter((i) => i.createdAt >= since),
    m = metrics(rows)
  const critical = assets
    .filter((a) => a.health === 'Critical' && /drain|channel/i.test(a.kind))
    .map((a) => a.code)
  const blocked = assets
    .map((a) => ({
      code: a.code,
      n: rows.filter((i) => i.asset === a.code && i.category === 'Drain blockage').length,
    }))
    .filter((v) => v.n >= 2)
  const trend = (current: boolean) => {
    const logs = visits.filter((v) => v.at >= since === current)
    return logs.length
      ? logs.filter((v) => v.condition === 'Good').length + ' of ' + logs.length + ' inspections good'
      : 'insufficient inspection data'
  }
  const facts = [
    start + ' through ' + dateKey() + ' IST, by submission date.',
    m.total +
      ' complaints, ' +
      m.resolved +
      ' verified resolutions and ' +
      m.open +
      ' pending. Previous period volume ' +
      (items.length - rows.length) +
      '.',
    critical.length + ' critical drainage assets now. ' + critical.slice(0, 12).join(', '),
    'Repeated blockages in this period · ' +
      (blocked.map((x) => x.code + ' (' + x.n + ')').join(', ') || 'none recorded') +
      '.',
    'Assigned cases ' +
      rows.filter((i) => i.staff).length +
      '. Median first response ' +
      rounded(m.medianResponse) +
      '. Mean resolution ' +
      rounded(m.averageResolution) +
      '.',
    'Current period · ' + trend(true) + '. Previous period · ' + trend(false) + '.',
    rainLine(forecastRain(w)),
  ]
  const table = [
    ['Complaint', 'Asset', 'Category', 'Priority', 'Status', 'Submitted', 'Verified'],
    ...rows.map((i) => [
      i.code,
      i.asset || 'Unregistered',
      i.category,
      i.priority,
      i.status,
      i.createdAt,
      i.resolution || '',
    ]),
  ]
  return cached(
    fingerprint(user._id, models.text, title, JSON.stringify([facts, table])),
    async () => {
      const schema = z.object({
        highlights: z.array(z.number().int().min(1).max(6)).min(1).max(4),
        recommendations: choices,
        focus: z.enum(['water', 'resilience', 'climate']),
      })
      const selection = await structured(
        schema,
        'Compose a ' +
          title +
          '. Rank the most important facts by index 1 through 6, select preventative maintenance action keys from the catalog and choose the most relevant SDG focus. Never add unverified claims. ' +
          JSON.stringify({ facts, catalog: actions }),
        [],
        selected,
        signal,
      )
      const alignment = {
        water: 'SDG 6 · Review drainage condition and sanitation referrals.',
        resilience: 'SDG 11 · Prioritize reliable public infrastructure.',
        climate: 'SDG 13 · Plan inspections around forecast rainfall.',
      }
      const summary = [
        facts[0],
        ...[...new Set([...selection.highlights, 1, 2, 3, 4, 5, 6])].map((n) => facts[n]),
        'Recommended priorities',
        ...render(selection.recommendations),
        alignment[selection.focus],
        'Planning context only. No environmental improvement is inferred.',
      ].join('\n')
      const item: Brief = { owner: user._id, title, model: models.text, at: now(), summary, table }
      await Reports.create(item)
      return item
    },
    300000,
    refresh,
  )
}
