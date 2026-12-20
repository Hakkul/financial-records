import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { getSupabaseAdmin } from '../lib/supabase'
import { type AppEnv, requireAuth, requireRole } from '../middlewares/auth'

const createUserSchema = z.object({
  full_name: z.string().min(2, 'Nama lengkap wajib diisi'),
  email: z.string().email('Email tidak valid'),
  password: z.string().min(6, 'Password minimal 6 karakter'),
  role: z.enum(['super_admin', 'admin', 'client']),
})

const updateRoleSchema = z.object({
  role: z.enum(['super_admin', 'admin', 'client']),
})

export const userRoutes = new Hono<AppEnv>()
  .use('*', requireAuth, requireRole(['super_admin']))
  // 1. Daftar semua user
  .get('/', async (c) => {
    const supabase = getSupabaseAdmin(c.env)
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) return c.json({ error: error.message }, 500)
    return c.json({ data })
  })

  // 2. Buat akun guru (admin) atau client baru
  .post('/', zValidator('json', createUserSchema), async (c) => {
    const { full_name, email, password, role } = c.req.valid('json')
    const supabase = getSupabaseAdmin(c.env)

    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name, role },
    })

    if (error) return c.json({ error: error.message }, 400)
    return c.json({ message: 'Akun berhasil dibuat', user: data.user }, 201)
  })

  // 3. Ubah role user
  .patch('/:id/role', zValidator('json', updateRoleSchema), async (c) => {
    const id = c.req.param('id')
    const { role } = c.req.valid('json')
    const supabase = getSupabaseAdmin(c.env)

    const { error } = await supabase.from('profiles').update({ role }).eq('id', id)
    if (error) return c.json({ error: error.message }, 500)

    return c.json({ message: 'Role pengguna berhasil diperbarui' })
  })