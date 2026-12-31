// Opt-in only. DB-backed checks create an empty, random database on loopback.
import mongoose from 'mongoose'
import { createHash, randomUUID } from 'node:crypto'
import { Assets, Chats, Issues, Inspections } from '../backend/models.js'
import { dateKey, defaults, point, type User } from '../shared/domain.js'
import { inventory } from '../backend/services.js'
import { answer } from '../backend/assistant.js'
import { riskExplanation, brief } from '../backend/insights.js'
import { semanticMatches } from '../backend/work.js'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { classify, comparePhotos, extractVoice } from '../backend/evidence.js'
import { transcribe, selectTool, usage, availability, isGroq } from '../backend/provider.js'
import { Problem } from '../backend/config.js'
const user = {
  _id: randomUUID(),
  role: 'ADMIN',
  name: 'Synthetic',
  email: '',
  disabled: false,
  alerts: false,
} satisfies User
const db = 'aqualog_smoke_' + randomUUID().replaceAll('-', '')
const at = new Date().toISOString(),
  asset = 'DRN-900',
  code = 'AQ-2026-SAMPLE'
const signal = () => AbortSignal.timeout(35000)
async function prepare() {
  await mongoose.connect('mongodb://127.0.0.1:27017', {
    dbName: db,
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 5000,
  })
  if (
    mongoose.connection.name !== db ||
    (await mongoose.connection.db!.listCollections().toArray()).length
  )
    throw Error('Expected empty test database')
  await Assets.create({
    code: asset,
    name: 'Sample grate',
    zone: 'North',
    kind: 'Open drain',
    condition: 'Critical',
    frequency: 7,
    next: dateKey(),
    location: point(defaults.center),
  })
  await Issues.create({
    code,
    key: randomUUID(),
    asset,
    status: 'Assigned',
    priority: 'High',
    category: 'Drain blockage',
    description: 'Blocked grate',
    location: point(defaults.center),
    createdAt: at,
    updatedAt: at,
  })
  await Inspections.create({ asset, at, key: randomUUID(), condition: 'Critical' })
}
const tests: Record<string, () => Promise<boolean>> = {
  conversation: async () => {
    const thread = randomUUID()
    const turns = [
      ['Which drainage points are critical?', asset],
      ['Why is the first one critical?', 'recorded condition is critical'],
      ['When was it last inspected?', dateKey()],
      ['Show its previous complaints.', code],
      ['What maintenance action is recommended?', 'Recommended maintenance'],
    ]
    for (const [question, expected] of turns) {
      const text = await answer(user, question, signal(), thread)
      if (text.includes('routing unavailable') || !text.includes(expected) || !text.includes(asset))
        return false
      await Chats.create({
        owner: user._id,
        role: user.role,
        thread,
        question,
        answer: text,
        at: new Date().toISOString(),
      })
    }
    return true
  },
  risk: async () => {
    const a = (await inventory())[0]
    const g = await riskExplanation(a, true, signal())
    return !g.fallback && g.sections['Why this rating'][0].includes(a.risk.score + '/100')
  },
  report: async () => {
    const result = await brief(user, 'Daily AI Summary', true, signal())
    return result.table[1]?.[0] === code && result.summary.includes('1 complaints')
  },
  semantic: async () => {
    const result = await semanticMatches(
      user._id,
      'Plastic is blocking the hostel drain',
      [
        {
          category: 'Drain blockage',
          description: 'Plastic litter obstructs the hostel drainage inlet',
        },
        { category: 'Structural damage', description: 'A cracked concrete wall' },
      ],
      signal(),
    )
    return result.similar.length === 1 && result.similar[0].index === 0
  },
  english: async () => {
    const fields = await extractVoice(
      'Plastic is blocking the drain at the library. Water is backing up.',
    )
    return fields.category === 'Drain blockage' && /library/i.test(fields.location)
  },
  tool: async () =>
    (
      await selectTool('How many complaints are pending?', [
        {
          type: 'function',
          function: {
            name: 'getPendingComplaints',
            description: 'Return visible pending complaints',
            parameters: { type: 'object', properties: {} },
          },
        },
      ])
    ).name === 'getPendingComplaints',
  vision: async () =>
    !(await classify([await sharp('frontend/public/icon-192.png').jpeg().toBuffer()])).relevantImage,
  pair: async () => {
    const image = await sharp('frontend/public/icon-192.png').jpeg().toBuffer()
    return (
      (await comparePhotos(image, await sharp(image).flop().jpeg().toBuffer())).recommendedDecision !==
      'Recommend approval'
    )
  },
  speech: async () => {
    const audio = await readFile('.local/synthetic-check.wav')
    if (
      createHash('sha256').update(audio).digest('hex') !==
      'eacf4d934b6f239a3896220136ff884db74c86f90b3f18c8b02ca3d3afdbd95b'
    )
      throw Error('Expected synthetic sample')
    return /drain|hostel/i.test(await transcribe(audio, 'en'))
  },
  extract: async () => {
    const f = await extractVoice(
      'Boys hostel ke paas drain block ho gaya hai aur paani road par aa raha hai.',
    )
    console.log('Voice fields', {
      placeMention: /hostel/i.test(f.location),
      hasDescription: f.description.length >= 5,
      blockage: f.category === 'Drain blockage',
    })
    return /hostel/i.test(f.location) && f.description.length >= 5
  },
}
if (!isGroq || !availability().configured) process.exitCode = 1
else {
  let disposable = false
  try {
    if (process.argv.slice(2).some((arg) => ['conversation', 'risk', 'report'].includes(arg))) {
      await prepare()
      disposable = true
    }
    for (const arg of process.argv.slice(2)) {
      if (!Object.hasOwn(tests, arg)) continue
      try {
        const ok = await tests[arg]()
        console.log(arg, ok ? 'PASS' : 'unexpected output')
        if (!ok) process.exitCode = 1
      } catch (e) {
        console.log(arg, e instanceof Problem ? e.message : 'local fixture or transport failed')
        process.exitCode = 1
        if (e instanceof Problem && [503, 429].includes(e.status)) break
      }
    }
    console.log('Usage', Object.values(usage))
  } finally {
    if (disposable && mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  }
}
