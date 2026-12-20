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
  expense_category: z.enum(['BELANJA', 'PINJAMAN']).optional().nullable(),
  borrower_name: z.string().optional().nullable(),
  loan_status: z.enum(['BELUM_LUNAS', 'LUNAS']).optional().nullable(),
  parent_loan_id: z.number().int().positive().optional().nullable(),
})

const bulkTransactionSchema = z.object({
  items: z.array(transactionItemSchema).min(1, 'Minimal ada 1 baris transaksi'),
})

const repaySchema = z.object({
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD').optional(),
  amount: z.number().positive('Nominal pembayaran harus lebih dari 0').optional(),
  notes: z.string().optional().nullable(),
})

export const transactionRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  // 1. Ambil semua data rekapan + nama admin penginput & pengedit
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

      // Ambil ID baris yang baru dibuat (RPC biasanya mengembalikan row atau array of row)
      const insertedId =
        typeof data === 'number'
          ? data
          : Array.isArray(data)
            ? data[0]?.id
            : data?.id

      const isLoan = body.type === 'OUT' && body.expense_category === 'PINJAMAN'

      if (insertedId && body.type === 'OUT') {
        const { error: updateErr } = await supabase
          .from('transactions')
          .update({
            expense_category: isLoan ? 'PINJAMAN' : 'BELANJA',
            borrower_name: isLoan ? (body.borrower_name ?? body.actor_name) : null,
            loan_status: isLoan ? (body.loan_status ?? 'BELUM_LUNAS') : null,
          })
          .eq('id', insertedId)

        if (updateErr) return c.json({ error: updateErr.message }, 500)
      }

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

      const isLoan = body.type === 'OUT' && body.expense_category === 'PINJAMAN'

      const { error: updateErr } = await supabase
        .from('transactions')
        .update({
          expense_category: body.type === 'OUT' ? (isLoan ? 'PINJAMAN' : 'BELANJA') : null,
          borrower_name: isLoan ? (body.borrower_name ?? body.actor_name) : null,
          loan_status: isLoan ? (body.loan_status ?? 'BELUM_LUNAS') : null,
        })
        .eq('id', id)

      if (updateErr) return c.json({ error: updateErr.message }, 500)

      return c.json({ message: 'Transaksi berhasil diperbarui dan saldo dihitung ulang' })
    }
  )

  // 5. Tandai pinjaman lunas + otomatis buat Pemasukan pengembalian dana
  // 5. Catat pelunasan / cicilan pinjaman + hitung sisa otomatis
  .post(
    '/:id/repay',
    requireRole(['admin', 'super_admin']),
    zValidator('json', repaySchema),
    async (c) => {
      const id = Number(c.req.param('id'))
      if (Number.isNaN(id)) return c.json({ error: 'ID transaksi tidak valid' }, 400)

      const body = c.req.valid('json')
      const user = c.get('user')
      const supabase = getSupabaseAdmin(c.env)

      // Ambil data pinjaman induk
      const { data: loan, error: fetchErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('id', id)
        .single()

      if (fetchErr || !loan) return c.json({ error: 'Data pinjaman tidak ditemukan' }, 404)
      if (loan.expense_category !== 'PINJAMAN') {
        return c.json({ error: 'Transaksi ini bukan pinjaman' }, 400)
      }
      if (loan.loan_status === 'LUNAS') {
        return c.json({ error: 'Pinjaman ini sudah lunas' }, 400)
      }

      // Hitung total cicilan yang sudah pernah masuk sebelumnya
      const { data: prevRepayments } = await supabase
        .from('transactions')
        .select('amount')
        .eq('parent_loan_id', id)
        .eq('type', 'IN')

      const alreadyPaid = (prevRepayments || []).reduce((sum, r) => sum + Number(r.amount || 0), 0)
      const totalLoan = Number(loan.amount)
      const remainingBefore = Math.max(totalLoan - alreadyPaid, 0)

      const payAmount = body.amount ? Number(body.amount) : remainingBefore
      if (payAmount <= 0) {
        return c.json({ error: 'Nominal pembayaran harus lebih dari 0' }, 400)
      }
      if (payAmount > remainingBefore) {
        return c.json(
          { error: `Nominal melebihi sisa pinjaman (Rp ${remainingBefore.toLocaleString('id-ID')})` },
          400
        )
      }

      const borrower = loan.borrower_name || loan.actor_name
      const repayDate = body.transaction_date || new Date().toISOString().slice(0, 10)
      const newRemaining = remainingBefore - payAmount
      const isNowPaidOff = newRemaining <= 0

      // 1. Insert baris Pemasukan (IN) melalui RPC agar saldo berantai langsung naik
      const label = isNowPaidOff ? 'Pelunasan Pinjaman' : 'Cicilan Pinjaman'
      const defaultNote = isNowPaidOff
        ? `Pelunasan penuh pinjaman #${loan.id} (${loan.transaction_date})`
        : `Cicilan pinjaman #${loan.id} — sisa Rp ${newRemaining.toLocaleString('id-ID')}`

      const { data: repayment, error: insertErr } = await supabase.rpc('insert_single_transaction', {
        p_transaction_date: repayDate,
        p_actor_name: borrower,
        p_type: 'IN',
        p_source_or_destination: `${label} - ${borrower}`,
        p_amount: payAmount,
        p_notes: body.notes?.trim() || defaultNote,
        p_recorded_by: user.id,
      })

      if (insertErr) return c.json({ error: insertErr.message }, 500)

      // 2. Hubungkan baris pemasukan tadi ke pinjaman induk (parent_loan_id)
      const insertedId =
        typeof repayment === 'number'
          ? repayment
          : Array.isArray(repayment)
            ? repayment[0]?.id
            : repayment?.id

      if (insertedId) {
        await supabase
          .from('transactions')
          .update({ parent_loan_id: id })
          .eq('id', insertedId)
      }

      // 3. Jika sisa sudah 0, ubah status pinjaman induk menjadi LUNAS
      if (isNowPaidOff) {
        const { error: statusErr } = await supabase
          .from('transactions')
          .update({ loan_status: 'LUNAS', updated_by: user.id })
          .eq('id', id)

        if (statusErr) return c.json({ error: statusErr.message }, 500)
      }

      return c.json({
        message: isNowPaidOff
          ? `Pinjaman atas nama ${borrower} telah LUNAS.`
          : `Cicilan Rp ${payAmount.toLocaleString('id-ID')} dicatat. Sisa pinjaman ${borrower}: Rp ${newRemaining.toLocaleString('id-ID')}.`,
        remaining: newRemaining,
        loan_status: isNowPaidOff ? 'LUNAS' : 'BELUM_LUNAS',
        data: repayment,
      })
    }
  )