import mongoose, { Schema } from 'mongoose'
import { config } from './config.js'
import {
  defaults,
  type User,
  type Asset,
  type Issue,
  type Inspection,
  type Notification,
  type Weather,
  type Risk,

} from '../shared/domain.js'
const mixed = Schema.Types.Mixed
function model<T>(
  name: string,
  fields: Record<string, unknown>,
  indexes: Record<string, 1 | -1 | '2dsphere'>[] = [],
) {
  const schema = new Schema<T>(fields as mongoose.SchemaDefinition<T>, {
    versionKey: false,
    strict: 'throw',
  })
  for (const index of indexes) schema.index(index)
  return mongoose.model<T>(name, schema)
}
const location = {
  type: { type: String, enum: ['Point'], required: true },
  coordinates: { type: [Number], required: true },
}
const unique = { type: String, unique: true, required: true }
const code = unique,
  at = String
export type Account = Omit<User, '_id'> & {
  password: string
  version: number
  reset?: string
  expires?: number
}
export const Users = model<Account>('User', {
  email: unique,
  name: String,
  password: String,
  role: String,
  version: { type: Number, default: 0 },
  alerts: { type: Boolean, default: true },
  disabled: { type: Boolean, default: false },
  reset: String,
  expires: Number,
})
export const Sessions = model<{ owner: string; hash: string; expires: Date }>(
  'Session',
  { owner: String, hash: unique, expires: { type: Date, expires: 0 } },
  [{ owner: 1 }],
)
export const Assets = model<Asset>(
  'Asset',
  {
    code,
    name: String,
    kind: String,
    zone: String,
    description: String,
    location,
    frequency: Number,
    photos: [String],
    condition: String,
    last: String,
    next: String,
    responsible: String,
    archived: { type: Boolean, default: false },
    version: { type: Number, default: 0 },
    createdAt: String,
    updatedAt: String,
  },
  [{ location: '2dsphere' }, { archived: 1, next: 1 }],
)
export const Issues = model<Issue>(
  'Complaint',
  {
    code,
    key: unique,
    asset: String,
    reporter: String,
    category: String,
    severity: String,
    description: String,
    location,
    photos: [String],
    status: String,
    priority: String,
    staff: String,
    deadline: String,
    response: String,
    resolution: String,
    accepted: String,
    history: [mixed],
    before: [String],
    after: [String],
    supporters: [String],
    title:String,
    analysisId: String,
    analysis: mixed,
    createdAt: String,
    updatedAt: String,
  },
  [
    { location: '2dsphere' },
    { reporter: 1, createdAt: -1 },
    { staff: 1, status: 1 },
    { asset: 1, status: 1 },
  ],
)
export const Inspections = model<Inspection>(
  'Inspection',
  {
    key: unique,
    asset: String,
    by: String,
    condition: String,
    notes: String,
    at,
    photos: [String],
    version: Number,
  },
  [{ asset: 1, at: -1 }],
)
export const Notices = model<Omit<Notification, '_id'> & { owner: string; key: string }>(
  'Notification',
  {
    at,
    owner: String,
    message: String,
    url: String,
    key: unique,
    read: { type: Boolean, default: false },
  },
  [{ owner: 1, at: -1 }],
)
export const Logs = model<{ by: string; at: string; action: string; target: string }>(
  'AuditLog',
  { at, by: String, action: String, target: String },
  [{ at: -1 }],
)
export const Files = model<{ owner: string; key: string; cloud: boolean }>('Photo', {
  owner: String,
  key: unique,
  cloud: Boolean,
})
export const Analyses = model<{
  owner: string
  at: string
  model: string
  result: import('../shared/intelligence.js').Suggestion
 fingerprint?:string
  corrections?: unknown
}>('AIAnalysis', { owner: String, at, model: String, fingerprint:String, result: mixed, corrections: mixed })
export const Chats = model<{ owner: string; at: string; question: string; answer: string; thread?:string; role?:string }>(
  'ChatSession',
  { owner: String, at, question: String, answer: String, thread:String,role:String },
  [{ owner: 1, at: -1 }],
)
export const Risks = model<{ asset: string; risk: Risk }>('RiskAssessment', {
  asset: unique,
  risk: mixed,
})
export const Forecasts = model<{ key: string; data: Weather }>('WeatherCache', {
  key: unique,
  data: mixed,
})
export const Settings = model<{ key: string; data: typeof defaults }>('SystemSetting', {
  key: unique,
  data: mixed,
})
export const Checks = model<{
  asset: string
  metres: number
  at: string
  by: string
  reference: number[]
}>('VerificationRecord', { asset: String, metres: Number, at, by: String, reference: [Number] })
export const Baselines = model<{ key: string; known: number; tolerance: number; median: number }>(
  'EvaluationBaseline',
  { key: unique, known: Number, tolerance: Number, median: Number },
)
export async function connect() {
  await mongoose.connect(config.MONGODB_URI, { dbName: config.db, serverSelectionTimeoutMS: 5000 })
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
}
export const settingsData = async () =>
  (await Settings.findOne({ key: 'campus' }).lean())?.data ?? defaults
export const audit = (by: string, action: string, target: string) =>
  Logs.create({ by, action, target, at: new Date().toISOString() })
export const Comparisons=model<{code:string,owner:string,before:string,after:string,at:string,model:string,result:import('../shared/intelligence.js').Comparison}>('AIComparison',{code:String,owner:String,before:String,after:String,at,model:String,result:mixed},[{code:1,at:-1}])
export const Reports=model<import('../shared/intelligence.js').Brief>('AIReport',{owner:String,at,model:String,title:String,table:[[String]],summary:String},[{at:-1}])
