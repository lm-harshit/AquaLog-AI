import { Router, type Response, type RequestHandler } from 'express'
import { randomBytes, createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import nodemailer from 'nodemailer'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { Users, Sessions, audit, Issues, Assets } from './models.js'
import { check, config, prod, secret } from './config.js'
import { roles, oid, short, day, type User } from '../shared/domain.js'
declare module 'express-serve-static-core' {
  interface Request {
    actor: User
  }
}
const token = () => randomBytes(32).toString('hex')
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const email = z.email().toLowerCase()
export const password = z
  .string()
  .min(10)
  .refine((p) => Buffer.byteLength(p) <= 72, 'Use up to 72 bytes')
const registration = z.object({ name: short, email, password }).strict()
export const safeUser = 'name email role disabled alerts'
const cookies = { httpOnly: true, secure: prod, sameSite: 'lax' as const, path: '/' }
async function login(id: string, res: Response) {
  const refresh = token()
  const session = await Sessions.create({
    owner: id,
    hash: hash(refresh),
    expires: new Date(Date.now() + 7 * day),
  })
  res.cookie('refresh', refresh, { ...cookies, maxAge: 7 * day })
  res.cookie('access', jwt.sign({ sub: id, sid: session.id }, secret, { expiresIn: '15m' }), {
    ...cookies,
    maxAge: 900000,
  })
  res.json(await Users.findById(id, safeUser))
}
export async function authenticate(access?: string) {
  if (!access) return null
  let info: jwt.JwtPayload
  try {
    info = jwt.verify(access, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload
  } catch {
    return null
  }
  if (!(await Sessions.exists({ _id: info.sid, owner: info.sub, expires: { $gt: new Date() } })))
    return null
  const user = await Users.findOne({ _id: info.sub, disabled: false }, safeUser).lean()
  return user ? { ...user, _id: String(user._id) } : null
}
export const requireUser: RequestHandler = async (req, _res, next) => {
  const u = await authenticate(req.cookies.access)
  check(u, 401, 'Sign in again')
  req.actor = u
  next()
}
export const allow =
  (...roles: User['role'][]): RequestHandler =>
  (req, _res, next) => {
    check(roles.includes(req.actor.role), 403, 'Access denied')
    next()
  }
export const admin = allow('ADMIN')
export const auth = Router()
auth.use(rateLimit({ windowMs: 60000, limit: 30 }))
auth.post('/register', async (req, res) => {
  const input = registration.parse(req.body)
  const u = await Users.create({
    ...input,
    password: await bcrypt.hash(input.password, 12),
    role: 'STUDENT',
  })
  await audit(u.id, 'Registered', u.id)
  await login(u.id, res)
})
auth.post('/login', async (req, res) => {
  const input = registration.pick({ email: true, password: true }).parse(req.body)
  const u = await Users.findOne({ email: input.email, disabled: false })
  check(u && (await bcrypt.compare(input.password, u.password)), 401, 'Incorrect email or password')
  await audit(u.id, 'Signed in', u.id)
  await login(u.id, res)
})
auth.post('/refresh', async (req, res) => {
  const s = await Sessions.findOneAndDelete({
    hash: hash(req.cookies.refresh || ''),
    expires: { $gt: new Date() },
  })
  check(s && (await Users.exists({ _id: s.owner, disabled: false })), 401, 'Session expired')
  await login(s.owner, res)
})
auth.post('/logout', async (req, res) => {
  await Sessions.deleteOne({ hash: hash(req.cookies.refresh || '') })
  res.clearCookie('access', cookies).clearCookie('refresh', cookies).json({ ok: true })
})
const previews = new Map<string, string>()
auth.post('/forgot', async (req, res) => {
  const address = email.parse(req.body.email),
    reset = token()
  const user = await Users.findOneAndUpdate(
    { email: address, disabled: false },
    { reset: hash(reset), expires: Date.now() + 1800000 },
  )
  if (user) {
    const url = config.origin + '/reset?token=' + reset
    if (process.env.SMTP_URL)
      await nodemailer
        .createTransport(process.env.SMTP_URL)
        .sendMail({
          from: process.env.MAIL_FROM,
          to: address,
          subject: 'Reset your AquaLog password',
          text: 'Use this link within 30 minutes. ' + url,
        })
    else if (!prod) previews.set(address, url)
  }
  const local =
    !prod &&
    !process.env.SMTP_URL &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '') &&
    /^localhost(:\d+)?$/.test(req.headers.host || '')
  res.json({ ok: true, preview: local ? previews.get(address) : undefined })
})
auth.post('/reset', async (req, res) => {
  const p = password.parse(req.body.password)
  const u = await Users.findOneAndUpdate(
    { reset: hash(z.string().length(64).parse(req.body.token)), expires: { $gt: Date.now() } },
    { password: await bcrypt.hash(p, 12), $unset: { reset: 1, expires: 1 } },
  )
  check(u, 400, 'Expired or invalid link')
  await Sessions.deleteMany({ owner: u.id })
  previews.delete(u.email)
  await audit(u.id, 'Password reset', u.id)
  res.json({ ok: true })
})
auth.post('/profile', requireUser, async (req, res) => {
  const p = z
    .object({
      name: short,
      alerts: z.boolean(),
      current: z.string().optional(),
      password: password.optional(),
    })
    .strict()
    .parse(req.body)
  const user = await Users.findById(req.actor._id).orFail()
  user.name = p.name
  user.alerts = p.alerts
  if (p.password) {
    check(p.current && (await bcrypt.compare(p.current, user.password)), 400, 'Check current password')
    user.password = await bcrypt.hash(p.password, 12)
    user.reset = undefined
    await Sessions.deleteMany({ owner: user.id })
  }
  await user.save()
  await audit(user.id, 'Updated profile', user.id)
  if (p.password) return login(user.id, res)
  res.json({ ok: true })
})
auth.post('/users', requireUser, admin, async (req, res) => {
  const input = registration.extend({ role: z.enum(roles) }).parse(req.body)
  const user = await Users.create({ ...input, password: await bcrypt.hash(input.password, 12) })
  await audit(req.actor._id, 'Created ' + user.role, user.id)
  res.json({ id: user.id })
})
auth.patch('/users/:id', requireUser, admin, async (req, res) => {
  const id = oid.parse(req.params.id)
  check(id !== req.actor._id, 403, 'Cannot change your own role')
  const input = z
    .object({ role: z.enum(roles), disabled: z.boolean() })
    .strict()
    .parse(req.body)
  if (input.disabled || input.role !== 'MAINTENANCE')
    check(
      !(await Issues.exists({
        staff: id,
        status: { $in: ['Assigned', 'In Progress', 'Pending Verification'] },
      })) && !(await Assets.exists({ responsible: id, archived: false })),
      409,
      'Reassign active work first',
    )
  check(await Users.findByIdAndUpdate(id, input), 404, 'Unknown user')
  await Sessions.deleteMany({ owner: id })
  await audit(req.actor._id, 'Account ' + input.role + (input.disabled ? ' disabled' : ' enabled'), id)
  res.json({ ok: true })
})
