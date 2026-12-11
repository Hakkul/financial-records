<script setup lang="ts">
import { ref, computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import * as XLSX from 'xlsx'
import { api } from '../lib/api'
import { isAdminOrAbove } from '../lib/auth'
import type { TransactionRow, MappedTransaction } from '../types/transaction'
import TransactionSummaryCards from '../components/TransactionSummaryCards.vue'
import TransactionTable from '../components/TransactionTable.vue'
import TransactionFormModal from '../components/TransactionFormModal.vue'
import ExcelImportDialog from '../components/ExcelImportDialog.vue'

// Toast Notification
const toastState = ref<{ show: boolean; type: 'success' | 'error'; message: string }>({
  show: false,
  type: 'success',
  message: '',
})

function showToast(type: 'success' | 'error', message: string) {
  toastState.value = { show: true, type, message }
  setTimeout(() => {
    toastState.value.show = false
  }, 4000)
}

// Filter & Modal State
const startDate = ref<string>('')
const endDate = ref<string>('')
const searchQuery = ref<string>('')
const showExcelDialog = ref(false)
const showFormDialog = ref(false)
const editingRow = ref<MappedTransaction | null>(null)

function parseItemDetail(row: TransactionRow) {
  const raw = row.source_or_destination || ''
  const match = raw.match(/^(.*?)\s*\((\d+)\s*x\s*Rp\s*([\d.,]+)\)$/i)

  if (match) {
    return {
      nama_barang: match[1].trim(),
      jml: Number(match[2]) || 1,
      harga_satuan: Number(match[3].replace(/\./g, '').replace(/,/g, '.')) || 0,
    }
  }

  return {
    nama_barang: raw,
    harga_satuan: Number(row.amount) || 0,
    jml: 1,
  }
}

// Fetch Data Transaksi
const {
  data: transactions,
  isLoading,
  refetch,
} = useQuery({
  queryKey: ['transactions', startDate, endDate],
  queryFn: async () => {
    const res = await api.api.transactions.$get({
      query: {
        start_date: startDate.value || undefined,
        end_date: endDate.value || undefined,
      },
    })
    if (!res.ok) throw new Error('Gagal memuat data transaksi kas')
    const json = (await res.json()) as { data: TransactionRow[] }
    return json.data || []
  },
})

const mappedTransactions = computed<MappedTransaction[]>(() => {
  const list = transactions.value || []
  let runningBalance = 0

  return list.map((item, idx) => {
    const parsed = parseItemDetail(item)
    const nominal = Number(item.amount || 0)

    if (item.type === 'IN') {
      runningBalance += nominal
    } else {
      runningBalance -= nominal
    }

    const dbBalance = Number(item.balance_after ?? item.current_balance ?? 0)
    const finalSaldo = dbBalance !== 0 ? dbBalance : runningBalance

    return {
      ...item,
      row_no: idx + 1,
      nama_barang: parsed.nama_barang,
      harga_satuan: parsed.harga_satuan,
      jml: parsed.jml,
      saldo: finalSaldo,
    }
  })
})

const filteredTransactions = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return mappedTransactions.value

  return mappedTransactions.value.filter(
    (item) =>
      item.nama_barang.toLowerCase().includes(q) ||
      item.source_or_destination.toLowerCase().includes(q) ||
      (item.notes && item.notes.toLowerCase().includes(q))
  )
})

const latestBalance = computed(() => {
  const list = mappedTransactions.value
  return list.length === 0 ? 0 : list[list.length - 1].saldo
})

const totalIncome = computed(() =>
  filteredTransactions.value
    .filter((item) => item.type === 'IN')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0)
)

const totalExpense = computed(() =>
  filteredTransactions.value
    .filter((item) => item.type === 'OUT')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0)
)

function resetFilters() {
  startDate.value = ''
  endDate.value = ''
  searchQuery.value = ''
}

function exportToExcel() {
  if (filteredTransactions.value.length === 0) return

  const exportRows = filteredTransactions.value.map((item, idx) => ({
    No: idx + 1,
    Tanggal: item.transaction_date,
    'Nama Barang': item.nama_barang,
    'Harga Satuan': item.harga_satuan,
    Jml: item.jml,
    'Total Harga': item.amount,
    Jenis: item.type === 'IN' ? 'Pemasukan' : 'Pengeluaran',
    Saldo: item.saldo,
  }))

  const worksheet = XLSX.utils.json_to_sheet(exportRows)
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 35 },
    { wch: 16 },
    { wch: 8 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
  ]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekapan Kas TKJ')
  XLSX.writeFile(workbook, `Rekapan_Kas_TKJ_${new Date().toISOString().split('T')[0]}.xlsx`)
}

function openAddModal() {
  editingRow.value = null
  showFormDialog.value = true
}

function openEditModal(row: MappedTransaction) {
  editingRow.value = row
  showFormDialog.value = true
}

function handleExcelSuccess(msg: string) {
  showToast('success', msg)
  refetch()
}
</script>

<template>
  <div class="w-full px-4 sm:px-6 lg:px-10 py-8 space-y-6">
    <!-- Toast Notification -->
    <Teleport to="body">
      <div
        v-if="toastState.show"
        class="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all"
        :class="
          toastState.type === 'success'
            ? 'bg-emerald-900 text-white border-emerald-700'
            : 'bg-rose-900 text-white border-rose-700'
        "
      >
        <span>{{ toastState.message }}</span>
        <button
          type="button"
          class="text-white/70 hover:text-white cursor-pointer"
          @click="toastState.show = false"
        >
          ✕
        </button>
      </div>
    </Teleport>

    <!-- Header Judul & Tombol Aksi -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-900 tracking-tight">
          Rekapan Keuangan Kas TKJ
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          Buku kas pemasukan, pengeluaran, dan mutasi saldo berantai jurusan TKJ
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          :disabled="filteredTransactions.length === 0"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs transition cursor-pointer"
          @click="exportToExcel"
        >
          <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Export Excel
        </button>

        <button
          v-if="isAdminOrAbove"
          type="button"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-2xs transition cursor-pointer"
          @click="showExcelDialog = true"
        >
          <svg class="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Import / Template Excel
        </button>

        <button
          v-if="isAdminOrAbove"
          type="button"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition cursor-pointer"
          @click="openAddModal"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
          Tambah Transaksi
        </button>
      </div>
    </div>

    <!-- Kartu Ringkasan Saldo -->
    <TransactionSummaryCards
      :latest-balance="latestBalance"
      :total-income="totalIncome"
      :total-expense="totalExpense"
    />

    <!-- Baris Filter Tanggal & Pencarian -->
    <div class="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
        <div class="sm:col-span-3 flex flex-col gap-1.5">
          <label class="text-xs font-semibold text-slate-600">Dari Tanggal</label>
          <input
            v-model="startDate"
            type="date"
            class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>

        <div class="sm:col-span-3 flex flex-col gap-1.5">
          <label class="text-xs font-semibold text-slate-600">Sampai Tanggal</label>
          <input
            v-model="endDate"
            type="date"
            class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>

        <div class="sm:col-span-5 flex flex-col gap-1.5">
          <label class="text-xs font-semibold text-slate-600">Cari Nama Barang / Keterangan</label>
          <div class="relative">
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Ketik nama barang atau catatan..."
              class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            <svg class="w-4 h-4 text-slate-400 absolute left-3 top-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
        </div>

        <div class="sm:col-span-1 flex justify-end">
          <button
            type="button"
            class="w-full sm:w-auto px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
            @click="resetFilters"
          >
            Reset
          </button>
        </div>
      </div>
    </div>

    <!-- Tabel & Kartu Mobile Transaksi -->
    <TransactionTable
      :transactions="filteredTransactions"
      :is-loading="isLoading"
      :can-edit="isAdminOrAbove"
      @edit="openEditModal"
    />

    <!-- Modal Tambah / Edit Transaksi -->
    <TransactionFormModal
      v-model:visible="showFormDialog"
      :editing-row="editingRow"
      @success="(msg) => showToast('success', msg)"
      @error="(msg) => showToast('error', msg)"
    />

    <!-- Dialog Import & Template Excel -->
    <ExcelImportDialog
      v-model:visible="showExcelDialog"
      @success="handleExcelSuccess"
    />
  </div>
</template>