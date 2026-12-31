import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { code, metrics } from '../shared/domain.js'
import { reportNames, type Voice } from '../shared/intelligence.js'
import { admin, allow } from './auth.js'
import { check, now } from './config.js'
import { Analyses, Assets, Chats, Comparisons, Files, Issues, Reports } from './models.js'
import { inventory, scope } from './services.js'
import {
  availability,
  cached,
  cancelOnClose,
  fingerprint,
  limitAI,
  models,
  safeText,
  selected,
  structured,
  usage,
  verifyModels,
  transcribe,
} from './provider.js'
import {
  classify,
  comparePhotos,
  extractVoice,
  imageBytes,
  matchPlace,
  validateWav,
} from './evidence.js'
import { answer, threadFilter } from './assistant.js'
import { brief, guidance } from './insights.js'
export { structured } from './provider.js'
export const aiRouter = Router()
aiRouter.use(cancelOnClose)
const reportRole = allow('STUDENT', 'ADMIN')
aiRouter.get('/status', limitAI, async (req, res) => {
  const state = req.query.verify === '1' ? await verifyModels(res.locals.signal) : availability()
  res.json({ ...state, ...(req.actor.role === 'ADMIN' ? { models, usage } : {}) })
})
aiRouter.get('/reports', admin, async (_req, res) => {
  res.json(await Reports.find().sort({ at: -1 }).limit(30).lean())
})
aiRouter.get('/compare/:code', admin, async (req, res) => {
  res.json(
    await Comparisons.find({ code: code.parse(req.params.code) })
      .sort({ at: -1 })
      .limit(10)
      .lean(),
  )
})
aiRouter.delete('/ask', async (req, res) => {
  const thread = z.uuid().or(z.literal('default')).optional().parse(req.query.thread)
  await Chats.deleteMany({ owner: req.actor._id, ...(thread ? threadFilter(thread) : {}) })
  res.json({ ok: true })
})
aiRouter.use(limitAI)
aiRouter.post('/analyze', reportRole, async (req, res) => {
  const { photos, refresh } = z
    .object({
      photos: z.array(z.uuid()).min(1).max(3),
      consent: z.literal(true),
      refresh: z.boolean().default(false),
    })
    .strict()
    .parse(req.body)
  const owner = req.actor._id
  check(
    (await Files.countDocuments({ owner, key: { $in: photos } })) === photos.length,
    403,
    'Select your own uploads.',
  )
  const images = await Promise.all(photos.map((k) => imageBytes(req.actor, k)))
  const key = fingerprint('analysis-v2', owner, models.vision, ...images)
  res.json(
    await cached(
      key,
      async () => {
        const prior =
          !refresh &&
          (await Analyses.findOne({
            owner,
            fingerprint: key,
            at: { $gte: new Date(Date.now() - 86400000).toISOString() },
          }).sort({ at: -1 }))
        const record =
          prior ||
          (await Analyses.create({
            owner,
            model: models.vision,
            at: now(),
            fingerprint: key,
            result: await classify(images, res.locals.signal),
          }))
        return { result: record.result, model: record.model, id: record.id, at: record.at }
      },
      300000,
      refresh,
    ),
  )
})
aiRouter.post('/compare', admin, async (req, res) => {
  const p = z
    .object({
      code,
      before: z.uuid(),
      after: z.uuid(),
      consent: z.literal(true),
      refresh: z.boolean().default(false),
    })
    .parse(req.body)
  const item = await Issues.findOne({ code: p.code, status: 'Pending Verification' }).lean()
  check(item, 409, 'This complaint is not awaiting verification.')
  check(
    [...item.photos, ...item.before].includes(p.before) &&
      item.after.includes(p.after) &&
      p.before !== p.after,
    400,
    'Choose a before and an after photo for this work order.',
  )
  const filter = { code: p.code, before: p.before, after: p.after, model: models.vision }
  res.json(
    await cached(
      fingerprint('comparison', JSON.stringify(filter)),
      async () => {
        const prior = !p.refresh && (await Comparisons.findOne(filter).sort({ at: -1 }))
        if (prior) return prior
        const [before, after] = await Promise.all(
          [p.before, p.after].map((k) => imageBytes(req.actor, k)),
        )
        const result = await comparePhotos(before, after, res.locals.signal)
        return Comparisons.create({ ...filter, result, at: now(), owner: req.actor._id })
      },
      300000,
      p.refresh,
    ),
  )
})
const voiceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 1920045, fields: 2, fieldSize: 32 },
})
aiRouter.post('/voice', reportRole, voiceUpload.single('audio'), async (req, res) => {
  const { language } = z
    .object({ language: z.enum(['en', 'hi', 'kn', 'auto']), consent: z.literal('true') })
    .parse(req.body)
  check(
    req.file && ['audio/wav', 'audio/wave', 'audio/x-wav'].includes(req.file.mimetype),
    400,
    'Record a WAV voice note.',
  )
  const bytes = req.file.buffer
  validateWav(bytes)
  const key = fingerprint('audio', req.actor._id, language, bytes)
  const transcript = await cached(key, () => transcribe(bytes, language, res.locals.signal), 60000)
  const result: Voice = { transcript, matches: [] }
  try {
    result.fields = await cached(
      key + 'fields',
      () => extractVoice(transcript, res.locals.signal),
      60000,
    )
    result.matches = matchPlace(
      result.fields.location,
      await Assets.find({ archived: false }, 'code name zone').lean(),
    )
  } catch {
    result.warning = 'Extraction unavailable. Review the transcript and fill the form manually.'
  }
  res.json(result)
})
aiRouter.post('/guidance', allow('ADMIN', 'MAINTENANCE'), async (req, res) => {
  const p = z.object({ code, consent: z.boolean(), refresh: z.boolean().default(false) }).parse(req.body)
  const task = await Issues.findOne({ code: p.code, ...scope(req.actor) }).lean()
  check(task, 404, 'Task unavailable.')
  const asset = (await inventory()).find((a) => a.code === task.asset)
  res.json(await guidance(req.actor, asset, task, p.consent, p.refresh, res.locals.signal))
})
aiRouter.post('/risk', async (req, res) => {
  const p = z.object({ code, refresh: z.boolean().default(false) }).parse(req.body)
  const asset = (await inventory()).find((a) => a.code === p.code)
  check(asset, 404, 'Asset unavailable.')
  res.json(await guidance(req.actor, asset, undefined, false, p.refresh, res.locals.signal))
})
aiRouter.post('/reports', admin, async (req, res) => {
  const p = z.object({ title: z.enum(reportNames), refresh: z.boolean().default(false) }).parse(req.body)
  res.json(await brief(req.actor, p.title, p.refresh, res.locals.signal))
})
aiRouter.post('/ask', async (req, res) => {
  const { question, thread } = z
    .object({
      question: z.string().trim().min(2).max(400),
      thread: z.uuid().or(z.literal('default')).default('default'),
    })
    .parse(req.body)
  const owner = req.actor._id,
    signal: AbortSignal = res.locals.signal
  let sent = ''
  const emit = (chunk: string) => {
    signal.throwIfAborted()
    if (!chunk) return
    if (!sent) res.type('text/plain').set('X-Accel-Buffering', 'no')
    res.write(chunk)
    sent += chunk
  }
  try {
    await cached(
      fingerprint('chat', owner, thread),
      async () => {
        const result = await answer(req.actor, question, signal, thread, emit)
        signal.throwIfAborted()
        await Chats.create({
          owner,
          role: req.actor.role,
          thread,
          at: now(),
          question: safeText(question),
          answer: result,
        })
        emit(result.slice(sent.length))
      },
      0,
    )
    res.end()
  } catch (error) {
    if (!res.headersSent) throw error
    res.destroy()
  }
})
aiRouter.post('/summary', admin, async (req, res) => {
  const ids = z.array(code).min(1).max(5000).parse(req.body.ids)
  const items = await Issues.find({ code: { $in: ids } }).lean(),
    m = metrics(items)
  const sentences = [
    m.total + ' reports in this selection.',
    m.open + ' reports remain open.',
    m.resolved + ' have verified resolutions.',
    items.filter((i) => i.priority === 'Critical').length + ' were marked critical.',
  ]
  const { order } = await structured(
    z.object({ order: z.array(z.number().int().min(0).max(3)).min(2).max(4) }),
    'Compose an executive brief by ordering the most relevant zero-based indices. ' +
      JSON.stringify(sentences),
    [],
    selected,
    res.locals.signal,
  )
  res.json({ summary: [...new Set(order)].map((i) => sentences[i]).join(' ') })
})
