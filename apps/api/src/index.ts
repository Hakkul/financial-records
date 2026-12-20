import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { AppEnv } from './middlewares/auth'
import { authRoutes } from './routes/auth'
import { transactionRoutes } from './routes/transactions'
import { userRoutes } from './routes/users'

const app = new Hono<AppEnv>()

app.use(
  '/api/*',
  cors({
    origin: (origin) => {
      if (
        origin.startsWith('http://localhost') ||
        origin === 'https://upj-tkj-smkdt.pages.dev' ||
        origin.endsWith('.upj-tkj-smkdt.pages.dev')
      ) {
        return origin
      }
      return 'https://upj-tkj-smkdt.pages.dev'
    },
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