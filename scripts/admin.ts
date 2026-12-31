import mongoose from 'mongoose'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { Users, connect } from '../backend/models.js'
import { password } from '../backend/auth.js'
import { demo, check } from '../backend/config.js'
check(!demo, 400, 'Use seed for demo')
const email = z.email().toLowerCase().parse(process.env.ADMIN_EMAIL)
const pass = password.parse(process.env.ADMIN_PASSWORD)
await connect()
try {
  check(!(await Users.exists({ role: 'ADMIN' })), 409, 'An administrator exists')
  await Users.create({
    name: 'Campus administrator',
    email,
    password: await bcrypt.hash(pass, 12),
    role: 'ADMIN',
  })
} finally {
  await mongoose.disconnect()
}
