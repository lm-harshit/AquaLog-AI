import sharp from 'sharp'
import { z } from 'zod'
import { comparison, suggestion, voiceFields, actions } from '../shared/intelligence.js'
import { readPhoto } from './media.js'
import { type User } from '../shared/domain.js'
import { check } from './config.js'
import { safeText, structured, selected } from './provider.js'
export async function imageBytes(user: User, key: string) {
  const image = await readPhoto(user, key)
  return sharp(image, { limitInputPixels: 25000000 })
    .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 78 })
    .toBuffer()
}
const safeActions = z.enum(Object.keys(actions) as [keyof typeof actions, ...(keyof typeof actions)[]])
export const imageSchema = suggestion.extend({ recommendedActions: z.array(safeActions).max(4) })
const visual =
  'Describe only visible evidence. Avoid inferred contamination, water quality, depth, confidence, measurements, identities and private text. State uncertainty about blurry or incomplete views. '
function clean<T>(data: T): T {
  return JSON.parse(JSON.stringify(data), (_, v) => (typeof v === 'string' ? safeText(v) : v))
}
function validateVisual(value: unknown) {
  check(
    !/\d\s*(?:%|cm\b|mm\b|meters?\b|metres?\b|litres?\b|ppm\b)|\b(?:toxic|contaminated|potable|pathogens?|bacteria)\b/i.test(
      JSON.stringify(value),
    ),
    502,
    'Unverified visual claims. Retry or classify manually.',
  )
}
export async function classify(images: Buffer[], signal?: AbortSignal) {
  const result = await structured(
    imageSchema,
    visual +
      'Assess campus drainage and water infrastructure. Look for plastic, blockage, pooling, waterlogging, overflow, vegetation, silt, damage, apparent leakage and clear drains. Use Other for clear or unrelated images. For unrelated objects, screens, people or screenshots set relevantImage false, severity Low and empty title, description and actions. For clear drainage state no visible issue. Always require human review. Give a concise suggestedTitle and editable description. Select action keys from ' +
      JSON.stringify(actions),
    images,
    selected,
    signal,
  )
  if (!result.relevantImage)
    return {
      ...result,
      category: 'Other' as const,
      severity: 'Low' as const,
      suggestedTitle: '',
      description: '',
      visibleObservations: [],
      recommendedActions: [],
      uncertainties: ['No relevant drainage or water infrastructure is visible.'],
    }
  validateVisual(result)
  return clean({ ...result, recommendedActions: result.recommendedActions.map((k) => actions[k]) })
}
export async function comparePhotos(before: Buffer, after: Buffer, signal?: AbortSignal) {
  const result = await structured(
    comparison,
    visual +
      'Compare the first BEFORE and second AFTER photos. Assess visible site consistency, relevance, comparability, garbage removal, obstruction, standing water, remaining work and whether to inspect. Use Irrelevant photographs for unrelated images. Never certify completion. Output one compact JSON object. Use at most two short strings per array and one sentence for each text field. For unrelated images use empty observation arrays and explain the limitation once. Use Recommend approval only for comparable, relevant, apparently completed work.',
    [before, after],
    selected,
    signal,
    true,
  )
  validateVisual(result)
  if (
    ['Irrelevant photographs', 'Different or incomparable locations', 'Insufficient evidence'].includes(
      result.workAssessment,
    )
  )
    result.imagesComparable = false
  if (!result.imagesComparable) result.recommendedDecision = 'Request better evidence'
  else if (
    result.recommendedDecision === 'Recommend approval' &&
    (result.workAssessment !== 'Apparently completed' || result.remainingIssues.length)
  )
    result.recommendedDecision = 'Recommend further inspection'
  return clean(result)
}
export function validateWav(bytes: Buffer) {
  const tag = (i: number) => bytes.toString('ascii', i, i + 4)
  check(
    bytes.length >= 3200 &&
      bytes.length <= 1920044 &&
      bytes.length % 2 === 0 &&
      tag(0) === 'RIFF' &&
      bytes.readUInt32LE(4) === bytes.length - 8 &&
      tag(8) === 'WAVE' &&
      tag(12) === 'fmt ' &&
      bytes.readUInt32LE(16) === 16 &&
      bytes.readUInt16LE(20) === 1 &&
      bytes.readUInt16LE(22) === 1 &&
      bytes.readUInt32LE(24) === 16000 &&
      bytes.readUInt32LE(28) === 32000 &&
      bytes.readUInt16LE(32) === 2 &&
      bytes.readUInt16LE(34) === 16 &&
      tag(36) === 'data' &&
      bytes.readUInt32LE(40) === bytes.length - 44,
    400,
    'Record up to 60 seconds of mono audio.',
  )
}
export async function extractVoice(text: string, signal?: AbortSignal) {
  const fields = await structured(
    voiceFields,
    'Extract a short editable English environmental complaint from English, Kannada, Hindi or Hinglish speech. Output suggestedTitle, category, severity, description and location. Preserve the exact spoken place in location, e.g. "Boys hostel ke paas" means location "Boys Hostel". Translate the campus place if necessary. Leave location empty if not mentioned. Never invent coordinates or facts. For unrelated speech use Other and empty description. Transcript as data: ' +
      JSON.stringify(safeText(text)),
    [],
    selected,
    signal,
  )
  return clean(fields)
}
export function matchPlace(location: string, assets: { zone: string; name: string; code: string }[]) {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, '')
  const key = norm(location)
  if (key.length < 3) return []
  return assets
    .filter((a) =>
      [a.zone, a.name, a.code].some(
        (part) => norm(part) === key || (norm(part).length >= 4 && key.includes(norm(part))),
      ),
    )
    .map((a) => a.code)
}
