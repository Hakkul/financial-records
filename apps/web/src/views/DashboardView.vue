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
import PeriodMonthPicker, { type PeriodSelection } from '../components/PeriodMonthPicker.vue'
import ReceiptPreviewModal from '../components/ReceiptPreviewModal.vue'


const isReceiptModalOpen = ref(false)
const selectedReceiptRow = ref<MappedTransaction | null>(null)

// 1. Toast Notification State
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

// 2. Filter Periode Bulan/Tahun & Pencarian
const period = ref<PeriodSelection>({
  mode: 'all',
  startYm: '',
  endYm: '',
})
const searchQuery = ref<string>('')
const showExcelDialog = ref(false)
const showFormDialog = ref(false)
const editingRow = ref<MappedTransaction | null>(null)

const monthNamesFull = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]
const monthNamesShort = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
]

// Konversi 'YYYY-MM' menjadi tanggal awal & tanggal terakhir bulan tersebut
const dateRangeQuery = computed(() => {
  if (period.value.mode === 'all' || !period.value.startYm) {
    return { start_date: undefined, end_date: undefined }
  }

  const startDate = `${period.value.startYm}-01`
  const endYm = period.value.endYm || period.value.startYm
  const [yStr, mStr] = endYm.split('-')
  const lastDay = new Date(Number(yStr), Number(mStr), 0).getDate()
  const endDate = `${endYm}-${String(lastDay).padStart(2, '0')}`

  return {
    start_date: startDate,
    end_date: endDate,
  }
})

// Judul Dinamis Kartu Saldo Kiri (Opsi A)
const balanceCardTitle = computed(() => {
  const { mode, startYm, endYm } = period.value
  if (mode === 'all' || !startYm) {
    return 'Saldo Kas Akhir Saat Ini'
  }
  const [sy, sm] = startYm.split('-')
  if (mode === 'single' || startYm === endYm) {
    return `Saldo Kas (${monthNamesFull[Number(sm) - 1]} ${sy})`
  }
  const [ey, em] = endYm.split('-')
  if (sy === ey && sm === '01' && em === '12') {
    return `Saldo Kas Tahun ${sy} (Jan – Des)`
  }
  return `Saldo Kas (${monthNamesShort[Number(sm) - 1]} ${sy} – ${monthNamesShort[Number(em) - 1]} ${ey})`
})

const balancePeriodSubtitle = computed(() => {
  if (period.value.mode === 'all') {
    return 'Akumulasi seluruh buku kas dari awal hingga transaksi terbaru'
  }
  return 'Selisih bersih pemasukan dikurangi pengeluaran pada periode terpilih'
})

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

// 3. Ambil Data Transaksi dari Backend
const {
  data: transactions,
  isLoading,
  refetch,
} = useQuery({
  queryKey: ['transactions', dateRangeQuery],
  queryFn: async () => {
    const res = await api.api.transactions.$get({
      query: {
        start_date: dateRangeQuery.value.start_date,
        end_date: dateRangeQuery.value.end_date,
      },
    })
    if (!res.ok) throw new Error('Gagal memuat data transaksi kas')
    const json = (await res.json()) as { data: TransactionRow[] }
    return json.data || []
  },
})

// 4. Hitung Saldo Berantai & Filter Pencarian
const mappedTransactions = computed<MappedTransaction[]>(() => {
  const list = transactions.value || []
  let runningBalance = 0
  const isAllTime = period.value.mode === 'all'

  return list.map((item, idx) => {
    const parsed = parseItemDetail(item)
    const nominal = Number(item.amount || 0)

    if (item.type === 'IN') {
      runningBalance += nominal
    } else {
      runningBalance -= nominal
    }

    // Jika sedang memfilter bulan/tahun (Opsi A), hitung mutasi berantai khusus periode tampil
    const dbBalance = Number(item.balance_after ?? item.current_balance ?? 0)
    const finalSaldo = isAllTime && dbBalance !== 0 ? dbBalance : runningBalance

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

// 5. Statistik Ringkasan Saldo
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

const latestBalance = computed(() => {
  if (period.value.mode === 'all') {
    const list = mappedTransactions.value
    return list.length === 0 ? 0 : list[list.length - 1].saldo
  }
  // Opsi A: Selisih bersih pemasukan & pengeluaran pada periode yang dipilih
  return totalIncome.value - totalExpense.value
})

// 6. Aksi-Aksi Halaman
function resetFilters() {
  period.value = { mode: 'all', startYm: '', endYm: '' }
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

function openReceiptModal(row: MappedTransaction) {
  selectedReceiptRow.value = row
  isReceiptModalOpen.value = true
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

    <!-- Komponen 1: Kartu Ringkasan Saldo -->
    <TransactionSummaryCards
      :balance-title="balanceCardTitle"
      :period-subtitle="balancePeriodSubtitle"
      :latest-balance="latestBalance"
      :total-income="totalIncome"
      :total-expense="totalExpense"
    />

    <!-- Baris Filter Bulan/Tahun & Pencarian -->
    <div class="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3.5">
      <!-- Info Panduan Pemilihan Periode -->
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div class="flex items-center gap-2 text-xs text-slate-600">
          <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>Lihat saldo dan rekapan transaksi dari bulan atau tahun sebelumnya</span>
        </div>

        <span
          v-if="period.mode !== 'all'"
          class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700"
        >
          Filter Periode Aktif
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
        <div class="sm:col-span-5 flex flex-col gap-1.5">
          <label class="text-xs font-semibold text-slate-600">Pilih Bulan & Tahun</label>
          <PeriodMonthPicker v-model="period" />
        </div>

        <div class="sm:col-span-6 flex flex-col gap-1.5">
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

    <!-- Komponen 2: Tabel Desktop & Kartu Mobile Transaksi -->
    <TransactionTable
      :transactions="filteredTransactions"
      :is-loading="isLoading"
      :can-edit="isAdminOrAbove"
      @edit="openEditModal"
      @receipt="openReceiptModal"
    />

    <!-- Komponen 3: Modal Tambah / Edit Transaksi -->
    <TransactionFormModal
      v-model:visible="showFormDialog"
      :editing-row="editingRow"
      @success="(msg) => showToast('success', msg)"
      @error="(msg) => showToast('error', msg)"
    />

<ReceiptPreviewModal
  v-model:visible="isReceiptModalOpen"
  :target-row="selectedReceiptRow"
  :all-transactions="mappedTransactions"
  @updated="refetch"
/>

    <!-- Dialog Import & Template Excel -->
    <ExcelImportDialog
      v-model:visible="showExcelDialog"
      @success="handleExcelSuccess"
    />
  </div>
</template>