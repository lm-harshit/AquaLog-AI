import express, { type ErrorRequestHandler } from 'express'
import helmet from 'helmet'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import mongoose from 'mongoose'
import multer from 'multer'
import { ZodError } from 'zod'
import { auth, requireUser, safeUser } from './auth.js'
import { work } from './work.js'
import { config, check, demo, log, Problem } from './config.js'
import { inventory, scope, weather } from './services.js'
import { media } from './media.js'
import { availability } from './provider.js'
import { aiRouter } from './ai.js'
import {
  Inspections,
  Notices,
  Users,
  Issues,
  Logs,
  Checks,
  Baselines,
  Chats,
  settingsData,
} from './models.js'
import { oid } from '../shared/domain.js'
export const app = express()
app.set('trust proxy', config.TRUST_PROXY)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: { imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'] },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }),
  cors({ origin: config.origin, credentials: true, exposedHeaders:['X-Aqua-Matching'] }),
  express.json({ limit: '100kb' }),
  cookieParser(),
)
app.get('/health', (_req, res) => {
  const ok = mongoose.connection.readyState === 1
  res.status(ok ? 200 : 503).json({ ok })
})
app.use('/api', rateLimit({ limit: 400, windowMs: 60000 }), (req, res, next) => {
  res.set('Cache-Control', 'private, no-store')
  if (req.method !== 'GET')
    check(
      req.get('X-Aqua') === '1' && (!req.get('Origin') || req.get('Origin') === config.origin),
      403,
      'Invalid request origin',
    )
  next()
})
app.get('/api/public', async (_req, res) => {
  const assets = (await inventory()).map((a) => ({
    code: a.code,
    name: a.name,
    location: a.location,
    health: a.health,
    kind: a.kind,
    zone: a.zone,
    pending: a.pending,
  }))
  res.json({
    assets,
    config: await settingsData(),
    demo,
    total: await Issues.countDocuments(),
    resolved: await Issues.countDocuments({ status: { $in: ['Resolved', 'Closed'] } }),
  })
})
app.use('/api/auth', auth)
app.use('/api', requireUser, work, media)
app.use('/api/ai', aiRouter)
app.get('/api/data', async (req, res) => {
  const user = req.actor,
    owner = user._id,
    admin = user.role === 'ADMIN'
  const [assets, issues, inspections, users, notifications, campus, w, audit, checks, baseline, chat] =
    await Promise.all([
      inventory(admin),
      Issues.find(scope(user)).sort({ createdAt: -1 }).lean(),
      Inspections.find({}, user.role === 'STUDENT' ? 'asset at condition photos' : '')
        .sort({ at: -1 })
        .lean(),
      admin ? Users.find({}, safeUser).lean() : [],
      Notices.find({ owner }).sort({ at: -1 }).lean(),
      settingsData(),
      weather(),
      admin ? Logs.find().sort({ at: -1 }).limit(500) : [],
      admin ? Checks.find() : [],
      admin ? Baselines.findOne() : null,
      Chats.find({ owner, $or:[{role:user.role},{role:{$exists:false}}] }).sort({ at: -1 }).limit(40).lean(),
    ])
  res.json({
    user,
    assets,
    issues: issues.map((i) => ({
      ...i,
      supporters: [],
      history: i.history.filter((h) => user.role !== 'STUDENT' || !h.internal),
    })),
    inspections,
    users,
    notifications,
    config: campus,
    demo,
    ai: availability().configured, service:availability(),
    base: config.APP_BASE_URL,
    weather: w,
    audit,
    checks,
    baseline,
    chat: chat.reverse(),
  })
})
app.patch('/api/notifications/:id', async (req, res) => {
  await Notices.updateMany(
    { owner: req.actor._id, ...(req.params.id === 'all' ? {} : { _id: oid.parse(req.params.id) }) },
    { read: true },
  )
  res.json({ ok: true })
})
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof Problem) return res.status(err.status).json({ error: err.message })
  if (err instanceof ZodError)
    return res
      .status(400)
      .json({ error: err.issues.map((i) => i.path.join('.') + ' ' + i.message).join(', ') })
  if (err instanceof multer.MulterError && _req.path.endsWith('/voice'))return res.status(400).json({error:'Use a single recording of up to 60 seconds.'})
  if (err instanceof multer.MulterError)
    return res.status(400).json({ error: 'Select one image up to 6 MB' })
  if (err.code === 11000) return res.status(409).json({ error: 'Record already exists' })
  if (err.status === 400 || err.status === 413)
    return res.status(err.status).json({ error: 'Invalid request body' })
  log.error({ name: err.name, code: err.code }, 'Request failed')
  res.status(500).json({ error: 'Unexpected server error' })
}
app.use(errorHandler)
