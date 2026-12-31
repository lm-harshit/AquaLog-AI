import { z } from 'zod'
import { dateKey, day, metrics, finished, type User, type Issue, type Asset } from '../shared/domain.js'
import { inventory, scope, weather } from './services.js'
import { Chats, Inspections, Issues } from './models.js'
import { availability, isGroq, selectTool, structured, safeText, selected } from './provider.js'
import { maintenanceProfile } from '../shared/intelligence.js'
import { check } from './config.js'
const descriptions = {
  getCampusHealthSummary: 'Campus condition and environmental summary',
  getTotalComplaints: 'Total complaints in scope',
  getCriticalAssets: 'Critical campus assets or drainage points',
  getPendingComplaints: 'Open and pending reports',
  getResolvedComplaints: 'Verified resolutions by resolution date',
  getMyComplaints: 'Complaints filed by the current person',
  getAssignedTasks: 'Maintenance assignments',
  getComplaintDetails: 'Details for one complaint ID',
  getAssetDetails: 'Condition and schedule of a named asset or code',
  getInspectionHistory: 'Recent authorized inspections',
  getMaintenancePerformance: 'Response and resolution performance',
  getWeatherForecast: 'Rainfall and weather forecast',
  getRiskSummary: 'Risk factors, high risk drains and priority inspections before rain',
  getRecurringIssues: 'Highest complaint counts by location or repeated blockages',
  getRecentActivity: 'Latest updates to visible work',
  getComplaintsByZone: 'All visible complaints for a named area',
}
type Tool = keyof typeof descriptions
const names = Object.keys(descriptions) as [Tool, ...Tool[]]
const argsSchema = z
  .object({
    period: z.enum(['all', 'today', 'week', 'month']).optional(),
    reference: z.string().max(80).optional(),
  })
  .strict()
const parameters = z.toJSONSchema(argsSchema, { target: 'draft-7' })
delete parameters.$schema
export function toolsFor(u: User) {
  return names
    .filter(
      (n) =>
        !(u.role === 'STUDENT' && ['getMaintenancePerformance', 'getAssignedTasks'].includes(n)) &&
        !(u.role === 'MAINTENANCE' && n === 'getMyComplaints'),
    )
    .map((name) => ({
      type: 'function' as const,
      function: {
        name,
        description:
          descriptions[name] +
          '. Optional literal record code or campus location in reference. Use period for time filters.',
        parameters,
      },
    }))
}
function local(q: string): Tool {
  if (/AQ-\d/i.test(q)) return 'getComplaintDetails'
  if (/risk|before rain|prioriti/i.test(q)) return 'getRiskSummary'
  if (/recurr|frequent|highest|blockage/i.test(q)) return 'getRecurringIssues'
  if (/critical|urgent/i.test(q)) return 'getCriticalAssets'
  if (/weather|\brain\b/i.test(q)) return 'getWeatherForecast'
  if (/inspect/i.test(q)) return 'getInspectionHistory'
  if (/resolved/i.test(q)) return 'getResolvedComplaints'
  if (/pending|open/i.test(q)) return 'getPendingComplaints'
  if (/assign|tasks/i.test(q)) return 'getAssignedTasks'
  if (/performance/i.test(q)) return 'getMaintenancePerformance'
  if (/recent/i.test(q)) return 'getRecentActivity'
  if (/my (reports|complaints)/i.test(q)) return 'getMyComplaints'
  if (/complaints|reports/i.test(q)) return 'getTotalComplaints'
  return 'getCampusHealthSummary'
}
const ref = (a: Asset) => '[' + a.code + '](/assets/' + a.code + ')'
const link = (i: Issue) => '[' + i.code + '](/issues/' + i.code + ')'
const plain = (s: string) => safeText(s).replace(/[^\p{L}\p{N} .,-]/gu, ' ')
export const threadFilter = (thread: string) =>
  thread === 'default' ? { $or: [{ thread: 'default' }, { thread: { $exists: false } }] } : { thread }
const normalized = (s: string) =>
  ' ' +
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim() +
  ' '
const links = (s: string, kind: string) => [
  ...new Set(Array.from(s.matchAll(new RegExp('/' + kind + '/([A-Z0-9-]+)\\)', 'g')), (m) => m[1])),
]
export async function answer(
  u: User,
  question: string,
  signal?: AbortSignal,
  thread?: string,
  emit?: (s: string) => void,
) {
  const tools = toolsFor(u)
  const past = thread
    ? await Chats.find({ owner: u._id, role: u.role, ...threadFilter(thread) }, 'question answer')
        .sort({ at: -1, _id: -1 })
        .limit(6)
        .lean()
    : []
  const q = question.toLowerCase()
  const ordinal = q.match(/\b(first|second|third|fourth|fifth|last one)\b/)?.[1]
  const follow =
    !!ordinal ||
    /\b(it|its|that|those|this (?:asset|drain|complaint|case|site)|them|more details|previous complaints|maintenance action|when was|why is|what about)\b/.test(
      q,
    )
  const context = past
    .slice()
    .reverse()
    .map((m) => ({
      question: safeText(m.question).slice(0, 180),
      assets: links(m.answer, 'assets').length,
      complaints: links(m.answer, 'issues').length,
    }))
  const scopeLabel =
    u.role === 'STUDENT' ? 'Your reports' : u.role === 'MAINTENANCE' ? 'Assigned work' : 'Campus records'
  const prefix = '**' + scopeLabel + '**'
  emit?.(prefix)

  let tool = local(question),
    args: z.infer<typeof argsSchema> = {},
    notice = ''
  if (availability().configured) {
    try {
      const call = isGroq
        ? await selectTool(question, tools, signal, context)
        : await structured(
            z.object({ name: z.enum(names), args: argsSchema }),
            'Choose a read-only function for ' +
              JSON.stringify(safeText(question)) +
              ' from ' +
              JSON.stringify(tools.map((t) => t.function.name)),
            [],
            selected,
            signal,
          )
      check(
        tools.some((t) => t.function.name === call.name),
        403,
        'Unsupported tool',
      )
      args = argsSchema.parse(call.args)
      tool = call.name as Tool
    } catch (e) {
      if (signal?.aborted) throw e
      notice = 'AI routing unavailable. Showing a local record search.\n\n'
    }
  }
  if (!tools.some((t) => t.function.name === tool))
    return prefix + '\n\nThat view is unavailable for this role.'
  const period = /today/.test(q)
    ? 'today'
    : /month/.test(q)
      ? 'month'
      : /week/.test(q)
        ? 'week'
        : args.period
  const start =
    period === 'today'
      ? dateKey()
      : period === 'month'
        ? dateKey().slice(0, 7)
        : period === 'week'
          ? dateKey(Date.now() - 6 * day)
          : ''
  const relevant = (t?: string) => !start || (!!t && dateKey(Date.parse(t)) >= start)
  const assets = await inventory()
  const records = await Issues.find(
    scope(u),
    'code reporter staff status asset category deadline priority createdAt updatedAt resolution response',
  )
    .sort({ updatedAt: -1 })
    .lean()
  signal?.throwIfAborted()
  const mention = (s: string) => normalized(question).includes(normalized(s))
  const reference = args.reference?.trim()
  // A tool reference may disambiguate a literal name, never introduce an unseen record.
  const literal = reference && mention(reference) ? normalized(reference) : ''
  const exact = (s: string) => normalized(s) === literal
  const ranked = assets.slice().sort((a, b) => b.name.length - a.name.length)
  let specific =
    assets.find((a) => mention(a.code)) ||
    ranked.find((a) => exact(a.name)) ||
    ranked.find((a) => mention(a.name))
  const zones = [...new Set(assets.map((a) => a.zone))].sort((a, b) => b.length - a.length)
  const zone = specific ? undefined : (zones.find(exact) ?? zones.find(mention))
  let complaint = question.match(/\bAQ-\d{4}-[a-z\d]+\b/i)?.[0].toUpperCase()
  const directCode = question.match(/\b[a-z]+-\d+\b/i)?.[0]
  const unavailable =
    prefix + '\n\nNo accessible record matches that reference. Give a current asset or complaint code.'
  if (!specific && !complaint && directCode) return unavailable
  if (!specific && !complaint && !zone && !follow && literal && tool === 'getComplaintsByZone')
    return unavailable
  if (!specific && !complaint && !zone && follow) {
    // Ignore interleaved weather/summary turns but never replace an inaccessible target with another one.
    const previous = past.find((m) => /\/(?:assets|issues)\//.test(m.answer))?.answer ?? ''
    const assetRefs = links(previous, 'assets'),
      issueRefs = links(previous, 'issues')
    const preferIssue =
      issueRefs.length > 0 && (!assetRefs.length || !!ordinal || /\b(complaint|report|case)\b/.test(q))
    const refs = preferIssue ? issueRefs : assetRefs
    const index =
      ordinal === 'last one'
        ? refs.length - 1
        : Math.max(0, ['first', 'second', 'third', 'fourth', 'fifth'].indexOf(ordinal || ''))
    const code = refs[index]
    if (!code) return unavailable
    if (preferIssue) complaint = code
    else specific = assets.find((a) => a.code === code)
    if (!specific && !complaint) return unavailable
  }
  if (complaint) {
    const record = records.find((i) => i.code === complaint)
    if (!record) return unavailable
    if (/inspect|that drain|its asset|risk|maintenance action/.test(q)) {
      specific = assets.find((a) => a.code === record.asset)
      if (!specific) return unavailable
      complaint = undefined
    }
  }
  if (specific) {
    if (/inspect/.test(q) && !/before rain/.test(q)) tool = 'getInspectionHistory'
    else if (/previous complaints|complaint history|its complaints/.test(q)) tool = 'getComplaintsByZone'
    else if (/why|more details|that drain|maintenance action|recommend/.test(q)) tool = 'getAssetDetails'
  }
  if (!specific && !complaint && /critical/.test(q) && /asset|drain/.test(q)) tool = 'getCriticalAssets'
  if (!tools.some((t) => t.function.name === tool)) return unavailable
  const heading =
    prefix +
    (zone ? ' · ' + plain(zone) : '') +
    (specific ? ' · ' + ref(specific) : '') +
    (start ? ' · since ' + start : '') +
    '\n\n' +
    notice
  emit?.(heading.slice(prefix.length))
  if (complaint || tool === 'getComplaintDetails') {
    const i = records.find((i) => i.code === complaint)
    return (
      heading +
      (i
        ? link(i) +
          ' · ' +
          i.category +
          ' · ' +
          i.priority +
          ' · ' +
          i.status +
          ' · ' +
          (i.asset || 'Unregistered') +
          ' · deadline ' +
          (i.deadline || 'unset')
        : 'No accessible complaint matches that code.')
    )
  }
  const site = assets.filter(
    (a) => (!zone || a.zone === zone) && (!specific || a.code === specific.code),
  )
  const rows = records.filter(
    (i) =>
      ((!zone && !specific) || site.some((a) => a.code === i.asset)) &&
      relevant(
        tool === 'getResolvedComplaints'
          ? i.resolution
          : tool === 'getRecentActivity'
            ? i.updatedAt
            : i.createdAt,
      ),
  )
  const show = (list: Issue[]) =>
    list.length +
    ' matches.\n\n' +
    list
      .slice(0, 100)
      .map(
        (i) =>
          '- ' + link(i) + ' · ' + i.category + ' · ' + i.status + ' · ' + (i.asset || 'Unregistered'),
      )
      .join('\n') +
    (list.length > 100 ? '\n\n[View all visible complaints](/issues)' : '')
  const assetList = (list: Asset[]) =>
    list.length +
    ' assets.\n\n' +
    list
      .slice(0, 30)
      .map(
        (a) =>
          '- ' + ref(a) + ' · ' + plain(a.name) + ' · ' + a.health + ' · risk ' + a.risk.score + '/100',
      )
      .join('\n')
  const m = metrics(rows)
  if (specific && ['getAssetDetails', 'getRiskSummary', 'getCampusHealthSummary'].includes(tool)) {
    const cause =
      specific.condition === 'Critical'
        ? 'The recorded condition is critical.'
        : specific.health === 'Critical'
          ? 'An open critical-priority complaint affects this asset.'
          : 'Recorded condition · ' + specific.condition + '.'
    const profile = maintenanceProfile(
      rows.find((i) => !finished(i.status))?.category ?? rows[0]?.category,
    )
    return (
      heading +
      plain(specific.name) +
      ' · ' +
      specific.health +
      '. ' +
      cause +
      ' Next inspection ' +
      specific.next +
      '. **' +
      specific.risk.group +
      ' risk (' +
      specific.risk.score +
      '/100)**. Normalized factors ' +
      Object.entries(specific.risk.factors)
        .map(([k, v]) => k + ' ' + (v === null ? 'unavailable' : v.toFixed(2)))
        .join(', ') +
      '.\n\nRecommended maintenance · ' +
      profile.action
    )
  }
  switch (tool) {
    case 'getAssetDetails':
      return heading + (zone ? assetList(site) : 'Include an asset code or a campus zone.')
    case 'getCriticalAssets':
      return (
        heading +
        assetList(
          site.filter(
            (a) => a.health === 'Critical' && (!/drain/.test(q) || /drain|channel/i.test(a.kind)),
          ),
        )
      )
    case 'getRiskSummary':
      return (
        heading +
        'Inspect in descending rule-based risk order.\n\n' +
        assetList(
          site
            .filter((a) => a.risk.score >= 50 || a.health === 'Critical')
            .sort((a, b) => b.risk.score - a.risk.score),
        )
      )
    case 'getInspectionHistory': {
      const cursor = Inspections.find({ asset: { $in: site.map((a) => a.code) } }, 'asset at condition')
        .sort({ at: -1 })
        .lean()
        .cursor()
      let lines = ''
      try {
        for await (const visit of cursor) {
          signal?.throwIfAborted()
          if (!relevant(visit.at)) continue
          const line =
            (lines ? '\n' : '') +
            '- [' +
            visit.asset +
            '](/assets/' +
            visit.asset +
            ') · ' +
            visit.condition +
            ' · ' +
            dateKey(Date.parse(visit.at))
          lines += line
          emit?.(line)
          if (/last inspect/.test(q) || lines.split('\n').length >= 15) break
        }
      } finally {
        await cursor.close()
      }
      return heading + (lines || 'No recorded inspections.')
    }
    case 'getWeatherForecast': {
      const w = await weather()
      return (
        heading +
        (w
          ? '[Forecast](/weather) · ' +
            w.current.temperature_2m +
            ' °C · daily rain ' +
            w.daily.rain_sum.slice(-7).join(', ') +
            ' mm · updated ' +
            w.at
          : 'Forecast unavailable.')
      )
    }
    case 'getPendingComplaints':
      return heading + 'Pending · ' + show(rows.filter((i) => !finished(i.status)))
    case 'getResolvedComplaints':
      return heading + 'Verified · ' + show(rows.filter((i) => i.resolution))
    case 'getMyComplaints':
      return heading + show(rows.filter((i) => i.reporter === u._id))
    case 'getAssignedTasks':
      return heading + show(rows.filter((i) => i.staff && !finished(i.status)))
    case 'getMaintenancePerformance':
      return (
        heading +
        'Median response (hours) ' +
        (m.medianResponse?.toFixed(1) ?? 'unavailable') +
        ' · mean resolution (hours) ' +
        (m.averageResolution?.toFixed(1) ?? 'unavailable') +
        ' · ' +
        m.resolved +
        ' verified.'
      )
    case 'getRecurringIssues': {
      const counts = site
        .map((a) => ({
          a,
          n: rows.filter(
            (i) => i.asset === a.code && (!/block/i.test(q) || i.category === 'Drain blockage'),
          ).length,
        }))
        .filter((x) => x.n)
        .sort((a, b) => b.n - a.n)
      return (
        heading +
        (counts
          .slice(0, 12)
          .map((x) => '- ' + ref(x.a) + ' ' + plain(x.a.name) + ' · ' + x.n + ' reports')
          .join('\n') || 'No recorded patterns.')
      )
    }
    case 'getComplaintsByZone':
      return heading + (zone || specific ? show(rows) : 'Include an exact campus zone or asset code.')
    case 'getRecentActivity':
    case 'getTotalComplaints':
      return heading + show(rows)
    default:
      return (
        heading +
        site.length +
        ' current assets · ' +
        site.filter((a) => a.health === 'Good').length +
        ' good · ' +
        site.filter((a) => a.health === 'Critical').length +
        ' critical. ' +
        m.total +
        ' reports, ' +
        m.open +
        ' open, ' +
        m.resolved +
        ' verified. [Campus map](/map)'
      )
  }
}
