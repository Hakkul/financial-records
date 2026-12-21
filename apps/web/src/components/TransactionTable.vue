<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { formatRupiah, formatDate } from '../lib/format'
import type { MappedTransaction } from '../types/transaction'

const props = defineProps<{
  transactions: MappedTransaction[]
  isLoading: boolean
  canEdit: boolean
}>()

const emit = defineEmits<{
  (e: 'edit', row: MappedTransaction): void
  (e: 'receipt', row: MappedTransaction): void
}>()

const typeFilter = ref<'ALL' | 'IN' | 'OUT' | 'LOAN'>('ALL')

const currentPage = ref(1)
const pageSize = ref(15)
const showPageSizeMenu = ref(false)
const pageSizeOptions = [15, 30, 50, 100]

function isLoanRow(row: MappedTransaction): boolean {
  return row.type === 'OUT' && (row as any).expense_category === 'PINJAMAN'
}

function isRepaymentRow(row: MappedTransaction): boolean {
  return row.type === 'IN' && Boolean((row as any).parent_loan_id)
}

function isLoanPaidOff(row: MappedTransaction): boolean {
  return (row as any).loan_status === 'LUNAS'
}

// Hitung total cicilan yang sudah masuk untuk setiap parent_loan_id
const paidByLoanMap = computed(() => {
  const map = new Map<number, number>()
  for (const item of props.transactions) {
    const parentId = (item as any).parent_loan_id
    if (item.type === 'IN' && parentId) {
      const pid = Number(parentId)
      map.set(pid, (map.get(pid) || 0) + Number(item.amount || 0))
    }
  }
  return map
})

function getRemainingLoan(row: MappedTransaction): number {
  const total = Number(row.amount || 0)
  const paid = paidByLoanMap.value.get(Number(row.id)) || 0
  return Math.max(total - paid, 0)
}

const counts = computed(() => {
  let inCount = 0
  let outCount = 0
  let loanCount = 0
  for (const item of props.transactions) {
    if (item.type === 'IN') inCount++
    else if (isLoanRow(item)) loanCount++
    else outCount++
  }
  return {
    all: props.transactions.length,
    in: inCount,
    out: outCount,
    loan: loanCount,
  }
})

const displayTransactions = computed(() => {
  if (typeFilter.value === 'ALL') return props.transactions
  if (typeFilter.value === 'IN') return props.transactions.filter((item) => item.type === 'IN')
  if (typeFilter.value === 'LOAN') return props.transactions.filter((item) => isLoanRow(item))
  return props.transactions.filter((item) => item.type === 'OUT' && !isLoanRow(item))
})

watch([() => props.transactions.length, typeFilter], () => {
  currentPage.value = 1
})

const totalPages = computed(() =>
  Math.max(1, Math.ceil(displayTransactions.value.length / pageSize.value))
)

const paginatedTransactions = computed(() => {
  const safePage = Math.min(currentPage.value, totalPages.value)
  const start = (safePage - 1) * pageSize.value
  return displayTransactions.value.slice(start, start + pageSize.value)
})

const pageTotals = computed(() => {
  let income = 0
  let expense = 0
  let loan = 0
  for (const row of paginatedTransactions.value) {
    if (row.type === 'IN') income += Number(row.amount || 0)
    else if (isLoanRow(row)) loan += Number(row.amount || 0)
    else expense += Number(row.amount || 0)
  }
  return { income, expense, loan }
})

function selectPageSize(size: number) {
  pageSize.value = size
  currentPage.value = 1
  showPageSizeMenu.value = false
}

function extractReceiptUrl(notes?: string | null): string | null {
  if (!notes) return null
  const match = notes.match(/\[BUKTI:(https?:\/\/[^\]]+)\]/)
  return match ? match[1] : null
}

function cleanDisplayNotes(notes?: string | null): string {
  if (!notes) return ''
  return notes.replace(/\[BUKTI:https?:\/\/[^\]]+\]/g, '').trim()
}
</script>

<template>
  <div class="w-full min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
    <!-- Toolbar Atas Tabel: 4 Tab Filter Cepat + Legenda -->
    <div class="px-3 sm:px-5 py-3.5 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
      <div class="grid grid-cols-2 sm:inline-flex sm:w-auto w-full items-center p-1 rounded-xl bg-slate-100 gap-1">
        <button
          type="button"
          class="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
          :class="
            typeFilter === 'ALL'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          "
          @click="typeFilter = 'ALL'"
        >
          <span>Semua</span>
          <span
            class="px-1.5 py-0.2 rounded-full text-[10px]"
            :class="typeFilter === 'ALL' ? 'bg-slate-100 text-slate-700' : 'bg-slate-200/80 text-slate-600'"
          >
            {{ counts.all }}
          </span>
        </button>

        <button
          type="button"
          class="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
          :class="
            typeFilter === 'IN'
              ? 'bg-emerald-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-emerald-700'
          "
          @click="typeFilter = 'IN'"
        >
          <span>Pemasukan</span>
          <span
            class="px-1.5 py-0.2 rounded-full text-[10px]"
            :class="typeFilter === 'IN' ? 'bg-emerald-500 text-white' : 'bg-emerald-100 text-emerald-700'"
          >
            {{ counts.in }}
          </span>
        </button>

        <button
          type="button"
          class="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
          :class="
            typeFilter === 'OUT'
              ? 'bg-rose-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-rose-700'
          "
          @click="typeFilter = 'OUT'"
        >
          <span>Pengeluaran</span>
          <span
            class="px-1.5 py-0.2 rounded-full text-[10px]"
            :class="typeFilter === 'OUT' ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-700'"
          >
            {{ counts.out }}
          </span>
        </button>

        <button
          type="button"
          class="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
          :class="
            typeFilter === 'LOAN'
              ? 'bg-amber-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-amber-700'
          "
          @click="typeFilter = 'LOAN'"
        >
          <span>Pinjaman</span>
          <span
            class="px-1.5 py-0.2 rounded-full text-[10px]"
            :class="typeFilter === 'LOAN' ? 'bg-amber-500 text-white' : 'bg-amber-100 text-amber-800'"
          >
            {{ counts.loan }}
          </span>
        </button>
      </div>

      <div class="hidden lg:flex items-center gap-4 text-xs text-slate-500">
        <span class="inline-flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
          Kas Masuk
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-rose-500"></span>
          Belanja
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-amber-500"></span>
          Pinjaman
        </span>
      </div>
    </div>

    <!-- 1. TAMPILAN MOBILE (< 768px) -->
    <div class="md:hidden divide-y divide-slate-200">
      <div v-if="isLoading" class="p-8 text-center text-sm text-slate-400">
        Memuat data rekapan kas...
      </div>

      <div
        v-else-if="paginatedTransactions.length === 0"
        class="p-8 text-center text-sm text-slate-400"
      >
        Tidak ada transaksi yang sesuai filter.
      </div>

      <div
        v-else
        v-for="row in paginatedTransactions"
        :key="'m-' + row.id"
        class="p-4 space-y-2.5 border-l-4 transition"
        :class="
          isLoanRow(row)
            ? 'border-l-amber-500 bg-amber-50/20 hover:bg-amber-50/40'
            : isRepaymentRow(row)
              ? 'border-l-sky-500 bg-sky-50/15 hover:bg-sky-50/30'
              : row.type === 'IN'
                ? 'border-l-emerald-500 hover:bg-emerald-50/30'
                : 'border-l-rose-500 bg-rose-50/15 hover:bg-rose-50/30'
        "
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs text-slate-500">
            <span class="font-bold text-slate-700">#{{ row.row_no }}</span>
            <span>•</span>
            <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
              {{ formatDate(row.transaction_date) }}
            </span>
          </div>

          <div class="flex items-center gap-1.5">
            <span
              v-if="isLoanRow(row)"
              class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
              :class="
                isLoanPaidOff(row)
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                  : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25'
              "
            >
              <span class="w-1.5 h-1.5 rounded-full" :class="isLoanPaidOff(row) ? 'bg-emerald-500' : 'bg-amber-500'"></span>
              {{ isLoanPaidOff(row) ? 'Lunas' : 'Pinjaman' }}
            </span>

            <span
              v-else-if="isRepaymentRow(row)"
              class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20"
            >
              <span class="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
              Pelunasan
            </span>

            <span
              v-else
              class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
              :class="
                row.type === 'IN'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'
              "
            >
              <span class="w-1.5 h-1.5 rounded-full" :class="row.type === 'IN' ? 'bg-emerald-500' : 'bg-rose-500'"></span>
              {{ row.type === 'IN' ? 'Pemasukan' : 'Pengeluaran' }}
            </span>

            <button
              v-if="row.type === 'OUT' && !isLoanRow(row)"
              type="button"
              title="Export Struk / Nota"
              class="px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
              @click="emit('receipt', row)"
            >
              🧾 Struk
            </button>

            <button
              v-if="canEdit"
              type="button"
              class="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
              title="Edit Transaksi"
              @click="emit('edit', row)"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </button>
          </div>
        </div>

        <div>
          <p class="font-semibold text-slate-800 text-sm leading-snug">
            {{ row.nama_barang }}
          </p>
          <p v-if="!isLoanRow(row)" class="text-xs text-slate-500 mt-0.5 tabular-nums">
            {{ formatRupiah(row.harga_satuan) }} × <span class="font-semibold text-slate-700">{{ row.jml }}</span> unit
          </p>
          <p v-else class="text-xs mt-0.5 tabular-nums font-medium" :class="isLoanPaidOff(row) ? 'text-emerald-700' : 'text-amber-700'">
            {{
              isLoanPaidOff(row)
                ? 'Status: Sudah lunas'
                : `Sisa belum dibayar: ${formatRupiah(getRemainingLoan(row))}`
            }}
          </p>

          <div
            v-if="cleanDisplayNotes(row.notes) || extractReceiptUrl(row.notes)"
            class="mt-1.5 flex flex-wrap items-center gap-2"
          >
            <span v-if="cleanDisplayNotes(row.notes)" class="text-[11px] text-slate-400 italic">
              Catatan: {{ cleanDisplayNotes(row.notes) }}
            </span>

            <a
              v-if="extractReceiptUrl(row.notes)"
              :href="extractReceiptUrl(row.notes)!"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 text-[11px] font-semibold transition"
            >
              <span>📎 Lihat Bukti Drive</span>
            </a>
          </div>
        </div>

        <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs tabular-nums">
          <div>
            <span class="text-slate-400 block text-[11px]">Total Harga</span>
            <span
              class="font-bold text-sm"
              :class="
                isLoanRow(row)
                  ? 'text-amber-700'
                  : isRepaymentRow(row)
                    ? 'text-sky-600'
                    : row.type === 'IN'
                      ? 'text-emerald-600'
                      : 'text-rose-600'
              "
            >
              {{ row.type === 'IN' ? '+' : '-' }} {{ formatRupiah(row.amount) }}
            </span>
          </div>

          <div class="text-right">
            <span class="text-slate-400 block text-[11px]">Saldo Berantai</span>
            <span class="font-bold text-slate-900 text-sm">
              {{ formatRupiah(row.saldo) }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. TAMPILAN DESKTOP / LAPTOP (>= 768px) -->
    <div class="hidden md:block w-full overflow-x-auto">
      <table class="w-full text-left border-collapse text-sm">
        <thead>
          <tr class="bg-emerald-50/80 text-emerald-950 border-y border-emerald-200/80 text-[11px] font-bold uppercase tracking-wider">
            <th class="px-4 py-3.5 w-14 text-center">No</th>
            <th class="px-4 py-3.5 w-32 whitespace-nowrap">Tanggal</th>
            <th class="px-4 py-3.5 w-72 lg:w-80">Nama Barang / Keperluan</th>
            <th class="px-4 py-3.5 text-right whitespace-nowrap">Harga Satuan</th>
            <th class="px-4 py-3.5 text-center w-20">Jml</th>
            <th class="px-4 py-3.5 text-right whitespace-nowrap">Total Harga</th>
            <th class="px-4 py-3.5 text-center w-36">Jenis</th>
            <th class="px-4 py-3.5 text-right whitespace-nowrap">Saldo</th>
            <th class="px-4 py-3.5 text-center w-28">Aksi</th>
          </tr>
        </thead>

        <tbody class="divide-y divide-slate-100">
          <!-- Skeleton Loading -->
          <tr v-if="isLoading" v-for="n in 5" :key="'skel-' + n" class="animate-pulse">
            <td colspan="9" class="px-4 py-3.5">
              <div class="h-4 bg-slate-100 rounded-md w-full"></div>
            </td>
          </tr>

          <!-- Empty State -->
          <tr v-else-if="paginatedTransactions.length === 0">
            <td colspan="9" class="px-4 py-14 text-center">
              <div class="inline-flex flex-col items-center gap-2 text-slate-400">
                <svg class="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span class="text-sm font-medium text-slate-500">Tidak ada data transaksi yang cocok</span>
                <span class="text-xs">Coba ubah filter jenis transaksi atau periode bulan/tahun</span>
              </div>
            </td>
          </tr>

          <!-- Baris Data Interaktif -->
          <tr
            v-else
            v-for="row in paginatedTransactions"
            :key="row.id"
            class="group transition-colors duration-150 border-l-4"
            :class="
              isLoanRow(row)
                ? 'border-l-amber-500 bg-amber-50/25 hover:bg-amber-50/55'
                : isRepaymentRow(row)
                  ? 'border-l-sky-500 bg-sky-50/15 hover:bg-sky-50/40'
                  : row.type === 'IN'
                    ? 'border-l-emerald-500/70 hover:bg-emerald-50/40'
                    : 'border-l-rose-500 bg-rose-50/20 hover:bg-rose-50/50'
            "
          >
            <td class="px-4 py-3 text-center">
              <span class="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 text-slate-600 text-xs font-semibold tabular-nums group-hover:bg-white">
                {{ row.row_no }}
              </span>
            </td>

            <td class="px-4 py-3 whitespace-nowrap">
              <span class="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100/80 text-slate-700 text-xs font-medium tabular-nums group-hover:bg-white">
                {{ formatDate(row.transaction_date) }}
              </span>
            </td>

            <td class="px-4 py-3">
              <div class="font-semibold text-slate-800 group-hover:text-slate-950 transition-colors">
                {{ row.nama_barang }}
              </div>
              <div v-if="isLoanRow(row)" class="mt-0.5 text-xs font-medium tabular-nums" :class="isLoanPaidOff(row) ? 'text-emerald-700' : 'text-amber-700'">
                {{
                  isLoanPaidOff(row)
                    ? '✓ Sudah lunas'
                    : `Sisa belum dibayar: ${formatRupiah(getRemainingLoan(row))}`
                }}
              </div>
              <div
                v-if="cleanDisplayNotes(row.notes) || extractReceiptUrl(row.notes)"
                class="mt-1 flex flex-wrap items-center gap-2"
              >
                <span v-if="cleanDisplayNotes(row.notes)" class="text-xs text-slate-400">
                  - {{ cleanDisplayNotes(row.notes) }}
                </span>

                <a
                  v-if="extractReceiptUrl(row.notes)"
                  :href="extractReceiptUrl(row.notes)!"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 text-[11px] font-semibold transition"
                >
                  <span>📎 Lihat Bukti Drive</span>
                </a>
              </div>
            </td>

            <td class="px-4 py-3 text-slate-600 text-right whitespace-nowrap tabular-nums">
              {{ formatRupiah(row.harga_satuan) }}
            </td>

            <td class="px-4 py-3 text-center">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold tabular-nums">
                {{ row.jml }}×
              </span>
            </td>

            <td
              class="px-4 py-3 font-bold text-right whitespace-nowrap tabular-nums"
              :class="
                isLoanRow(row)
                  ? 'text-amber-700'
                  : isRepaymentRow(row)
                    ? 'text-sky-600'
                    : row.type === 'IN'
                      ? 'text-emerald-600'
                      : 'text-rose-600'
              "
            >
              {{ row.type === 'IN' ? '+' : '-' }} {{ formatRupiah(row.amount) }}
            </td>

            <td class="px-4 py-3 text-center whitespace-nowrap">
              <span
                v-if="isLoanRow(row)"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                :class="
                  isLoanPaidOff(row)
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/25'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/30'
                "
              >
                <span
                  class="w-1.5 h-1.5 rounded-full"
                  :class="isLoanPaidOff(row) ? 'bg-emerald-500' : 'bg-amber-500'"
                ></span>
                {{ isLoanPaidOff(row) ? 'Pinjaman • Lunas' : 'Pinjaman' }}
              </span>

              <span
                v-else-if="isRepaymentRow(row)"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/25"
              >
                <span class="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                Pelunasan
              </span>

              <span
                v-else
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                :class="
                  row.type === 'IN'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/25'
                    : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/25'
                "
              >
                <span
                  class="w-1.5 h-1.5 rounded-full"
                  :class="row.type === 'IN' ? 'bg-emerald-500' : 'bg-rose-500'"
                ></span>
                {{ row.type === 'IN' ? 'Pemasukan' : 'Pengeluaran' }}
              </span>
            </td>

            <td class="px-4 py-3 text-right whitespace-nowrap tabular-nums">
              <span
                class="font-bold px-2.5 py-1 rounded-lg"
                :class="row.saldo < 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50/70 text-emerald-950 group-hover:bg-white'"
              >
                {{ formatRupiah(row.saldo) }}
              </span>
            </td>

            <td class="px-4 py-3 text-center">
              <div class="inline-flex items-center justify-center gap-1.5">
                <button
                  v-if="row.type === 'OUT' && !isLoanRow(row)"
                  type="button"
                  title="Export Struk / Nota"
                  class="px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
                  @click="emit('receipt', row)"
                >
                  🧾 Struk
                </button>

                <button
                  v-if="canEdit"
                  type="button"
                  title="Edit Transaksi"
                  class="p-1.5 rounded-lg border border-transparent text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200 transition cursor-pointer"
                  @click="emit('edit', row)"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </button>
              </div>
            </td>
          </tr>
        </tbody>

        <!-- Ringkasan Subtotal Halaman Aktif -->
        <tfoot v-if="!isLoading && paginatedTransactions.length > 0">
          <tr class="bg-emerald-50/40 border-t-2 border-emerald-100 text-xs font-semibold text-slate-600">
            <td colspan="5" class="px-4 py-3 text-right uppercase tracking-wider text-slate-500">
              Subtotal Halaman Ini ({{ paginatedTransactions.length }} baris):
            </td>
            <td class="px-4 py-3 text-right whitespace-nowrap tabular-nums space-y-0.5">
              <div v-if="pageTotals.income > 0" class="text-emerald-600">
                + {{ formatRupiah(pageTotals.income) }}
              </div>
              <div v-if="pageTotals.expense > 0" class="text-rose-600">
                - {{ formatRupiah(pageTotals.expense) }}
              </div>
              <div v-if="pageTotals.loan > 0" class="text-amber-700">
                - {{ formatRupiah(pageTotals.loan) }} (Pinjaman)
              </div>
            </td>
            <td colspan="3" class="px-4 py-3 text-right text-slate-500 tabular-nums">
              Saldo Akhir Halaman:
              <span class="font-bold text-emerald-950 ml-1">
                {{ formatRupiah(paginatedTransactions[paginatedTransactions.length - 1].saldo) }}
              </span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>

    <!-- Paginator Footer -->
    <div
      v-if="displayTransactions.length > 0"
      class="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-slate-600"
    >
      <div class="flex items-center gap-2">
        <span>Menampilkan</span>

        <div class="relative inline-block">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition cursor-pointer"
            @click="showPageSizeMenu = !showPageSizeMenu"
          >
            <span>{{ pageSize }}</span>
            <svg class="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          <div
            v-if="showPageSizeMenu"
            class="absolute left-0 bottom-full mb-1.5 w-20 rounded-xl bg-white shadow-lg border border-slate-200 py-1 z-30"
          >
            <button
              v-for="size in pageSizeOptions"
              :key="size"
              type="button"
              class="w-full text-left px-3 py-1.5 text-xs transition cursor-pointer"
              :class="
                pageSize === size
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'text-slate-700 hover:bg-slate-100'
              "
              @click="selectPageSize(size)"
            >
              {{ size }}
            </button>
          </div>
        </div>

        <span>dari <strong>{{ displayTransactions.length }}</strong> transaksi</span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="currentPage <= 1"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage = 1"
        >
          «
        </button>
        <button
          type="button"
          :disabled="currentPage <= 1"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage--"
        >
          ‹
        </button>
        <span class="px-3 py-1 text-xs font-semibold text-slate-700">
          Halaman {{ currentPage }} / {{ totalPages }}
        </span>
        <button
          type="button"
          :disabled="currentPage >= totalPages"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage++"
        >
          ›
        </button>
        <button
          type="button"
          :disabled="currentPage >= totalPages"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage = totalPages"
        >
          »
        </button>
      </div>
    </div>
  </div>
</template>