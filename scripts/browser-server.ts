import fs from 'node:fs/promises'
import express from 'express'
import { resolve } from 'node:path'
import mongoose from 'mongoose'
Object.assign(process.env, {
  PORT: '5180',
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/aqualog',
  CLIENT_URL: 'http://localhost:5180',
  APP_BASE_URL: 'http://localhost:5180',
  AQUA_E2E: '1',
  DEMO_MODE: 'true',
  GEMINI_API_KEY: '', GROQ_API_KEY:'', AI_PROVIDER:'groq',
  CLOUDINARY_API_KEY: '',
  SMTP_URL: '',
  WEATHER_API_URL: 'http://127.0.0.1:5181/',
})
await import('./seed.js')
const { app } = await import('../backend/app.js')
const { config } = await import('../backend/config.js')
await fs.writeFile('.local/e2e-db', config.db)
app.use(express.static('frontend/dist'))
app.get('/{*path}', (_req, res) => res.sendFile(resolve('frontend/dist/index.html')))
await import('../backend/index.js')
async function teardown() {
  if (mongoose.connection.name === config.db && config.db === 'aqualog_e2e_' + process.pid)
    await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
  process.exit()
}
process.once('SIGINT', teardown)
process.once('SIGTERM', teardown)
