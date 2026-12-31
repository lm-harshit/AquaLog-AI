import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    env: {
      MONGODB_URI: 'mongodb://127.0.0.1:27017/aqualog',
      SMTP_URL: '',
      GEMINI_API_KEY: '', GROQ_API_KEY:'', AI_PROVIDER:'groq',
      CLOUDINARY_API_KEY: '',
    },
    include: ['tests/**/*.test.{ts,tsx}'],
    testTimeout: 25000,
    hookTimeout: 30000,
  },
})
