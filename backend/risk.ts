import {
  dateKey,
  day,
  defaults,
  finished,
  levels,
  type Asset,
  type Issue,
  type Weather,
  type Risk,
} from '../shared/domain.js'
export interface Predictor {
  (a: Asset, issues: Issue[], weather: Weather | null, config: typeof defaults, time?: number): Risk
}
export const forecastRain = (w: Weather | null, time = Date.now()) =>
  w && time - Date.parse(w.at) < 6 * 3600000
    ? (w.daily.rain_sum[w.daily.time.indexOf(dateKey(time))] ?? null)
    : null
export const ruleBased: Predictor = (a, issues, weather, c, time = Date.now()) => {
  const recent = issues.filter((i) => time - Date.parse(i.createdAt) <= 90 * day)
  const active = issues.filter((i) => !finished(i.status))
  const repeat = Math.max(
    0,
    ...recent.map((i) => recent.filter((j) => i.category === j.category).length - 1),
  )
  const rain = forecastRain(weather, time)
  const factors = {
    history: Math.min(1, recent.length / 5),
    active: Math.max(
      a.condition === 'Critical' ? 1 : a.condition === 'Needs Attention' ? 0.5 : 0,
      ...active.map((i) => (levels.indexOf(i.priority) + 1) / 4),
    ),
    rain: rain === null ? null : Math.min(1, rain / c.heavyRain),
    overdue: Math.max(
      0,
      Math.min(1, (Date.parse(dateKey(time)) - Date.parse(a.next)) / (day * a.frequency)),
    ),
    recurrence: Math.min(1, repeat / 3),
  }
  let sum = 0,
    total = 0
  for (const k of Object.keys(factors) as (keyof typeof factors)[]) {
    const v = factors[k]
    if (v !== null) {
      sum += v * c.weights[k]
      total += c.weights[k]
    }
  }
  const score = total ? Math.round((100 * sum) / total) : 0
  return {
    score,
    group: total
      ? ['Low', 'Moderate', 'High', 'Critical'][Math.min(3, Math.floor(score / 25))]
      : 'Insufficient data',
    factors,
    at: new Date(time).toISOString(),
  }
}
export function health(a: Asset, issues: Issue[]): Asset['health'] {
  const open = issues.filter((i) => !finished(i.status))
  return a.condition === 'Critical' || open.some((i) => i.priority === 'Critical')
    ? 'Critical'
    : open.length
      ? 'Needs Attention'
      : a.condition
}
const factorNames:Record<string,string>={
  active:'unresolved priority or inspection condition',history:'recent complaint volume',
  rain:'forecast rainfall',overdue:'inspection delay',recurrence:'repeated incidents',
}
export function contributors(risk:Risk,weights:typeof defaults.weights){
  const inputs=Object.entries(risk.factors).map(([key,value])=>({
    key,label:factorNames[key],value,weight:weights[key as keyof typeof weights]
  }))
  const total=inputs.reduce((sum,f)=>sum+(f.value===null?0:f.weight),0)
  return inputs.map(f=>({...f,points:total&&f.value!==null?100*f.weight*f.value/total:0}))
    .sort((a,b)=>b.points-a.points)
}

