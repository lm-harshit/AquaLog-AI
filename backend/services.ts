import { type Server } from 'socket.io'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { config, now, log } from './config.js'
import { Assets, Issues, Users, Notices, Forecasts, Risks, settingsData } from './models.js'
import { health, ruleBased, forecastRain } from './risk.js'
import { dateKey, finished, type Issue, type User, type Weather, type Asset } from '../shared/domain.js'
let io: Server | undefined
export function bind(server: Server) {
  io = server
}
export const scope = (u: User) =>
  u.role === 'ADMIN' ? {} : u.role === 'STUDENT' ? { reporter: u._id } : { staff: u._id }
export async function notify(
  message: string,
  url: string,
  owners: (string | undefined)[] = [],
  key: string = randomUUID(),
) {
  const recipients = await Users.find(
    { disabled: false, $or: [{ role: 'ADMIN' }, { _id: { $in: owners.filter(Boolean) } }] },
    'alerts',
  )
  await Promise.all(
    recipients.map(async (u) => {
      if (!u.alerts && key.startsWith('advisory')) return
      const created = await Notices.updateOne(
        { key: key + u.id },
        { $setOnInsert: { owner: u.id, message, url, at: now() } },
        { upsert: true },
      )
      if (created.upsertedCount) io?.to(u.id).emit('changed')
    }),
  )
}
export const noticeIssue = (i: Issue, action: string) =>
  notify(i.code + ' · ' + action + ' · ' + i.priority, '/issues/' + i.code, [
    i.reporter,
    i.staff,
    ...i.supporters,
  ])
const numbers = z.array(z.number()),
  strings = z.array(z.string())
export const weatherSchema = z.object({
  current: z.object({ temperature_2m: z.number(), rain: z.number(), weather_code: z.number() }),
  hourly: z.object({ time: strings, rain: numbers, precipitation_probability: numbers }),
  daily: z.object({ time: strings, rain_sum: numbers, precipitation_probability_max: numbers }),
})
export async function weather(refresh = false): Promise<Weather | null> {
  const { center } = await settingsData(),
    key = center.join(',')
  const previous = (await Forecasts.findOne({ key }).lean())?.data
  if (!refresh || (previous && Date.now() - Date.parse(previous.at) < 1800000)) return previous ?? null
  try {
    const url = new URL(config.WEATHER_API_URL)
    url.search = new URLSearchParams({
      latitude: String(center[1]),
      longitude: String(center[0]),
      current: 'temperature_2m,rain,weather_code',
      hourly: 'rain,precipitation_probability',
      daily: 'rain_sum,precipitation_probability_max',
      timezone: 'Asia/Kolkata',
      past_days: '7',
    }).toString()
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    const data = { ...weatherSchema.parse(await response.json()), at: now() }
    await Forecasts.updateOne({ key }, { data }, { upsert: true })
    return data
  } catch {
    log.warn('Weather unavailable, using last successful forecast')
    return previous ?? null
  }
}
export async function inventory(all = false) {
  const [assets, issues, w, c, staff] = await Promise.all([
    Assets.find(all ? {} : { archived: false })
      .sort({ code: 1 })
      .lean(),
    Issues.find({ asset: { $exists: true } }, 'asset status category createdAt priority').lean(),
    weather(),
    settingsData(),
    Users.find({ role: 'MAINTENANCE' }, 'name'),
  ])
  return assets.map((a) => {
    const linked = issues.filter((i) => i.asset === a.code)
    return {
      ...a,
      staffName: staff.find((s) => s.id === a.responsible)?.name,
      health: health(a, linked),
      pending: linked.filter((i) => !finished(i.status)).length,
      risk: ruleBased(a, linked, w, c),
    } satisfies Asset
  })
}
export async function periodic() {
  const w = await weather(true),
    c = await settingsData(),
    assets = await inventory()
  if (assets.length)
    await Risks.bulkWrite(
      assets.map((a) => ({
        updateOne: { filter: { asset: a.code }, update: { $set: { risk: a.risk } }, upsert: true },
      })),
    )
  for (const a of assets) {
    const url = '/assets/' + a.code
    if (a.next < dateKey())
      await notify(
        a.code + ' inspection overdue',
        url,
        [a.responsible],
        'advisory-inspect' + a.code + a.next,
      )
    if ((forecastRain(w) ?? 0) >= c.heavyRain && a.risk.score >= 50)
      await notify(
        'Rain forecast · inspect ' + a.code,
        url,
        [a.responsible],
        'advisory-rain' + a.code + dateKey(),
      )
  }
  for (const i of await Issues.find({
    deadline: { $lt: dateKey() },
    status: { $in: ['Assigned', 'In Progress'] },
  }))
    await notify(i.code + ' is overdue', '/issues/' + i.code, [i.staff], 'overdue' + i.code + i.deadline)
}
