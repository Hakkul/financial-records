import { createMiddleware } from 'hono/factory'
import { type Bindings, getSupabaseAdmin, getSupabaseAnon } from '../lib/supabase'

export type UserRole = 'super_admin' | 'admin' | 'client'

export type AuthUser = {
  id: string
  email: string
  full_name: string
  role: UserRole
}

export type AppEnv = {
  Bindings: Bindings
  Variables: {
    user: AuthUser
  }
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  try {
    const authHeader = c.req.header('Authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json({ error: 'Token autentikasi tidak ditemukan' }, 401)
    }

    const token = authHeader.replace('Bearer ', '')
    const supabaseAnon = getSupabaseAnon(c.env)
    const supabaseAdmin = getSupabaseAdmin(c.env)

    // 1. Verifikasi token JWT menggunakan client Anon/Publishable
    const { data: authData, error: authError } = await supabaseAnon.auth.getUser(token)
    if (authError || !authData.user) {
      return c.json({ error: 'Sesi tidak valid atau sudah kedaluwarsa' }, 401)
    }

    // 2. Ambil data profil & role menggunakan client Admin/Secret
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, role')
      .eq('id', authData.user.id)
      .single()

    if (profileError || !profile) {
      return c.json({ error: 'Profil pengguna tidak ditemukan di tabel profiles' }, 403)
    }

    c.set('user', profile as AuthUser)
    await next()
  } catch (err: any) {
    console.error('Error di requireAuth:', err)
    return c.json({ error: err.message || 'Internal Server Error pada Auth' }, 500)
  }
})

export const requireRole = (allowedRoles: UserRole[]) => {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user')
    if (!user || !allowedRoles.includes(user.role)) {
      return c.json({ error: 'Anda tidak memiliki hak akses untuk fitur ini' }, 403)
    }
    await next()
  })
}