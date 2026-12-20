import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { getSupabaseAnon } from '../lib/supabase'
import { type AppEnv, requireAuth } from '../middlewares/auth'

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
})

export const authRoutes = new Hono<AppEnv>()
  .post('/login', zValidator('json', loginSchema), async (c) => {
    const { email, password } = c.req.valid('json')
    const supabase = getSupabaseAnon(c.env)

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error || !data.session) {
      return c.json({ error: error?.message || 'Email atau password salah' }, 401)
    }

    return c.json(
      {
        access_token: data.session.access_token,
        user: data.user,
      },
      200
    )
  })
  .get('/me', requireAuth, async (c) => {
    const user = c.get('user')
    return c.json({ user }, 200)
  })

export default authRoutes