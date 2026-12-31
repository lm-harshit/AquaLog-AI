import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { check, prod, demo, config } from '../backend/config.js'
import { Users, Assets, Issues, connect, Inspections, Notices, Risks } from '../backend/models.js'
import { inventory } from '../backend/services.js'
import {
  dateKey,
  day,
  defaults,
  point,
  kinds,
  categories,
  levels,
  type State,
  type XY,
} from '../shared/domain.js'
check(
  !prod && demo && (config.db === 'aqualog_demo' || config.db.startsWith('aqualog_e2e_')),
  403,
  'Development demo database only',
)
await connect()
try {
  if (process.argv.includes('--reset-demo')) {
    check(process.argv.includes('--confirm'), 400, 'Pass --confirm to erase demo records')
    for (const model of Object.values(mongoose.models)) await model.deleteMany({})
  }
  const password = await bcrypt.hash('AquaDemo!26', 12)
  const addresses = [
    'admin',
    ...Array.from({ length: 5 }, (_, i) => 'staff' + (i || '')),
    ...Array.from({ length: 10 }, (_, i) => 'student' + (i || '')),
  ]
  const names = [
    'Ananya Rao',
    'Kiran Das',
    'Nisha Roy',
    'Manoj Kumar',
    'Anil Patel',
    'Sana Khan',
    'Arun Roy',
    'Asha Singh',
    'Dev Kumar',
    'Isha Gupta',
    'Gita Nair',
    'John Paul',
    'Vani Rao',
    'Anjali Raj',
    'Ankit Pal',
    'Neel Shah',
  ]
  const ids: string[] = []
  for (const [i, account] of addresses.entries()) {
    const email = account + '@aqualog.test'
    const u = await Users.findOneAndUpdate(
      { email },
      {
        $setOnInsert: {
          email,
          name: names[i],
          password,
          role: i === 0 ? 'ADMIN' : i < 6 ? 'MAINTENANCE' : 'STUDENT',
        },
      },
      { upsert: true, returnDocument: 'after' },
    )
    ids.push(u.id)
  }
  const zones = [
    'Main gate',
    'Academic block',
    'Boys hostel',
    'Girls hostel',
    'Library',
    'Sports ground',
    'Canteen',
    'Parking',
    'Rain garden',
    'Campus pond',
  ]
  const iso = (days: number) => new Date(Date.now() + days * day).toISOString()
  await Assets.updateOne({ code: 'PND-010', name: 'Campus pond pond' }, { name: 'Campus pond' })
  const registry = []
  for (let i = 0; i < 32; i++) {
    const type = [0, 2, 1, 4, 5, 0, 8, 9, 5, 3, 6, 7, 2, 1, 0, 2][i % 16]
    const kind = kinds[type],
      zone = zones[i % 10],
      code =
        ['DRN', 'DRN', 'SWD', 'PND', 'TNK', 'RWH', 'SEP', 'HOT', 'CHN', 'OUT'][type] +
        '-' +
        String(i + 1).padStart(3, '0')
    const xy: XY = [
      defaults.center[0] + ((i % 6) - 2.5) * 0.00054 + Math.sin(i * 7) * 0.00018,
      defaults.center[1] + (Math.floor(i / 6) - 2.25) * 0.00049 + Math.cos(i * 3) * 0.00015,
    ]
    const condition =
      i >= 29 ? 'Not Inspected' : i === 12 ? 'Critical' : i % 7 === 1 ? 'Needs Attention' : 'Good'
    const age = ((i * 7) % 19) + 1
    const a = await Assets.findOneAndUpdate(
      { code },
      {
        $setOnInsert: {
          code,
          zone,
          kind,
          location: point(xy),
          name:
            zone === 'Campus pond' && kind === 'Pond' ? 'Campus pond' : zone + ' ' + kind.toLowerCase(),
          description: 'Fictional campus example for training.',
          condition,
          last: i < 29 ? iso(-age) : undefined,
          next: dateKey(Date.now() + (14 - age) * day),
          responsible: ids[(i % 5) + 1],
          frequency: 14,
          createdAt: iso(-120),
          updatedAt: iso(-age),
        },
      },
      { returnDocument: 'after', upsert: true },
    )
    registry.push(a)
    if (i < 29)
      for (let j = 0; j < 8; j++) {
        const key = 'sample-inspection-' + i + '-' + j
        await Inspections.updateOne(
          { key },
          {
            $setOnInsert: {
              key,
              asset: code,
              by: a.responsible,
              at: iso(-age - j * 14),
              condition: j ? 'Good' : condition,
              notes: 'Routine visual survey · ' + (j ? 'Good' : condition),
              version: 0,
            },
          },
          { upsert: true },
        )
      }
  }
  for (let i = 0; i < 72; i++) {
    const status: State =
      i < 52
        ? 'Resolved'
        : (['Submitted', 'Under Review', 'Assigned', 'In Progress', 'Pending Verification'] as const)[
            i % 5
          ]
    const a = registry[i < 52 ? i % 28 : i % 10],
      code = 'AQ-' + dateKey().slice(0, 4) + '-' + String(i + 1).padStart(4, '0')
    const category = i % 4 === 0 ? categories[0] : categories[i % categories.length],
      priority = levels[i % 4]
    const age = i < 52 ? 88 - i * 1.36 : 14 - (i - 52) * 0.68,
      createdAt = iso(-age),
      updatedAt = iso(-age + 0.55)
    const reporter = ids[6 + (i % 10)],
      staff = ids[1 + (i % 5)],
      assigned = !['Submitted', 'Under Review'].includes(status),
      started = assigned && status !== 'Assigned'
    const history = [
      'Submitted',
      'Under Review',
      'Assigned',
      'In Progress',
      'Pending Verification',
      'Resolved',
    ]
    await Issues.updateOne(
      { code },
      {
        $setOnInsert: {
          code,
          key: randomUUID(),
          asset: a.code,
          location: a.location,
          category,
          priority,
          severity: priority,
          reporter,
          createdAt,
          updatedAt,
          status,
          staff: assigned ? staff : undefined,
          deadline: assigned ? dateKey(Date.now() + (4 - (i % 9)) * day) : undefined,
          accepted: started ? iso(-age + 0.2) : undefined,
          response: started ? iso(-age + 0.15 + (i % 5) * 0.01) : undefined,
          resolution: i < 52 ? updatedAt : undefined,
          description:
            category + ' reported near ' + a.name + '. Please inspect and clear the affected area.',
          history: history
            .slice(0, history.indexOf(status) + 1)
            .map((s, j) => ({
              at: iso(-age + j * 0.1),
              by: j === 0 ? reporter : j === 3 || j === 4 ? staff : ids[0],
              note: 'Demo work order · ' + s,
              status: s,
            })),
        },
      },
      { upsert: true },
    )
  }
  for (const owner of ids)
    await Notices.updateOne(
      { key: 'welcome' + owner },
      { $setOnInsert: { owner, message: 'Demo inventory ready for review', at: iso(-1), url: '/map' } },
      { upsert: true },
    )
  for (const a of await inventory())
    await Risks.updateOne({ asset: a.code }, { risk: a.risk }, { upsert: true })
  console.log(
    'Fictional demo ready',
    await Assets.countDocuments(),
    await Issues.countDocuments(),
    await Inspections.countDocuments(),
  )
} finally {
  await mongoose.disconnect()
}
