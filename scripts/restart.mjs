import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import {randomUUID} from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
const base = 'http://127.0.0.1:5195'
let cookie = '',
  previous
const db='aqualog_restart_'+process.pid
const conn=await mongoose.createConnection('mongodb://127.0.0.1:27017/'+db).asPromise()
assert.equal((await conn.db.listCollections().toArray()).length,0)
try{
const user=await conn.db.collection('users').insertOne({email:'student@aqualog.test',name:'Test',role:'STUDENT',disabled:false,password:await bcrypt.hash('AquaDemo!26',4)})
await conn.db.collection('complaints').insertOne({code:'AQ-TEST-001',reporter:String(user.insertedId),key:randomUUID(),status:'Submitted',history:[{note:'Restart test',status:'Submitted'}]})
for (let step = 0; step < 2; step++) {
  const service = spawn(process.execPath, ['dist/backend/index.js'], {
    windowsHide: true,
    env: {
      ...process.env,
      PORT: '5195',
      DEMO_MODE: 'true',
      NODE_ENV:'test',AQUA_RESTART:'1',GROQ_API_KEY:'',GEMINI_API_KEY:'',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/aqualog',
      WEATHER_API_URL: 'http://127.0.0.1:5196/',
      AQUA_E2E: '0',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    let ready = false
    service.stdout.on('data', (data) => {
      if (String(data).includes('AquaLog ready')) ready = true
    })
    for (let i = 0; i < 150 && !ready && service.exitCode === null; i++) await delay(100)
    assert(ready, 'Temporary API failed to start')
    if (!step) {
      const login = await fetch(base + '/api/auth/login', {
        method: 'POST',
        headers: { 'X-Aqua': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@aqualog.test', password: 'AquaDemo!26' }),
      })
      assert.equal(login.status, 200)
      cookie = login.headers
        .getSetCookie()
        .map((s) => s.split(';')[0])
        .join('; ')
    }
    const response = await fetch(base + '/api/data', { headers: { cookie } })
    assert.equal(response.status, 200)
    const data = await response.json()
    const snapshot = data.issues.map((i) => [i.code, i.status, i.history.length])
    assert(snapshot.length > 0)
    if (step) assert.deepEqual(snapshot, previous)
    previous = snapshot
  } finally {
    if (service.exitCode === null) {
      const closed = once(service, 'exit')
      service.kill()
      await closed
    }
  }
}
console.log('Session and complaint histories survived an API process restart.')
}finally{await conn.dropDatabase();await conn.close()}
