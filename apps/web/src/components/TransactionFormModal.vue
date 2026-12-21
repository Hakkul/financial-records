<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { api } from '../lib/api'
import { currentUser } from '../lib/auth'
import { formatRupiah } from '../lib/format'
import type { MappedTransaction } from '../types/transaction'

export interface ItemDraft {
  id: string
  nama_barang: string
  harga_satuan: number | null
  jml: number
}

const props = defineProps<{
  visible: boolean
  editingRow: MappedTransaction | null
}>()

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'success', message: string): void
  (e: 'error', message: string): void
}>()

const queryClient = useQueryClient()
const isSubmitting = ref(false)
const submitProgress = ref('')

// Form Header Umum
const transactionDate = ref<string>(new Date().toISOString().split('T')[0])
const transactionType = ref<'IN' | 'OUT'>('OUT')
const expenseCategory = ref<'BELANJA' | 'PINJAMAN'>('BELANJA')
const storeOrNotes = ref<string>('')

// Khusus Pengeluaran: Pinjaman
const borrowerName = ref<string>('')
const loanAmount = ref<number | null>(null)

// Khusus Pemasukan: Penjualan vs Pelunasan Pinjaman
const incomeCategory = ref<'PENJUALAN' | 'PELUNASAN'>('PENJUALAN')
const selectedLoanId = ref<number | null>(null)
const repaymentAmount = ref<number | null>(null)
const repaymentMethod = ref<'TUNAI' | 'BARANG'>('TUNAI')

// Daftar Barang Multi-Item (Belanja / Penjualan Umum / Pelunasan via Barang)
const items = ref<ItemDraft[]>([])

// Penyesuaian Belanja Marketplace (Ongkir & Diskon)
const shippingAndFee = ref<number | null>(null)
const discountAmount = ref<number | null>(null)

const loadedTransactions = ref<any[]>([])
const isLoadingLoans = ref(false)

async function fetchUnpaidLoans() {
  isLoadingLoans.value = true
  try {
    const res = await api.api.transactions.$get()
    if (res.ok) {
      const json = (await res.json()) as any
      loadedTransactions.value = Array.isArray(json) ? json : json?.data || []
    }
  } catch (err) {
    console.error('Gagal memuat daftar pinjaman:', err)
  } finally {
    isLoadingLoans.value = false
  }
}

// Ambil nama penginput dari user yang sedang login
const actorName = computed(() => {
  const user = currentUser?.value as any
  if (!user) return 'Admin TKJ'
  const rawName = user.full_name || user.name || user.email || 'Admin TKJ'
  return String(rawName).split('@')[0]
})

function createEmptyItem(): ItemDraft {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    nama_barang: '',
    harga_satuan: null,
    jml: 1,
  }
}

const isLoanMode = computed(
  () => transactionType.value === 'OUT' && expenseCategory.value === 'PINJAMAN'
)

const isRepaymentMode = computed(
  () => !props.editingRow && transactionType.value === 'IN' && incomeCategory.value === 'PELUNASAN'
)

const isRepaymentByGoods = computed(
  () => isRepaymentMode.value && repaymentMethod.value === 'BARANG'
)

// Ambil daftar pinjaman belum lunas dari cache query ['transactions']
const unpaidLoans = computed(() => {
  const rows = loadedTransactions.value

  // Hitung total cicilan yang sudah masuk per parent_loan_id
  const paidByLoan = new Map<number, number>()
  for (const r of rows) {
    if (r.type === 'IN' && r.parent_loan_id) {
      const pid = Number(r.parent_loan_id)
      paidByLoan.set(pid, (paidByLoan.get(pid) || 0) + Number(r.amount || 0))
    }
  }

  return rows
    .filter((r) => r.type === 'OUT' && r.expense_category === 'PINJAMAN' && r.loan_status !== 'LUNAS')
    .map((r) => {
      const total = Number(r.amount || 0)
      const paid = paidByLoan.get(Number(r.id)) || 0
      const remaining = Math.max(total - paid, 0)
      return {
        id: Number(r.id),
        borrower_name: r.borrower_name || r.actor_name || 'Tanpa Nama',
        transaction_date: r.transaction_date,
        total,
        paid,
        remaining,
      }
    })
    .filter((l) => l.remaining > 0)
})

const selectedLoan = computed(() =>
  unpaidLoans.value.find((l) => l.id === selectedLoanId.value) || null
)

// Saat peminjam dipilih, otomatis isi nominal sesuai sisa hutang (khusus mode Tunai)
watch(selectedLoanId, (newId) => {
  const found = unpaidLoans.value.find((l) => l.id === newId)
  repaymentAmount.value = found ? found.remaining : null
})

// Perhitungan Otomatis
const itemsSubtotal = computed(() =>
  items.value.reduce((sum, item) => {
    const price = Number(item.harga_satuan || 0)
    const qty = Number(item.jml || 0)
    return sum + price * qty
  }, 0)
)

const effectiveRepaymentAmount = computed(() => {
  if (isRepaymentByGoods.value) return itemsSubtotal.value
  return Number(repaymentAmount.value || 0)
})

// Sisa setelah pembayaran saat ini
const remainingAfterPay = computed(() => {
  if (!selectedLoan.value) return 0
  return selectedLoan.value.remaining - effectiveRepaymentAmount.value
})

const grandTotal = computed(() => {
  if (isLoanMode.value) return Number(loanAmount.value || 0)
  if (isRepaymentMode.value) return effectiveRepaymentAmount.value
  const fee = Number(shippingAndFee.value || 0)
  const disc = Number(discountAmount.value || 0)
  if (transactionType.value === 'IN') {
    return itemsSubtotal.value
  }
  return itemsSubtotal.value + fee - disc
})

watch(
  () => props.visible,
  (isOpen) => {
    if (!isOpen) return

    submitProgress.value = ''
    if (props.editingRow) {
      // Mode Edit Transaksi Satuan
      const rowAny = props.editingRow as any
      transactionDate.value = props.editingRow.transaction_date
      transactionType.value = props.editingRow.type
      expenseCategory.value =
        props.editingRow.type === 'OUT' && rowAny.expense_category === 'PINJAMAN'
          ? 'PINJAMAN'
          : 'BELANJA'
      borrowerName.value = rowAny.borrower_name || ''
      loanAmount.value = expenseCategory.value === 'PINJAMAN' ? props.editingRow.amount : null
      incomeCategory.value = 'PENJUALAN'
      selectedLoanId.value = null
      repaymentAmount.value = null
      repaymentMethod.value = 'TUNAI'
      storeOrNotes.value = props.editingRow.notes || ''
      items.value = [
        {
          id: String(props.editingRow.id),
          nama_barang: props.editingRow.nama_barang,
          harga_satuan: props.editingRow.harga_satuan,
          jml: props.editingRow.jml,
        },
      ]
      shippingAndFee.value = null
      discountAmount.value = null
    } else {
      // Mode Tambah Transaksi Baru
      transactionDate.value = new Date().toISOString().split('T')[0]
      transactionType.value = 'OUT'
      expenseCategory.value = 'BELANJA'
      borrowerName.value = ''
      loanAmount.value = null
      incomeCategory.value = 'PENJUALAN'
      selectedLoanId.value = null
      repaymentAmount.value = null
      repaymentMethod.value = 'TUNAI'
      storeOrNotes.value = ''
      items.value = [createEmptyItem()]
      shippingAndFee.value = null
      discountAmount.value = null

      fetchUnpaidLoans()
    }
  }
)

watch(incomeCategory, (newCat) => {
  if (props.visible && !props.editingRow && newCat === 'PELUNASAN') {
    fetchUnpaidLoans()
  }
})

function addItemRow() {
  items.value.push(createEmptyItem())
}

function removeItemRow(index: number) {
  if (items.value.length <= 1) return
  items.value.splice(index, 1)
}

function generateBatchCode(): string {
  const datePart = transactionDate.value.replace(/-/g, '')
  const randPart = Math.random().toString(36).substring(2, 6).toUpperCase()
  return `NOTA-${datePart}-${randPart}`
}

function closeModal() {
  if (isSubmitting.value) return
  emit('update:visible', false)
}

async function handleSubmit() {
  isSubmitting.value = true

  try {
    // 1. Khusus Mode Pelunasan / Cicilan Pinjaman (Tunai maupun Belanja Barang)
    if (isRepaymentMode.value) {
      if (!selectedLoan.value) {
        throw new Error('Pilih dulu peminjam yang akan melunasi / mencicil.')
      }

      const rawNote = storeOrNotes.value.trim()

      // 1a. Pelunasan via Belanja Barang (Auto: 1x Repay + N baris Pengeluaran Belanja)
      if (isRepaymentByGoods.value) {
        const validItems = items.value.filter((it) => it.nama_barang.trim() !== '')
        if (validItems.length === 0) {
          throw new Error('Minimal isi 1 nama barang yang dibeli untuk pelunasan.')
        }

        for (let i = 0; i < validItems.length; i++) {
          const it = validItems[i]
          if (!it.harga_satuan || it.harga_satuan <= 0 || !it.jml || it.jml <= 0) {
            throw new Error(
              `Harga satuan dan jumlah pada baris ke-${i + 1} (${it.nama_barang}) harus lebih dari 0.`
            )
          }
        }

        const totalGoodsAmount = itemsSubtotal.value
        if (totalGoodsAmount <= 0) {
          throw new Error('Total harga barang harus lebih dari 0.')
        }
        if (totalGoodsAmount > selectedLoan.value.remaining) {
          throw new Error(
            `Total barang (${formatRupiah(totalGoodsAmount)}) melebihi sisa pinjaman (${formatRupiah(selectedLoan.value.remaining)}).`
          )
        }

        const batchCode = generateBatchCode()
        const finalRepayNotes = `[Via Belanja Barang] [${batchCode}]${rawNote ? ' ' + rawNote : ''}`

        // Langkah A: Catat Pemasukan Pelunasan (potong hutang)
        submitProgress.value = 'Mencatat pelunasan pinjaman...'
        const repayRes = await (api.api.transactions as any)[':id'].repay.$post({
          param: { id: selectedLoan.value.id },
          json: {
            transaction_date: transactionDate.value,
            amount: totalGoodsAmount,
            notes: finalRepayNotes,
          },
        })

        if (!repayRes.ok) {
          const errJson = (await repayRes.json().catch(() => ({}))) as any
          throw new Error(errJson?.error || 'Gagal mencatat pelunasan pinjaman')
        }

        const repayJson = (await repayRes.json().catch(() => ({}))) as any

        // Langkah B: Catat setiap barang sebagai Pengeluaran Belanja (saldo kembali netral)
        const expenseNote = `[${batchCode}] Pelunasan barang oleh ${selectedLoan.value.borrower_name}${rawNote ? ' - ' + rawNote : ''}`
        for (let i = 0; i < validItems.length; i++) {
          const item = validItems[i]
          const unitPrice = Number(item.harga_satuan)
          const qty = Number(item.jml)
          const lineTotal = unitPrice * qty
          const formattedName =
            qty > 1
              ? `${item.nama_barang.trim()} (${qty} x Rp ${unitPrice.toLocaleString('id-ID')})`
              : item.nama_barang.trim()

          submitProgress.value = `Mencatat barang ${i + 1} dari ${validItems.length}...`
          const res = await api.api.transactions.$post({
            json: {
              transaction_date: transactionDate.value,
              actor_name: actorName.value,
              type: 'OUT',
              source_or_destination: formattedName,
              amount: lineTotal,
              notes: expenseNote,
              expense_category: 'BELANJA',
            },
          })

          if (!res.ok) {
            const errJson = (await res.json().catch(() => ({}))) as any
            throw new Error(errJson?.error || `Gagal mencatat barang ke-${i + 1}`)
          }
        }

        await queryClient.invalidateQueries({ queryKey: ['transactions'] })
        emit(
          'success',
          `${repayJson?.message || 'Pelunasan berhasil.'} ${validItems.length} barang belanja ikut tercatat (${batchCode}).`
        )
        emit('update:visible', false)
        return
      }

      // 1b. Pelunasan Tunai / Transfer
      const payNominal = Number(repaymentAmount.value || 0)
      if (!payNominal || payNominal <= 0) {
        throw new Error('Nominal pembayaran harus lebih dari 0.')
      }
      if (payNominal > selectedLoan.value.remaining) {
        throw new Error(
          `Nominal melebihi sisa pinjaman (${formatRupiah(selectedLoan.value.remaining)}).`
        )
      }

      const res = await (api.api.transactions as any)[':id'].repay.$post({
        param: { id: selectedLoan.value.id },
        json: {
          transaction_date: transactionDate.value,
          amount: payNominal,
          notes: rawNote || null,
        },
      })

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as any
        throw new Error(errJson?.error || 'Gagal mencatat pelunasan pinjaman')
      }

      const json = (await res.json().catch(() => ({}))) as any
      await queryClient.invalidateQueries({ queryKey: ['transactions'] })
      emit('success', json?.message || 'Pembayaran pinjaman berhasil dicatat.')
      emit('update:visible', false)
      return
    }

    // 2. Khusus Mode Pinjaman Baru / Edit Pinjaman
    if (isLoanMode.value) {
      const cleanBorrower = borrowerName.value.trim()
      const nominal = Number(loanAmount.value || 0)

      if (!cleanBorrower) {
        throw new Error('Nama peminjam wajib diisi.')
      }
      if (!nominal || nominal <= 0) {
        throw new Error('Nominal uang yang dipinjam harus lebih dari 0.')
      }

      const payload = {
        transaction_date: transactionDate.value,
        actor_name: cleanBorrower,
        type: 'OUT' as const,
        source_or_destination: `Pinjaman - ${cleanBorrower}`,
        amount: nominal,
        notes: storeOrNotes.value.trim() || null,
        expense_category: 'PINJAMAN' as const,
        borrower_name: cleanBorrower,
        loan_status:
          ((props.editingRow as any)?.loan_status as 'BELUM_LUNAS' | 'LUNAS' | undefined) ||
          'BELUM_LUNAS',
      }

      if (props.editingRow) {
        const res = await (api.api.transactions as any)[':id'].$put({
          param: { id: props.editingRow.id },
          json: payload,
        })
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as any
          throw new Error(errJson?.error || 'Gagal memperbarui data pinjaman')
        }
        await queryClient.invalidateQueries({ queryKey: ['transactions'] })
        emit('success', 'Data pinjaman berhasil diperbarui.')
      } else {
        const res = await api.api.transactions.$post({
          json: payload,
        })
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as any
          throw new Error(errJson?.error || 'Gagal mencatat pinjaman')
        }
        await queryClient.invalidateQueries({ queryKey: ['transactions'] })
        emit('success', `Pinjaman atas nama ${cleanBorrower} berhasil dicatat.`)
      }

      emit('update:visible', false)
      return
    }

    // 3. Validasi Belanja / Penjualan Umum
    const validItems = items.value.filter((it) => it.nama_barang.trim() !== '')
    if (validItems.length === 0) {
      throw new Error('Minimal isi 1 nama barang atau keperluan transaksi.')
    }

    for (let i = 0; i < validItems.length; i++) {
      const it = validItems[i]
      if (!it.harga_satuan || it.harga_satuan <= 0 || !it.jml || it.jml <= 0) {
        throw new Error(
          `Harga satuan dan jumlah pada baris ke-${i + 1} (${it.nama_barang}) harus lebih dari 0.`
        )
      }
    }

    if (grandTotal.value < 0) {
      throw new Error('Potongan/voucher tidak boleh lebih besar dari total belanja.')
    }

    // 4. Mode Edit Baris Tunggal (Belanja / Pemasukan Umum)
    if (props.editingRow) {
      const target = validItems[0]
      const totalAmount = Number(target.harga_satuan) * Number(target.jml)
      const formattedSource =
        target.jml > 1
          ? `${target.nama_barang.trim()} (${target.jml} x Rp ${Number(target.harga_satuan).toLocaleString('id-ID')})`
          : target.nama_barang.trim()

      const res = await (api.api.transactions as any)[':id'].$put({
        param: { id: props.editingRow.id },
        json: {
          transaction_date: transactionDate.value,
          actor_name: (props.editingRow as any).actor_name || actorName.value,
          type: transactionType.value,
          source_or_destination: formattedSource,
          amount: totalAmount,
          notes: storeOrNotes.value.trim() || null,
          expense_category: transactionType.value === 'OUT' ? 'BELANJA' : null,
          borrower_name: null,
          loan_status: null,
        },
      })

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as any
        throw new Error(errJson?.error || 'Gagal memperbarui transaksi')
      }

      await queryClient.invalidateQueries({ queryKey: ['transactions'] })
      emit('success', 'Transaksi berhasil diperbarui.')
      emit('update:visible', false)
      return
    }

    // 5. Mode Tambah Baru (Single maupun Multi-Item + Ongkir & Diskon)
    const batchCode = generateBatchCode()
    const baseNote = storeOrNotes.value.trim()
    const hasMultipleEntries =
      validItems.length > 1 ||
      Number(shippingAndFee.value || 0) > 0 ||
      Number(discountAmount.value || 0) > 0

    const combinedNote = hasMultipleEntries
      ? `[${batchCode}]${baseNote ? ' ' + baseNote : ''}`
      : baseNote || null

    const payloads: Array<{
      transaction_date: string
      actor_name: string
      type: 'IN' | 'OUT'
      source_or_destination: string
      amount: number
      notes: string | null
      expense_category?: 'BELANJA' | 'PINJAMAN' | null
    }> = []

    for (const item of validItems) {
      const unitPrice = Number(item.harga_satuan)
      const qty = Number(item.jml)
      const lineTotal = unitPrice * qty
      const formattedName =
        qty > 1
          ? `${item.nama_barang.trim()} (${qty} x Rp ${unitPrice.toLocaleString('id-ID')})`
          : item.nama_barang.trim()

      payloads.push({
        transaction_date: transactionDate.value,
        actor_name: actorName.value,
        type: transactionType.value,
        source_or_destination: formattedName,
        amount: lineTotal,
        notes: combinedNote,
        expense_category: transactionType.value === 'OUT' ? 'BELANJA' : null,
      })
    }

    const feeNominal = Number(shippingAndFee.value || 0)
    if (transactionType.value === 'OUT' && feeNominal > 0) {
      payloads.push({
        transaction_date: transactionDate.value,
        actor_name: actorName.value,
        type: 'OUT',
        source_or_destination: 'Ongkir & Biaya Layanan',
        amount: feeNominal,
        notes: combinedNote,
        expense_category: 'BELANJA',
      })
    }

    const discNominal = Number(discountAmount.value || 0)
    if (transactionType.value === 'OUT' && discNominal > 0) {
      payloads.push({
        transaction_date: transactionDate.value,
        actor_name: actorName.value,
        type: 'IN',
        source_or_destination: 'Potongan / Voucher Diskon Belanja',
        amount: discNominal,
        notes: combinedNote,
      })
    }

    for (let i = 0; i < payloads.length; i++) {
      submitProgress.value = `Menyimpan item ${i + 1} dari ${payloads.length}...`
      const res = await api.api.transactions.$post({
        json: payloads[i],
      })

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as any
        throw new Error(errJson?.error || `Gagal menyimpan pada item ke-${i + 1}`)
      }
    }

    await queryClient.invalidateQueries({ queryKey: ['transactions'] })
    emit(
      'success',
      payloads.length > 1
        ? `Berhasil menyimpan ${payloads.length} rincian transaksi (${batchCode}).`
        : 'Transaksi baru berhasil ditambahkan.'
    )
    emit('update:visible', false)
  } catch (err: any) {
    emit('error', err.message || 'Terjadi kesalahan saat menyimpan transaksi.')
  } finally {
    isSubmitting.value = false
    submitProgress.value = ''
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs overflow-y-auto"
      @click.self="closeModal"
    >
      <div class="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <!-- Header Modal -->
        <div class="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 class="text-lg font-bold text-slate-900">
              {{ editingRow ? 'Edit Transaksi Kas' : 'Catat Transaksi Kas (Single / Banyak Barang)' }}
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              {{
                editingRow
                  ? 'Perbarui rincian nominal atau keterangan baris transaksi'
                  : 'Catat penjualan, pelunasan pinjaman, belanja barang, atau uang kas yang dipinjam'
              }}
            </p>
          </div>
          <button
            type="button"
            :disabled="isSubmitting"
            class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer"
            @click="closeModal"
          >
            ✕
          </button>
        </div>

        <form class="p-6 space-y-5 max-h-[82vh] overflow-y-auto" @submit.prevent="handleSubmit">
          <!-- Baris 1: Jenis Transaksi, Tanggal, Keterangan -->
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div class="sm:col-span-4 space-y-1.5">
              <label class="block text-xs font-semibold text-slate-700">Jenis Transaksi</label>
              <div class="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  class="py-2 rounded-lg text-xs font-bold transition cursor-pointer"
                  :class="
                    transactionType === 'OUT'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  "
                  @click="transactionType = 'OUT'"
                >
                  Pengeluaran
                </button>
                <button
                  type="button"
                  class="py-2 rounded-lg text-xs font-bold transition cursor-pointer"
                  :class="
                    transactionType === 'IN'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  "
                  @click="transactionType = 'IN'"
                >
                  Pemasukan
                </button>
              </div>
            </div>

            <div class="sm:col-span-4 space-y-1.5">
              <label class="block text-xs font-semibold text-slate-700">Tanggal Transaksi</label>
              <input
                v-model="transactionDate"
                type="date"
                required
                class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div class="sm:col-span-4 space-y-1.5">
              <label class="block text-xs font-semibold text-slate-700">
                {{
                  isLoanMode || isRepaymentMode
                    ? 'Keperluan / Catatan (Opsional)'
                    : 'Toko / Keterangan Nota'
                }}
              </label>
              <input
                v-model="storeOrNotes"
                type="text"
                :placeholder="
                  isLoanMode
                    ? 'Misal: Uang jalan / talangan'
                    : isRepaymentMode
                      ? 'Misal: Transfer / cash via bendahara'
                      : 'Misal: Belanja Shopee / Praktikum'
                "
                class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          <!-- Sub-pilihan Pengeluaran: Belanja vs Pinjaman -->
          <div v-if="transactionType === 'OUT'" class="space-y-1.5">
            <label class="block text-xs font-semibold text-slate-700">Kategori Pengeluaran</label>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-2"
                :class="
                  expenseCategory === 'BELANJA'
                    ? 'bg-rose-50 border-rose-400 text-rose-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                "
                @click="expenseCategory = 'BELANJA'"
              >
                <span>🛒</span>
                <span>Pengeluaran Belanja</span>
              </button>

              <button
                type="button"
                class="px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-2"
                :class="
                  expenseCategory === 'PINJAMAN'
                    ? 'bg-amber-50 border-amber-400 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                "
                @click="expenseCategory = 'PINJAMAN'"
              >
                <span>🤝</span>
                <span>Uang Dipinjam</span>
              </button>
            </div>
          </div>

          <!-- Sub-pilihan Pemasukan: Penjualan vs Pelunasan Pinjaman -->
          <div v-if="!editingRow && transactionType === 'IN'" class="space-y-1.5">
            <label class="block text-xs font-semibold text-slate-700">Kategori Pemasukan</label>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-2"
                :class="
                  incomeCategory === 'PENJUALAN'
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                "
                @click="incomeCategory = 'PENJUALAN'"
              >
                <span>💰</span>
                <span>Penjualan / Umum</span>
              </button>

              <button
                type="button"
                class="px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-2"
                :class="
                  incomeCategory === 'PELUNASAN'
                    ? 'bg-sky-50 border-sky-400 text-sky-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                "
                @click="incomeCategory = 'PELUNASAN'"
              >
                <span>↩️</span>
                <span>Pelunasan Pinjaman</span>
              </button>
            </div>
          </div>

          <!-- Form Khusus Pinjaman (OUT) -->
          <div
            v-if="isLoanMode"
            class="p-4 rounded-xl bg-amber-50/70 border border-amber-200 grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-amber-900">
                Dipinjam oleh siapa? <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="borrowerName"
                type="text"
                required
                placeholder="Contoh: Pak Budi / XI TKJ 1 / Andi"
                class="w-full px-3.5 py-2.5 rounded-xl border border-amber-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>

            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-amber-900">
                Nominal Uang Dipinjam (Rp) <span class="text-rose-500">*</span>
              </label>
              <input
                v-model.number="loanAmount"
                type="number"
                min="1"
                required
                placeholder="Contoh: 50000"
                class="w-full px-3.5 py-2.5 rounded-xl border border-amber-300 bg-white text-sm text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
          </div>

          <!-- Form Khusus Pelunasan / Cicilan Pinjaman (IN) -->
          <div
            v-else-if="isRepaymentMode"
            class="p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-4"
          >
            <!-- Pilihan Metode Pelunasan -->
            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-sky-900">
                Metode Pengembalian
              </label>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="px-3 py-2 rounded-lg border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
                  :class="
                    repaymentMethod === 'TUNAI'
                      ? 'bg-sky-600 border-sky-600 text-white shadow-2xs'
                      : 'bg-white border-sky-200 text-sky-800 hover:bg-sky-100/60'
                  "
                  @click="repaymentMethod = 'TUNAI'"
                >
                  <span>💵</span>
                  <span>Tunai / Transfer</span>
                </button>

                <button
                  type="button"
                  class="px-3 py-2 rounded-lg border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
                  :class="
                    repaymentMethod === 'BARANG'
                      ? 'bg-sky-600 border-sky-600 text-white shadow-2xs'
                      : 'bg-white border-sky-200 text-sky-800 hover:bg-sky-100/60'
                  "
                  @click="repaymentMethod = 'BARANG'"
                >
                  <span>📦</span>
                  <span>Belanja Barang</span>
                </button>
              </div>
              <p v-if="repaymentMethod === 'BARANG'" class="text-[11px] text-sky-800/80">
                Otomatis mencatat <strong>Pelunasan Pinjaman</strong> sekaligus <strong>Pengeluaran Belanja</strong> untuk setiap barang di bawah (saldo kas tetap seimbang).
              </p>
            </div>

            <!-- Pilih Peminjam & Nominal (Nominal hanya muncul saat mode Tunai) -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="space-y-1.5" :class="isRepaymentByGoods ? 'sm:col-span-2' : ''">
                <label class="block text-xs font-semibold text-sky-900">
                  Pilih Peminjam (Belum Lunas) <span class="text-rose-500">*</span>
                </label>
                <select
                  v-model="selectedLoanId"
                  required
                  class="w-full px-3.5 py-2.5 rounded-xl border border-sky-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                >
                  <option :value="null" disabled>
                  {{ isLoadingLoans ? 'Memuat daftar peminjam...' : '-- Pilih nama peminjam --' }}
                </option>
                  <option v-for="loan in unpaidLoans" :key="loan.id" :value="loan.id">
                    {{ loan.borrower_name }} — Sisa {{ formatRupiah(loan.remaining) }} ({{ loan.transaction_date }})
                  </option>
                </select>
                <p v-if="unpaidLoans.length === 0" class="text-[11px] text-slate-500">
                  Saat ini tidak ada pinjaman yang belum lunas.
                </p>
              </div>

              <div v-if="!isRepaymentByGoods" class="space-y-1.5">
                <label class="block text-xs font-semibold text-sky-900">
                  Nominal Dibayar (Rp) <span class="text-rose-500">*</span>
                </label>
                <input
                  v-model.number="repaymentAmount"
                  type="number"
                  min="1"
                  :max="selectedLoan?.remaining"
                  required
                  placeholder="Otomatis terisi sesuai sisa"
                  class="w-full px-3.5 py-2.5 rounded-xl border border-sky-300 bg-white text-sm text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </div>

            <!-- Info Sisa Pinjaman Real-time -->
            <div
              v-if="selectedLoan && effectiveRepaymentAmount > 0"
              class="px-3.5 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between"
              :class="
                remainingAfterPay < 0
                  ? 'bg-rose-100 text-rose-800'
                  : remainingAfterPay === 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
              "
            >
              <span v-if="remainingAfterPay < 0">
                Total melebihi sisa pinjaman {{ formatRupiah(selectedLoan.remaining) }}!
              </span>
              <span v-else-if="remainingAfterPay === 0">
                ✓ Pinjaman {{ selectedLoan.borrower_name }} akan otomatis ditandai LUNAS.
              </span>
              <span v-else>
                Info: Masih kurang {{ formatRupiah(remainingAfterPay) }} (status tetap Belum Lunas).
              </span>
            </div>
          </div>

          <!-- Daftar Rincian Barang (Belanja / Penjualan Umum / Pelunasan via Belanja Barang) -->
          <div v-if="!isLoanMode && (!isRepaymentMode || isRepaymentByGoods)" class="space-y-2.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-bold uppercase tracking-wider text-slate-600">
                {{
                  isRepaymentByGoods
                    ? `Daftar Barang yang Dibeli untuk Pelunasan (${items.length} item)`
                    : `Daftar Barang / Keperluan (${items.length} item)`
                }}
              </label>

              <button
                v-if="!editingRow"
                type="button"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
                @click="addItemRow"
              >
                <span>+ Tambah Baris Barang</span>
              </button>
            </div>

            <div class="space-y-2.5">
              <div
                v-for="(item, idx) in items"
                :key="item.id"
                class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
              >
                <div class="sm:col-span-5 space-y-1">
                  <label class="text-[11px] font-semibold text-slate-500">
                    {{ idx + 1 }}. Nama Barang
                  </label>
                  <input
                    v-model="item.nama_barang"
                    type="text"
                    required
                    placeholder="Contoh: Kabel UTP Cat6 / Konektor RJ45"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div class="sm:col-span-3 space-y-1">
                  <label class="text-[11px] font-semibold text-slate-500">Harga Satuan (Rp)</label>
                  <input
                    v-model.number="item.harga_satuan"
                    type="number"
                    min="1"
                    required
                    placeholder="10000"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div class="sm:col-span-2 space-y-1">
                  <label class="text-[11px] font-semibold text-slate-500">Jumlah</label>
                  <input
                    v-model.number="item.jml"
                    type="number"
                    min="1"
                    required
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div class="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2 pb-1">
                  <div class="text-right tabular-nums">
                    <span class="block text-[10px] text-slate-400">Subtotal</span>
                    <span class="text-xs font-bold text-slate-800">
                      {{ formatRupiah(Number(item.harga_satuan || 0) * Number(item.jml || 0)) }}
                    </span>
                  </div>

                  <button
                    v-if="!editingRow && items.length > 1"
                    type="button"
                    title="Hapus Baris"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    @click="removeItemRow(idx)"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            <button
              v-if="!editingRow"
              type="button"
              class="w-full py-2 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-700 hover:bg-emerald-50/40 transition cursor-pointer"
              @click="addItemRow"
            >
              + Tambah Barang Lainnya ke Nota Ini
            </button>
          </div>

          <!-- Penyesuaian Ongkir & Potongan Voucher (Khusus Pengeluaran Belanja Baru) -->
          <div
            v-if="!editingRow && transactionType === 'OUT' && expenseCategory === 'BELANJA'"
            class="p-4 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-3"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-amber-900">
                Penyesuaian Struk Belanja (Opsional — Agar Klop dengan Screenshot)
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="block text-xs font-medium text-slate-700">
                  Ongkir & Biaya Layanan (+)
                </label>
                <input
                  v-model.number="shippingAndFee"
                  type="number"
                  min="0"
                  placeholder="Contoh: 5000"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div class="space-y-1">
                <label class="block text-xs font-medium text-slate-700">
                  Potongan / Voucher Gratis Ongkir (-)
                </label>
                <input
                  v-model.number="discountAmount"
                  type="number"
                  min="0"
                  placeholder="Contoh: 3000"
                  class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          <!-- Ringkasan Total Akhir -->
          <div class="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span class="text-xs text-slate-400 block">
                {{
                  isLoanMode
                    ? 'Total Uang Kas yang Dipinjamkan'
                    : isRepaymentByGoods
                      ? 'Total Pelunasan via Belanja Barang (Memotong Sisa Hutang)'
                      : isRepaymentMode
                        ? 'Total Pembayaran / Cicilan Pinjaman'
                        : transactionType === 'OUT'
                          ? 'Total Pembayaran Akhir (Pastikan sama dengan total di struk/screenshot)'
                          : 'Total Pemasukan Kas'
                }}
              </span>
              <span v-if="submitProgress" class="text-xs text-emerald-400 font-medium mt-0.5 block">
                {{ submitProgress }}
              </span>
            </div>

            <div class="text-right tabular-nums">
              <span
                class="text-xl sm:text-2xl font-bold"
                :class="
                  isLoanMode
                    ? 'text-amber-400'
                    : isRepaymentMode
                      ? 'text-sky-400'
                      : transactionType === 'OUT'
                        ? 'text-rose-400'
                        : 'text-emerald-400'
                "
              >
                {{ transactionType === 'OUT' ? '-' : '+' }} {{ formatRupiah(grandTotal) }}
              </span>
            </div>
          </div>

          <!-- Tombol Aksi Bawah -->
          <div class="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              :disabled="isSubmitting"
              class="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              @click="closeModal"
            >
              Batal
            </button>

            <button
              type="submit"
              :disabled="isSubmitting"
              class="px-5 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50 shadow-xs transition cursor-pointer"
              :class="
                isLoanMode
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : isRepaymentMode
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
              "
            >
              {{
                isSubmitting
                  ? 'Menyimpan...'
                  : editingRow
                    ? 'Simpan Perubahan'
                    : isLoanMode
                      ? 'Catat Pinjaman'
                      : isRepaymentMode
                        ? 'Catat Pelunasan'
                        : 'Simpan Semua Transaksi'
              }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>