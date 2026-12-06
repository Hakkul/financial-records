import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { AppEnv } from './middlewares/auth'
import { authRoutes } from './routes/auth'
import { transactionRoutes } from './routes/transactions'
import { userRoutes } from './routes/users'
import { retryable } from 'cloudflare:durable-objects'

const app = new Hono<AppEnv>()

app.use(
  '/api/*',
  cors({
    origin: ['http://localhost:5173'], // Nanti bisa ditambah domain Cloudflare Pages Anda
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
)

app.get('/', (c) => {
  return c.text('server aktiv')
})

const routes = app
  .basePath('/api')
  .get('/health', (c) => c.json({ status: 'ok', service: 'kas-tkj-api' }))
  .route('/auth', authRoutes)
  .route('/transactions', transactionRoutes)
  .route('/users', userRoutes)

export type AppType = typeof routes
export default app