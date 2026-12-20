import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { getSupabaseAdmin } from '../lib/supabase'
import { type AppEnv, requireAuth, requireRole } from '../middlewares/auth'

const transactionItemSchema = z.object({
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD'),
  actor_name: z.string().min(1, 'Nama pengambil/penyetor wajib diisi'),
  type: z.enum(['IN', 'OUT']),
  source_or_destination: z.string().min(1, 'Sumber/tujuan dana wajib diisi'),
  amount: z.number().positive('Nominal harus lebih dari 0'),
  notes: z.string().optional().nullable(),
})

const bulkTransactionSchema = z.object({
  items: z.array(transactionItemSchema).min(1, 'Minimal ada 1 baris transaksi'),
})

export const transactionRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  // 1. Ambil semua data rekapan + nama admin penginput & pengedit (Bisa diakses Client, Admin, Super Admin)
  .get('/', async (c) => {
    const supabase = getSupabaseAdmin(c.env)
    const { start_date, end_date } = c.req.query()

    let query = supabase
      .from('transactions')
      .select(`
        *,
        recorder:profiles!transactions_recorded_by_fkey(full_name, email),
        updater:profiles!transactions_updated_by_fkey(full_name, email)
      `)
      .order('transaction_date', { ascending: true })
      .order('id', { ascending: true })

    if (start_date) query = query.gte('transaction_date', start_date)
    if (end_date) query = query.lte('transaction_date', end_date)

    const { data, error } = await query
    if (error) return c.json({ error: error.message }, 500)

    return c.json({ data })
  })

  // 2. Tambah 1 transaksi (Khusus Admin & Super Admin)
  .post(
    '/',
    requireRole(['admin', 'super_admin']),
    zValidator('json', transactionItemSchema),
    async (c) => {
      const body = c.req.valid('json')
      const user = c.get('user')
      const supabase = getSupabaseAdmin(c.env)

      const { data, error } = await supabase.rpc('insert_single_transaction', {
        p_transaction_date: body.transaction_date,
        p_actor_name: body.actor_name,
        p_type: body.type,
        p_source_or_destination: body.source_or_destination,
        p_amount: body.amount,
        p_notes: body.notes ?? null,
        p_recorded_by: user.id,
      })

      if (error) return c.json({ error: error.message }, 500)
      return c.json({ message: 'Transaksi berhasil dicatat', data }, 201)
    }
  )

  // 3. Bulk Upload dari Excel (Khusus Admin & Super Admin)
  .post(
    '/bulk',
    requireRole(['admin', 'super_admin']),
    zValidator('json', bulkTransactionSchema),
    async (c) => {
      const { items } = c.req.valid('json')
      const user = c.get('user')
      const supabase = getSupabaseAdmin(c.env)

      const { data: insertedCount, error } = await supabase.rpc('insert_bulk_transactions', {
        p_items: items,
        p_recorded_by: user.id,
      })

      if (error) return c.json({ error: error.message }, 500)
      return c.json({ message: `${insertedCount} transaksi dari Excel berhasil direkap` }, 201)
    }
  )

  // 4. Edit transaksi & hitung ulang saldo setelahnya (Khusus Admin & Super Admin)
  .put(
    '/:id',
    requireRole(['admin', 'super_admin']),
    zValidator('json', transactionItemSchema),
    async (c) => {
      const id = Number(c.req.param('id'))
      if (Number.isNaN(id)) return c.json({ error: 'ID transaksi tidak valid' }, 400)

      const body = c.req.valid('json')
      const user = c.get('user')
      const supabase = getSupabaseAdmin(c.env)

      const { error } = await supabase.rpc('update_transaction_and_recalculate', {
        p_id: id,
        p_transaction_date: body.transaction_date,
        p_actor_name: body.actor_name,
        p_type: body.type,
        p_source_or_destination: body.source_or_destination,
        p_amount: body.amount,
        p_notes: body.notes ?? null,
        p_updated_by: user.id,
      })

      if (error) return c.json({ error: error.message }, 500)
      return c.json({ message: 'Transaksi berhasil diperbarui dan saldo dihitung ulang' })
    }
  )