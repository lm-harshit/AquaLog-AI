import sharp from 'sharp'
import { Router } from 'express'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { v2 as cloud } from 'cloudinary'
import { z } from 'zod'
import {check,prod,root} from './config.js'
import { Files, Issues, Inspections, Assets } from './models.js'
import { scope } from './services.js'
import type { User } from '../shared/domain.js'
const {
  CLOUDINARY_CLOUD_NAME: cloud_name,
  CLOUDINARY_API_KEY: api_key,
  CLOUDINARY_API_SECRET: api_secret,
} = process.env
const configured = Boolean(cloud_name && api_key && api_secret)
cloud.config({ cloud_name, api_key, api_secret, secure: true })
export const media = Router()
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024, files: 1, fields: 1 },
})
export async function clean(buffer: Buffer, mime: string) {
  try {
    const image = sharp(buffer, { limitInputPixels: 25000000, failOn: 'error' })
    const info = await image.metadata()
    check(
      ['jpeg', 'png', 'webp'].includes(info.format) &&
        mime === 'image/' + info.format &&
        !((info.pages ?? 1) > 1),
    )
    return await image
      .rotate()
      .resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer()
  } catch {
    check(false, 400, 'Use a valid JPEG, PNG or WebP under 25 megapixels')
  }
}
export const publicId = (key: string) => 'aqualog/' + key
export async function storeCloud(bytes: Buffer, key: string) {
  return cloud.uploader.upload('data:image/jpeg;base64,' + bytes.toString('base64'), {
    type: 'authenticated',
    public_id: publicId(key),
    overwrite: false,
    timeout: 12000,
  })
}
media.post(
  '/photos',
  rateLimit({ windowMs: 60000, limit: 35 }),
  parser.single('photo'),
  async (req, res) => {
    check(req.file, 400, 'Choose a photo')
    const bytes = await clean(req.file.buffer, req.file.mimetype),
      key = randomUUID()
    let stored = false
    if (configured) {
      try {
        await storeCloud(bytes, key)
        stored = true
      } catch {
        check(!prod, 503, 'Photo storage unavailable')
      }
    }
    if (!stored) {
      check(!prod, 503, 'Configure Cloudinary')
      await fs.writeFile(root+'/.local/' + key + '.jpg', bytes)
    }
    await Files.create({ owner: req.actor._id, key, cloud: stored })
    res.json({ key })
  },
)
export async function readPhoto(u: User, key: string) {
  const f = await Files.findOne({ key })
  check(f, 404, 'Photo unavailable')
  if (u.role !== 'ADMIN' && f.owner !== u._id) {
    const evidence: Record<string, unknown>[] = [{ photos: key }, { before: key }, { after: key }]
    if (u.role === 'MAINTENANCE') evidence.push({ 'history.photos': key })
    check(
      (await Assets.exists({ photos: key, archived: false })) ||
        (await Inspections.exists({ photos: key })) ||
        (await Issues.exists({ ...scope(u), $or: evidence })),
      403,
      'Photo unavailable',
    )
  }
  if (!f.cloud) return fs.readFile(root+'/.local/' + key + '.jpg')
  const result = await fetch(
    cloud.url(publicId(key) + '.jpg', { sign_url: true, type: 'authenticated', secure: true }),
    { signal: AbortSignal.timeout(10000) },
  )
  check(result.ok, 502, 'Photo unavailable')
  return Buffer.from(await result.arrayBuffer())
}
media.get('/photos/:key', async (req, res) => {
  const bytes = await readPhoto(req.actor, z.uuid().parse(req.params.key))
  res.type('jpeg').send(bytes)
})
