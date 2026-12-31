import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { app } from './app.js'
import { connect } from './models.js'
import { config, log, prod } from './config.js'
import { authenticate } from './auth.js'
import { bind, periodic } from './services.js'
await connect()
const server = createServer(app)
const io = new Server(server, {
  cors: { origin: config.origin, credentials: true },
  allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === config.origin),
})
bind(io)
io.use(async (socket, next) => {
  const token = socket.handshake.headers.cookie?.match(/(?:^|;\s*)access=([^;]+)/)?.[1]
  const u = await authenticate(token)
  if (!u) return next(Error('Unauthorized'))
  socket.data.owner = u._id
  next()
})
io.on('connection', (s) => {
  s.join(s.data.owner)
  const timer = setTimeout(() => s.disconnect(true), 900000)
  s.on('disconnect', () => clearTimeout(timer))
})
server.listen(config.PORT, prod ? '0.0.0.0' : '127.0.0.1', () =>
  log.info({ port: config.PORT, database: config.db }, 'AquaLog ready'),
)
const refresh = () => periodic().catch((e) => log.warn({ name: e.name }, 'Periodic check failed'))
refresh()
setInterval(refresh, 1800000).unref()
