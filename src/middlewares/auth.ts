import { createMiddleware } from 'hono/factory'
import { Bindings, getSupabaseAdmin } from '../lib/supabase'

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

// Middleware wajib login (semua role: client, admin, super_admin)
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const authHeader = c.req.header('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'Token autentikasi tidak ditemukan' }, 401)
  }

  const token = authHeader.replace('Bearer ', '')
  const supabase = getSupabaseAdmin(c.env)

  const { data: authData, error: authError } = await supabase.auth.getUser(token)
  if (authError || !authData.user) {
    return c.json({ error: 'Sesi tidak valid atau sudah kedaluwarsa' }, 401)
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', authData.user.id)
    .single()

  if (profileError || !profile) {
    return c.json({ error: 'Profil pengguna tidak ditemukan' }, 403)
  }

  c.set('user', profile as AuthUser)
  await next()
})

// Middleware pembatas role tertentu (misal hanya admin & super_admin)
export const requireRole = (allowedRoles: UserRole[]) => {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user')
    if (!user || !allowedRoles.includes(user.role)) {
      return c.json({ error: 'Anda tidak memiliki hak akses untuk fitur ini' }, 403)
    }
    await next()
  })
}