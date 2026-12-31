import { z } from 'zod'
export const roles = ['STUDENT', 'MAINTENANCE', 'ADMIN'] as const
export const kinds = [
  'Open drain',
  'Closed drain',
  'Stormwater drain',
  'Pond',
  'Water tank',
  'Rainwater harvesting pit',
  'Sewage inspection point',
  'Waterlogging hotspot',
  'Drainage channel',
  'Water outlet',
  'Lake',
  'Drainage point',
  'Other',
] as const
export const categories = [
  'Drain blockage',
  'Plastic waste accumulation',
  'Garbage dumping',
  'Stagnant water',
  'Overflow',
  'Waterlogging',
  'Excessive silt',
  'Structural damage',
  'Algae growth',
  'Vegetation obstruction',
  'Sewage leakage',
  'Leakage',
  'Other',
] as const
export const levels = ['Low', 'Medium', 'High', 'Critical'] as const
export const conditions = ['Not Inspected', 'Good', 'Needs Attention', 'Critical'] as const
export const states = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Pending Verification',
  'Resolved',
  'Closed',
  'Reopened',
  'Rejected',
  'Duplicate',
] as const
export type State = (typeof states)[number]
export const finished = (s: State) => ['Resolved', 'Closed', 'Rejected', 'Duplicate'].includes(s)
export const resolved = (s: State) => s === 'Resolved' || s === 'Closed'
export const transitions: Record<State, State[]> = {
  Submitted: ['Under Review', 'Assigned', 'Rejected', 'Duplicate'],
  'Under Review': ['Assigned', 'Rejected', 'Duplicate'],
  Assigned: ['In Progress', 'Rejected'],
  'In Progress': ['Pending Verification'],
  'Pending Verification': ['Resolved', 'In Progress', 'Assigned'],
  Resolved: ['Closed', 'Reopened'],
  Closed: ['Reopened'],
  Reopened: ['Under Review', 'Assigned', 'Rejected'],
  Rejected: ['Reopened'],
  Duplicate: ['Reopened'],
}
export const coords = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
export type XY = z.infer<typeof coords>
export const point = (coordinates: XY) => ({ type: 'Point' as const, coordinates })
export const km = (a: XY, b: XY) => {
  const r = Math.PI / 180
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((b[1] - a[1]) * r) / 2) ** 2 +
          Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2,
      ),
    )
  )
}
export const code = z.string().regex(/^[A-Z0-9-]{2,32}$/)
export const short = z.string().trim().min(2).max(100)
export const note = z.string().trim().max(2000)
export const oid = z.string().regex(/^[a-f0-9]{24}$/)
export const photos = z.array(z.uuid()).max(5).default([])
export const assetInput = z.object({
  code,
  name: short,
  kind: z.enum(kinds),
  zone: short,
  description: note,
  coordinates: coords,
  photos,
  frequency: z.number().int().min(1).max(365),
  responsible: oid.or(z.literal('')).default(''),
  next: z.iso.date(),
})
export const report = z.object({
  key: z.uuid(),
  asset: code.optional(),
  coordinates: coords,
  category: z.enum(categories),
  severity: z.enum(levels),
  title:z.string().trim().max(120).optional(),
  description: note.min(5),
  photos,
  analysisId: oid.optional(),
})
export const inspection = z.object({
  key: z.uuid(),
  asset: code,
  condition: z.enum(conditions),
  notes: note.min(2),
  photos,
  version: z.number().int(),
})
const weight = z.number().min(0).max(100)
export const settings = z.object({
  center: coords,
  zoom: z.number().int().min(12).max(20),
  boundary: z.array(coords).min(3).max(100),
  radius: z.number().min(5).max(500),
  similarity: z.number().min(0).max(1),
  heavyRain: z.number().min(1).max(300),
  weights: z
    .object({ history: weight, active: weight, rain: weight, overdue: weight, recurrence: weight })
    .refine((w) => Object.values(w).some(Boolean)),
})
export const defaults: z.infer<typeof settings> = {
  center: [77.56802, 13.1339],
  zoom: 17,
  boundary: [
    [77.5659, 13.1353],
    [77.5696, 13.1357],
    [77.5701, 13.1326],
    [77.5663, 13.1321],
  ],
  radius: 60,
  similarity: 0.25,
  heavyRain: 25,
  weights: { history: 25, active: 25, rain: 20, overdue: 15, recurrence: 15 },
}
export const analysis = z.object({
  relevantImage: z.boolean(),
  category: z.enum(categories),
  suggestedSeverity: z.enum(levels),
  visibleObservations: z.array(short.or(note)).max(10),
  suggestedDescription: note,
  recommendedActions: z.array(note).max(10),
  uncertainties: z.array(note).max(10),
  humanReviewRequired: z.literal(true),
})
export type Analysis = z.infer<typeof analysis>
export type User = {
  _id: string
  name: string
  email: string
  role: (typeof roles)[number]
  alerts: boolean
  disabled: boolean
}
export type Event = {
  at: string
  by: string
  status: State
  note: string
  internal?: boolean
  photos?: string[]
}
export type Issue = Omit<z.infer<typeof report>, 'coordinates'> & {
  code: string
  location: ReturnType<typeof point>
  reporter: string
  status: State
  createdAt: string
  updatedAt: string
  priority: (typeof levels)[number]
  staff?: string
  deadline?: string
  accepted?: string
  response?: string
  resolution?: string
  history: Event[]
  before: string[]
  after: string[]
  supporters: string[]
  analysis?: Analysis | import("./intelligence.js").Suggestion
}
export type Risk = { score: number; group: string; factors: Record<string, number | null>; at: string }
export type Asset = Omit<z.infer<typeof assetInput>, 'coordinates'> & {
  location: ReturnType<typeof point>
  condition: (typeof conditions)[number]
  health: (typeof conditions)[number]
  archived: boolean
  last?: string
  version: number
  createdAt: string
  updatedAt: string
  risk: Risk
  pending: number
  staffName?: string
}
export type Inspection = z.infer<typeof inspection> & { at: string; by: string }
export type Weather = {
  at: string
  current: { temperature_2m: number; rain: number; weather_code: number }
  hourly: { time: string[]; rain: number[]; precipitation_probability: number[] }
  daily: { time: string[]; rain_sum: number[]; precipitation_probability_max: number[] }
}
export type Notification = { _id: string; at: string; message: string; url: string; read: boolean }
export type Data = {
  user: User
  assets: Asset[]
  issues: Issue[]
  inspections: Inspection[]
  users: User[]
  notifications: Notification[]
  config: typeof defaults
  demo: boolean
  ai: boolean
  service:import("./intelligence.js").Service
  base: string
  weather: Weather | null
  audit: { by: string; at: string; action: string; target: string }[]
  checks: { asset: string; at: string; metres: number }[]
  baseline?: { known: number; tolerance: number; median: number }
  chat: { question: string; answer: string; thread?:string }[]
}
export const day = 86400000
export const dateKey = (d = Date.now()) => new Date(d + 19800000).toISOString().slice(0, 10)
export const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)
export const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b)
  return v.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2 : null
}
export const hours = (a: string, b?: string) => (b ? (Date.parse(b) - Date.parse(a)) / 3600000 : 0)
export function metrics(issues: Issue[]) {
  const responses = issues.filter((i) => i.response).map((i) => hours(i.createdAt, i.response))
  const resolutions = issues.filter((i) => i.resolution).map((i) => hours(i.createdAt, i.resolution))
  return {
    total: issues.length,
    open: issues.filter((i) => !finished(i.status)).length,
    resolved: resolutions.length,
    averageResponse: mean(responses),
    medianResponse: median(responses),
    averageResolution: mean(resolutions),
    responses: responses.length,
  }
}
