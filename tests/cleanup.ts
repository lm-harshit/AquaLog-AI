import mongoose from 'mongoose'
import fs from 'node:fs/promises'
export default async function cleanup() {
  const db = await fs.readFile('.local/e2e-db', 'utf8').catch(() => null)
  if (!db || !/^aqualog_e2e_\d+$/.test(db)) return
  await mongoose.connect('mongodb://127.0.0.1:27017/' + db)
  try {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
  } finally {
    await mongoose.disconnect()
  }
}
