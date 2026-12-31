import {groq} from '../backend/provider'
import {wav} from '../frontend/src/Voice'
import {answer} from '../backend/assistant'
import {Comparisons,Reports,Chats} from '../backend/models'
import { beforeAll, afterAll, expect, it, vi } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import bcrypt from 'bcryptjs'
import sharp from 'sharp'
import { app } from '../backend/app'
import { Users, Issues, Notices, connect, Assets, Files } from '../backend/models'
import { config } from '../backend/config'
import { analysis, defaults, point, type Asset, type Issue } from '../shared/domain'
import { health, ruleBased } from '../backend/risk'
import { structured } from '../backend/ai'
import { weather } from '../backend/services'
import { v2 as cloud } from 'cloudinary'
import { clean, storeCloud } from '../backend/media'
const secret = 'SampleTest.42',
  student = request.agent(app),
  admin = request.agent(app),
  staff = request.agent(app),
  other = request.agent(app)
const credentials = { name: 'Test user', email: 'test@example.test', password: secret }
const asset = {
  code: 'DRN-101',
  name: 'North drain',
  kind: 'Open drain',
  zone: 'North',
  description: 'Test',
  frequency: 7,
  next: '2026-01-01',
  coordinates: defaults.center,
}
const body = {
  asset: asset.code,
  key: randomUUID(),
  coordinates: defaults.center,
  description: 'Blocked with plastic waste',
  category: 'Drain blockage',
  severity: 'Critical',
}
const image = readFileSync('frontend/public/icon-192.png')
let worker: string
beforeAll(async () => {
  if (!config.db.startsWith('aqualog_test_')) throw Error('Test database required')
  await connect()
  const password = await bcrypt.hash(secret, 4)
  for (const [agent, role] of [
    [admin, 'ADMIN'],
    [staff, 'MAINTENANCE'],
    [other, 'STUDENT'],
  ] as const) {
    const email = role + '@example.test'
    const u = await Users.create({ name: role, email: email.toLowerCase(), role, password })
    if (agent === staff) worker = u.id
    await agent.post('/api/auth/login').set('X-Aqua', '1').send({ email, password: secret }).expect(200)
  }
})
afterAll(async () => {
  if (mongoose.connection.name === config.db && config.db.startsWith('aqualog_test_'))
    await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
it('registration, CSRF, permissions, refresh, logout and reset', async () => {
  await request(app).get('/api/data').expect(401)
  await student.post('/api/auth/register').send(credentials).expect(403)
  await student
    .post('/api/auth/register')
    .set('X-Aqua', '1')
    .send({ ...credentials, role: 'ADMIN' })
    .expect(400)
  const response = await student
    .post('/api/auth/register')
    .set('X-Aqua', '1')
    .send(credentials)
    .expect(200)
  expect(response.body.role).toBe('STUDENT')
  expect(String(response.headers['set-cookie'])).toContain('HttpOnly')
  await student.post('/api/auth/refresh').set('X-Aqua', '1').expect(200)
  await student.post('/api/auth/logout').set('X-Aqua', '1').expect(200)
  await student.get('/api/data').expect(401)
  const forgot = await student
    .post('/api/auth/forgot')
    .set('Host', 'localhost:4000')
    .set('X-Aqua', '1')
    .send({ email: credentials.email })
    .expect(200)
  if (!process.env.SMTP_URL) {
    const token = new URL(forgot.body.preview).searchParams.get('token')
    await student
      .post('/api/auth/reset')
      .set('X-Aqua', '1')
      .send({ token, password: secret })
      .expect(200)
    await student
      .post('/api/auth/reset')
      .set('X-Aqua', '1')
      .send({ token, password: secret })
      .expect(400)
  }
  await student
    .post('/api/auth/login')
    .set('X-Aqua', '1')
    .send({ email: credentials.email, password: secret })
    .expect(200)
  await student.put('/api/assets/DRN-101').set('X-Aqua', '1').send(asset).expect(403)
  await student.post('/api/auth/users').set('X-Aqua', '1').send(credentials).expect(403)
})
it('creates and edits GeoJSON assets with version checks', async () => {
  const save = (data: unknown) =>
    admin
      .put('/api/assets/DRN-101')
      .set('X-Aqua', '1')
      .send(data as object)
  await save(asset).expect(200)
  await save({ ...asset, name: 'Edited drain', version: 0 }).expect(200)
  await save({ ...asset, version: 0 }).expect(409)
  const record = await Assets.findOne()
  expect(record?.location.coordinates).toEqual(defaults.center)
  expect(record?.name).toBe('Edited drain')
  const inspection = {
    asset: asset.code,
    key: randomUUID(),
    version: 1,
    notes: 'All clear',
    condition: 'Good',
  }
  for (let i = 0; i < 2; i++)
    await admin.post('/api/inspections').set('X-Aqua', '1').send(inspection).expect(200)
  await admin
    .post('/api/inspections')
    .set('X-Aqua', '1')
    .send({ ...inspection, key: randomUUID() })
    .expect(409)
})
it('validates photos, detects geospatial duplicates, isolates evidence and enforces work order lifecycle', async () => {
  await student
    .post('/api/photos')
    .set('X-Aqua', '1')
    .attach('photo', Buffer.from('bad'), 'test.png')
    .expect(400)
  const upload = async (agent: typeof student) =>
    (await agent.post('/api/photos').set('X-Aqua', '1').attach('photo', image, 'photo.png').expect(200))
      .body.key
  const key = await upload(student)
  await other.get('/api/photos/' + key).expect(403)
  const create = () =>
    student
      .post('/api/issues')
      .set('X-Aqua', '1')
      .send({ ...body, photos: [key] })
  const id = (await create().expect(201)).body.code
  expect((await create().expect(200)).body.code).toBe(id)
  expect(await Issues.countDocuments()).toBe(1)
  const results = await other
    .post('/api/duplicates')
    .set('X-Aqua', '1')
    .send({ ...body, key: randomUUID() })
    .expect(200)
  expect(results.body[0]).toMatchObject({ code: id, metres: 0 })
  expect(results.body[0].photo).toBeUndefined()
  expect((await other.get('/api/data')).body.issues).toHaveLength(0)
  const update = (who: typeof admin, fields: object) =>
    who
      .patch('/api/issues/' + id)
      .set('X-Aqua', '1')
      .send(fields)
  await update(other, { note: 'private' }).expect(404)
  await update(staff, { accept: true }).expect(404)
  await update(admin, { status: 'Resolved' }).expect(409)
  await update(student, { priority: 'Low' }).expect(403)
  await update(admin, { status: 'Assigned', staff: worker, deadline: '2027-01-01' }).expect(200)
  await staff.get('/api/photos/' + key).expect(200)
  await update(staff, { status: 'In Progress' }).expect(409)
  await update(staff, { accept: true }).expect(200)
  await update(staff, { status: 'In Progress' }).expect(200)
  await update(staff, { status: 'Pending Verification', note: 'Fixed' }).expect(400)
  await update(staff, {
    status: 'Pending Verification',
    after: [await upload(staff)],
    note: 'Fixed',
  }).expect(200)
  await update(staff, { status: 'Resolved' }).expect(403)
  await update(admin, { status: 'Resolved' }).expect(200)
  await update(student, { action: 'Feedback', note: 'Thank you' }).expect(200)
  expect(await Notices.countDocuments()).toBeGreaterThan(5)
  await mongoose.disconnect()
  await connect()
  const response = await student.get('/api/data').expect(200)
  expect(response.body.issues[0].history.length).toBeGreaterThan(5)
  expect(response.body.assets[0].health).toBe('Good')
  expect(
    response.body.notifications.some((n: { message: string }) => n.message.includes('Resolved')),
  ).toBe(true)
})
it('reopens verified complaints, deduplicates support and protects internal notes', async () => {
  const issue = await Issues.findOne().orFail()
  const path = '/api/issues/' + issue.code
  await admin.patch(path).set('X-Aqua', '1').send({ status: 'Reopened' }).expect(400)
  await admin
    .patch(path)
    .set('X-Aqua', '1')
    .send({ status: 'Reopened', note: 'Evidence requires another visit' })
    .expect(200)
  await staff.patch(path).set('X-Aqua', '1').send({ note: 'No longer assigned' }).expect(404)
  const support = {
    ...body,
    key: randomUUID(),
    support: issue.code,
    description: 'Additional private evidence',
  }
  for (let n = 0; n < 2; n++)
    await other.post('/api/issues').set('X-Aqua', '1').send(support).expect(200)
  const saved = await Issues.findById(issue._id).orFail()
  expect(saved.supporters).toHaveLength(1)
  expect(saved.resolution).toBeUndefined()
  const snapshot = await student.get('/api/data').expect(200)
  expect(JSON.stringify(snapshot.body.issues)).not.toContain(support.description)
  expect(snapshot.body.assets[0].health).toBe('Critical')
  await admin.patch('/api/assets/DRN-101').set('X-Aqua', '1').send({ archived: true }).expect(409)
  await admin
    .patch(path)
    .set('X-Aqua', '1')
    .send({ status: 'Rejected', note: 'Resolved by another crew' })
    .expect(200)
  for (const archived of [true, false])
    await admin.patch('/api/assets/DRN-101').set('X-Aqua', '1').send({ archived }).expect(200)
})
it('limits the assistant to the authenticated user and requires image consent', async () => {
  const privateId = (await Issues.findOne().orFail()).code
  const answer = await other
    .post('/api/ai/ask')
    .set('X-Aqua', '1')
    .send({ question: 'My reports' })
    .expect(200)
  expect(answer.text).not.toContain(privateId)
  await student
    .post('/api/ai/analyze')
    .set('X-Aqua', '1')
    .send({ photos: [randomUUID()], consent: false })
    .expect(400)
  await student
    .post('/api/ai/summary')
    .set('X-Aqua', '1')
    .send({ ids: [privateId] })
    .expect(403)
  await other.patch('/api/notifications/all').set('X-Aqua', '1').send({}).expect(200)
  expect(await Notices.countDocuments({ read: false })).toBeGreaterThan(0)
})
it('retains highest open condition and normalizes missing weather', () => {
  const a = { condition: 'Good', next: '2028-12-23', frequency: 14 } as Asset
  const issues = [
    { ...body, priority: 'Critical', status: 'Resolved', createdAt: new Date().toISOString() },
    {
      ...body,
      priority: 'Critical',
      status: 'Submitted',
      createdAt: new Date().toISOString(),
      location: point(defaults.center),
    },
  ] as unknown as Issue[]
  expect(health(a, issues)).toBe('Critical')
  expect(ruleBased(a, issues, null, defaults)).toMatchObject({
    score: 50,
    factors: { rain: null, active: 1 },
  })
})
it('validates Gemini fixture and rejects malformed model output', async () => {
  const fixture = {
    relevantImage: true,
    category: 'Drain blockage',
    suggestedSeverity: 'High',
    visibleObservations: ['debris'],
    suggestedDescription: 'Drain covered',
    recommendedActions: ['inspect'],
    uncertainties: [],
    humanReviewRequired: true,
  }
  expect(
    await structured(analysis, 'test', [image], { generate: async () => JSON.stringify(fixture) }),
  ).toEqual(fixture)
  await expect(structured(analysis, 'test', [], { generate: async () => '{}' })).rejects.toThrow()
})
it('converts image to JPEG and verifies storage record', async () => {
  expect((await sharp(await clean(image, 'image/png')).metadata()).format).toBe('jpeg')
  expect(await Files.countDocuments()).toBeGreaterThanOrEqual(2)
  const adapter = vi
    .spyOn(cloud.uploader, 'upload')
    .mockResolvedValue({ public_id: 'aqualog/fixture' } as Awaited<
      ReturnType<typeof cloud.uploader.upload>
    >)
  await storeCloud(await clean(image, 'image/png'), 'fixture')
  expect(adapter).toHaveBeenCalledWith(
    expect.stringMatching(/^data:image\/jpeg;base64,/),
    expect.objectContaining({ type: 'authenticated', public_id: 'aqualog/fixture', overwrite: false }),
  )
  adapter.mockRestore()
})
it('caches a validated weather fixture', async () => {
  const sample = {
    current: { temperature_2m: 22, rain: 1, weather_code: 3 },
    hourly: { time: ['2026-04-01T12:00'], rain: [1], precipitation_probability: [70] },
    daily: { time: ['2026-04-01'], rain_sum: [5], precipitation_probability_max: [80] },
  }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(sample)))
  expect(await weather(true)).toMatchObject(sample)
  expect(await weather()).toMatchObject(sample)
  vi.unstubAllGlobals()
})
it('connects scoped AI tools, evidence review and work-order decisions to MongoDB with provider fixtures',async()=>{
const post=(agent:typeof admin,path:string)=>agent.post('/api/'+path).set('X-Aqua','1')
const upload=async(agent:typeof admin)=>(await post(agent,'photos').attach('photo',image,'sample.png').expect(200)).body.key
const before=await upload(student),after=await upload(staff)
const fields={relevantImage:true,suggestedTitle:'Plastic on grate',category:'Drain blockage',severity:'High',description:'Debris blocks the inlet',visibleObservations:['Leaves'],recommendedActions:['obstruction'],uncertainties:[],humanReviewRequired:true}
const vision=vi.spyOn(groq,'generate')
const reply=(data:unknown)=>vision.mockResolvedValueOnce(JSON.stringify(data))
vi.stubEnv('GROQ_API_KEY','fixture')
try{
reply(fields)
const analyze=()=>post(student,'ai/analyze').send({consent:true,photos:[before]}).expect(200)
const record=(await analyze()).body
expect(record.result.suggestedTitle).toBe(fields.suggestedTitle)
expect((await analyze()).body.id).toBe(record.id)
expect(vision).toHaveBeenCalledTimes(1)
const data={...body,title:'Human title',analysisId:record.id,key:randomUUID(),photos:[before]}
await post(student,'issues').send({...data,photos:[]}).expect(409)
const id=(await post(student,'issues').send(data).expect(201)).body.code
expect((await Issues.findOne({code:id}))?.title).toBe('Human title')
reply({similar:[{index:0,reason:'same obstruction'}]})
const match=(await post(student,'duplicates').send({...body,description:'Plastic lodged in the drainage inlet',semantic:true}).expect(200)).body
expect(match[0]).toMatchObject({code:id,semantic:true})
const change=(agent:typeof admin,fields:object)=>agent.patch('/api/issues/'+id).set('X-Aqua','1').send(fields)
await change(admin,{status:'Assigned',staff:worker,deadline:'2028-03-01'}).expect(200)
await change(staff,{accept:true}).expect(200)
await change(staff,{status:'In Progress'}).expect(200)
await post(other,'ai/guidance').send({code:id,consent:true}).expect(403)
const advisory={checklist:['water'],interventions:['specialist'],verify:['signoff'],escalate:['supervisor']}
reply(advisory)
const guide=await post(staff,'ai/guidance').send({code:id,consent:true}).expect(200)
expect(guide.body.sections.Precautions[0]).toContain('Stay outside')
expect(vision.mock.calls.at(-1)?.[2]).toHaveLength(1)
expect(guide.body.sections.Equipment[0]).toContain('Drainage')
reply({explanation:'This asset scores {score}. The main contributors are {drivers}. Records show {pattern} and {active}.',prevent:['records']})
const risk=await post(admin,'ai/risk').send({code:body.asset}).expect(200)
expect(risk.body.sections['Rule-based contributors']).toBeTruthy()
expect(risk.body.fallback).toBe(false)
expect(risk.body.sections['Why this rating'][0]).toMatch(/DRN-101.*\/100/)
reply({explanation:'This asset scores 999/100.',prevent:['records']})
const fallback=await post(admin,'ai/risk').send({code:body.asset,refresh:true}).expect(200)
expect(fallback.body.fallback).toBe(true)
expect(JSON.stringify(fallback.body)).not.toContain('999/100')
await change(staff,{status:'Pending Verification',note:'Finished work',after:[after]}).expect(200)
const compare={code:id,before,after,consent:true}
await post(student,'ai/compare').send(compare).expect(403)
await post(admin,'ai/compare').send({...compare,after:randomUUID()}).expect(400)
reply({imagesComparable:true,sameLocationAssessment:'Matching grate',beforeObservations:['Trash'],afterObservations:['Clear'],visibleImprovements:['Less debris'],remainingIssues:[],workAssessment:'Apparently completed',recommendedDecision:'Recommend approval',reasoningSummary:'The grate is visible.',uncertainties:[]})
await post(admin,'ai/compare').send(compare).expect(200)
expect(await Comparisons.countDocuments({code:id})).toBe(1)
expect((await Issues.findOne({code:id}))?.status).toBe('Pending Verification')
await change(admin,{status:'Assigned',staff:worker,deadline:'2028-03-02'}).expect(400)
await change(admin,{status:'In Progress',note:'Request another viewpoint'}).expect(200)
await change(staff,{status:'Pending Verification',note:'Old proof only'}).expect(400)
await change(staff,{status:'Pending Verification',note:'Another photograph',after:[await upload(staff)]}).expect(200)
await change(admin,{status:'Assigned',note:'Insufficient evidence',staff:worker,deadline:'2028-03-02'}).expect(200)
reply({highlights:[2,1],recommendations:['revisit'],focus:'water'})
const report=await post(admin,'ai/reports').send({title:'Daily AI Summary'}).expect(200)
expect(report.body.table.some((r:string[])=>r[0]===id)).toBe(true)
expect(await Reports.countDocuments()).toBe(1)
await student.get('/api/ai/reports').expect(403)
const fetchMock=vi.fn()
vi.stubGlobal('fetch',fetchMock)
for(const agent of [student,other,admin,staff]){
fetchMock.mockResolvedValueOnce(Response.json({choices:[{message:{tool_calls:[{function:{name:'getComplaintDetails',arguments:'{}'}}]}}]}))
const response=await post(agent,'ai/ask').send({question:'Show complaint '+id}).expect(200)
expect(response.text.includes(id)).toBe(agent!==other)
}
fetchMock.mockImplementation(async(url)=>String(url)==='data:,'?new Response(''):Response.json({text:'Boys hostel drain blocked'}))
reply({...fields,location:'Boys Hostel'})
const audio=Buffer.from(await wav(new Float32Array(16000)).arrayBuffer())
const response=await post(student,'ai/voice').field('language','auto').field('consent','true').attach('audio',audio,'voice.wav')
expect(response.body.error).toBeUndefined();expect(response.status).toBe(200)
expect(response.body.fields.location).toBe('Boys Hostel')
expect(response.body.matches).toHaveLength(0)
await post(student,'ai/voice').field('language','hi').field('consent','true').attach('audio',image,'voice.wav').expect(400)
}finally{vi.unstubAllEnvs();vi.unstubAllGlobals();vision.mockRestore()}
})
it('keeps the selected critical drain across five turns and isolates and clears conversation memory',async()=>{
  await Assets.updateOne({code:asset.code},{condition:'Critical'})
  const thread=randomUUID()
  const ask=async(question:string,agent=admin,id=thread)=>(await agent.post('/api/ai/ask').set('X-Aqua','1').send({question,thread:id}).expect(200)).text
  expect(await ask('Which drainage points are critical?')).toContain(asset.code)
  expect(await ask('Why is the first one critical?')).toContain('recorded condition is critical')
  expect(await ask('When was it last inspected?')).toContain('Good')
  expect(await ask('Show its previous complaints.')).toContain('/issues/AQ-')
  const recommendation=await ask('What maintenance action is recommended?')
  expect(recommendation).toContain(asset.code)
  expect(recommendation).toContain('Recommended maintenance')
  expect(await ask('Show more details',other)).not.toContain(asset.code)
  expect(await ask('Show more details',admin,randomUUID())).not.toContain(asset.code)
  await admin.delete('/api/ai/ask?thread='+thread).set('X-Aqua','1').expect(200)
  expect(await ask('Show more details')).not.toContain(asset.code)
})
it('rechecks a contextual complaint when the assignment changes',async()=>{
  const thread=randomUUID()
  const user={_id:worker,role:'MAINTENANCE' as const,name:'Test',email:'',alerts:false,disabled:false}
  const complaint=await Issues.findOne({staff:worker}).orFail()
  const question='Show complaint '+complaint.code
  const text=await answer(user,question,undefined,thread)
  expect(text).toContain(complaint.code)
  await Chats.create({owner:worker,thread,role:user.role,question,answer:text,at:new Date().toISOString()})
  expect(await answer(user,'Show more details',undefined,thread)).toContain(complaint.code)
  await Issues.updateOne({_id:complaint._id},{$unset:{staff:1}})
  expect(await answer(user,'Show more details',undefined,thread)).not.toContain(complaint.code)
  expect(await answer({...user,role:'ADMIN'},'Show more details',undefined,thread)).not.toContain(complaint.code)
})


