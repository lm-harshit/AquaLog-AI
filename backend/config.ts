import {config as loadEnv} from 'dotenv'
import {resolve} from 'node:path'
import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import pino from 'pino'
const base=resolve(import.meta.dirname,'..')
export const root=fs.existsSync(resolve(base,'package.json'))?base:resolve(base,'..')
loadEnv({path:resolve(root,'.env'),quiet:true})
export const log = pino()
const env = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//)
      .default('mongodb://127.0.0.1:27017/aqualog'),
    DEMO_MODE: z.enum(['true', 'false']).default('true'),
    CLIENT_URL: z.url().default('http://localhost:5173'),
    APP_BASE_URL: z.url().default('http://localhost:5173'),
    WEATHER_API_URL: z.url().default('https://api.open-meteo.com/v1/forecast'),
    AI_PROVIDER:z.enum(['groq','gemini']).default('groq'),
    GROQ_TEXT_MODEL:z.string().default('openai/gpt-oss-120b'),
    GROQ_VISION_MODEL:z.string().default('qwen/qwen3.8-27b'),
    GROQ_SPEECH_MODEL:z.string().default('whisper-large-v3-turbo'),
    GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  })
  .parse(process.env)
export const prod = env.NODE_ENV === 'production',
  demo = env.DEMO_MODE === 'true'
if (
  prod &&
  (demo ||
    !process.env.JWT_SECRET ||
    ![env.CLIENT_URL, env.APP_BASE_URL].every((u) => u.startsWith('https://')))
)
  throw Error('Production requires live mode, HTTPS and JWT_SECRET')
fs.mkdirSync(resolve(root,'.local'), { recursive: true })
const path = resolve(root,'.local/secret')
if (!prod && !fs.existsSync(path))
  fs.writeFileSync(path, randomBytes(48).toString('hex'), { mode: 0o600 })
export const secret = z
  .string()
  .min(32)
  .parse(process.env.JWT_SECRET || fs.readFileSync(path, 'utf8'))
export const config = {
  ...env,
  db:
    env.NODE_ENV === 'test'
      ? process.env.AQUA_RESTART==='1'?'aqualog_restart_'+process.ppid:'aqualog_test_'+process.pid
      : !prod && demo && process.env.AQUA_E2E === '1'
        ? 'aqualog_e2e_' + process.pid
        : demo
          ? 'aqualog_demo'
          : 'aqualog_live',
  origin: new URL(env.CLIENT_URL).origin,
}
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export function check(value: unknown, status = 400, message = 'Invalid request'): asserts value {
  if (!value) throw new Problem(status, message)
}
export const now = () => new Date().toISOString()
