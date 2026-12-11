<script setup lang="ts">
import { ref, computed } from 'vue'
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import * as XLSX from 'xlsx'
import { api } from '../lib/api'
import { isAdminOrAbove, currentUser } from '../lib/auth'
import { formatRupiah, formatDate } from '../lib/format'
import ExcelImportDialog from '../components/ExcelImportDialog.vue'

type TransactionRow = {
  id: number
  transaction_date: string
  actor_name: string
  type: 'IN' | 'OUT'
  source_or_destination: string
  previous_balance?: number
  current_balance?: number
  balance_before?: number
  balance_after?: number
  amount: number
  notes: string | null
}

const queryClient = useQueryClient()

// Toast Notification Tailwind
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

// Filter & Pagination State
const startDate = ref<string>('')
const endDate = ref<string>('')
const searchQuery = ref<string>('')
const currentPage = ref<number>(1)
const pageSize = ref<number>(15)

// Dialog State
const showExcelDialog = ref(false)
const showFormDialog = ref(false)
const editingId = ref<number | null>(null)

// Form State Tambah / Edit
const formDate = ref<string>(new Date().toISOString().split('T')[0])
const formType = ref<'IN' | 'OUT'>('IN')
const formNamaBarang = ref('')
const formHargaSatuan = ref<number | null>(null)
const formJml = ref<number>(1)
const formNotes = ref('')

const formTotalHarga = computed(() => {
  const harga = Number(formHargaSatuan.value) || 0
  const jml = Number(formJml.value) || 1
  return harga * jml
})

function parseItemDetail(row: TransactionRow) {
  const raw = row.source_or_destination || ''
  const match = raw.match(/^(.*?)\s*\((\d+)\s*x\s*Rp\s*([\d.,]+)\)$/i)

  if (match) {
    const namaBarang = match[1].trim()
    const jml = Number(match[2]) || 1
    const hargaSatuan = Number(match[3].replace(/\./g, '').replace(/,/g, '.')) || 0
    return {
      nama_barang: namaBarang,
      harga_satuan: hargaSatuan,
      jml,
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
    if (!res.ok) {
      throw new Error('Gagal memuat data transaksi kas')
    }
    const json = (await res.json()) as { data: TransactionRow[] }
    return json.data || []
  },
})

const mappedTransactions = computed(() => {
  const list = transactions.value || []
  let runningBalance = 0

  return list.map((item, idx) => {
    const parsed = parseItemDetail(item)
    const nominal = Number(item.amount || 0)

    // Hitung mutasi saldo berantai secara akurat dari baris pertama ke terakhir
    if (item.type === 'IN') {
      runningBalance += nominal
    } else {
      runningBalance -= nominal
    }

    // Gunakan nilai dari backend jika ada & tidak 0, atau gunakan hasil hitung berantai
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

// Pagination Computed
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredTransactions.value.length / pageSize.value))
)

const paginatedTransactions = computed(() => {
  const safePage = Math.min(currentPage.value, totalPages.value)
  const start = (safePage - 1) * pageSize.value
  return filteredTransactions.value.slice(start, start + pageSize.value)
})

// Ringkasan Saldo & Statistik
const latestBalance = computed(() => {
  const list = mappedTransactions.value
  if (list.length === 0) return 0
  return list[list.length - 1].saldo
})

const totalIncome = computed(() => {
  return filteredTransactions.value
    .filter((item) => item.type === 'IN')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0)
})

const totalExpense = computed(() => {
  return filteredTransactions.value
    .filter((item) => item.type === 'OUT')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0)
})

function resetFilters() {
  startDate.value = ''
  endDate.value = ''
  searchQuery.value = ''
  currentPage.value = 1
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
  const today = new Date().toISOString().split('T')[0]
  XLSX.writeFile(workbook, `Rekapan_Kas_TKJ_${today}.xlsx`)
}

function openAddModal() {
  editingId.value = null
  formDate.value = new Date().toISOString().split('T')[0]
  formType.value = 'IN'
  formNamaBarang.value = ''
  formHargaSatuan.value = null
  formJml.value = 1
  formNotes.value = ''
  showFormDialog.value = true
}

function openEditModal(row: any) {
  editingId.value = row.id
  formDate.value = row.transaction_date
  formType.value = row.type
  formNamaBarang.value = row.nama_barang
  formHargaSatuan.value = Number(row.harga_satuan)
  formJml.value = Number(row.jml) || 1
  formNotes.value = row.notes || ''
  showFormDialog.value = true
}

const saveMutation = useMutation({
  mutationFn: async () => {
    if (!formDate.value) throw new Error('Tanggal transaksi wajib diisi')
    if (!formNamaBarang.value.trim()) throw new Error('Nama barang / keperluan wajib diisi')
    if (!formHargaSatuan.value || formHargaSatuan.value <= 0) {
      throw new Error('Harga satuan harus lebih dari 0')
    }
    if (!formJml.value || formJml.value <= 0) {
      throw new Error('Jumlah (Jml) minimal 1')
    }

    const nama = formNamaBarang.value.trim()
    const formattedSource =
      formJml.value > 1 || formHargaSatuan.value > 0
        ? `${nama} (${formJml.value} x ${formatRupiah(formHargaSatuan.value)})`
        : nama

    const payload = {
      transaction_date: formDate.value,
      actor_name: 'Admin Kas TKJ',
      type: formType.value,
      source_or_destination: formattedSource,
      amount: formTotalHarga.value,
      notes: formNotes.value.trim() || null,
    }

    if (editingId.value !== null) {
      const res = await api.api.transactions[':id'].$put({
        param: { id: String(editingId.value) },
        json: payload,
      })
      const resData = (await res.json()) as any
      if (!res.ok) throw new Error(resData?.error || 'Gagal memperbarui transaksi')
      return resData
    } else {
      const res = await api.api.transactions.$post({
        json: payload,
      })
      const resData = (await res.json()) as any
      if (!res.ok) throw new Error(resData?.error || 'Gagal mencatat transaksi')
      return resData
    }
  },
  onSuccess: (resData) => {
    showFormDialog.value = false
    showToast('success', resData?.message || 'Data kas berhasil disimpan')
    queryClient.invalidateQueries({ queryKey: ['transactions'] })
  },
  onError: (err: any) => {
    showToast('error', err.message || 'Terjadi kesalahan pada server')
  },
})

const canEdit = computed(
  () => currentUser.value?.role === 'admin' || currentUser.value?.role === 'super_admin'
)

const showPageSizeMenu = ref(false)
const pageSizeOptions = [15, 30, 50, 100]

function selectPageSize(size: number) {
  pageSize.value = size
  currentPage.value = 1
  showPageSizeMenu.value = false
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
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
      <div class="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div class="flex items-center justify-between">
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Saldo Kas Akhir Saat Ini
          </p>
          <span class="p-2 rounded-lg bg-slate-100 text-slate-600">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
            </svg>
          </span>
        </div>
        <p class="text-2xl sm:text-3xl font-bold text-slate-900 mt-3">
          {{ formatRupiah(latestBalance) }}
        </p>
      </div>

      <div class="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div class="flex items-center justify-between">
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total Pemasukan (Periode Tampil)
          </p>
          <span class="p-2 rounded-lg bg-emerald-50 text-emerald-600">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 11l5-5m0 0l5 5m-5-5v12" />
            </svg>
          </span>
        </div>
        <p class="text-2xl sm:text-3xl font-bold text-emerald-600 mt-3">
          + {{ formatRupiah(totalIncome) }}
        </p>
      </div>

      <div class="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div class="flex items-center justify-between">
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total Pengeluaran (Periode Tampil)
          </p>
          <span class="p-2 rounded-lg bg-rose-50 text-rose-600">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 13l-5 5m0 0l-5-5m5 5V6" />
            </svg>
          </span>
        </div>
        <p class="text-2xl sm:text-3xl font-bold text-rose-600 mt-3">
          - {{ formatRupiah(totalExpense) }}
        </p>
      </div>
    </div>

    <!-- Baris Filter Tanggal & Pencarian -->
    <div class="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
        <div class="sm:col-span-3 flex flex-col gap-1.5">
          <label class="text-xs font-semibold text-slate-600">Dari Tanggal</label>
          <input
            v-model="startDate"
            type="date"
            class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            @change="currentPage = 1"
          />
        </div>

        <div class="sm:col-span-3 flex flex-col gap-1.5">
          <label class="text-xs font-semibold text-slate-600">Sampai Tanggal</label>
          <input
            v-model="endDate"
            type="date"
            class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            @change="currentPage = 1"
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
              @input="currentPage = 1"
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

<!-- Tabel Utama Sesuai Struktur Excel -->
   <!-- Tampilan Data: Kartu di Mobile (< 768px) & Tabel Excel di Desktop (>= 768px) -->
    <div class="w-full min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
      <!-- 1. TAMPILAN MOBILE (Tanpa Scroll Samping, Semua Info Terlihat) -->
      <div class="md:hidden divide-y divide-slate-200">
        <div
          v-if="paginatedTransactions.length === 0"
          class="p-8 text-center text-sm text-slate-400"
        >
          Belum ada data transaksi kas.
        </div>

        <div
          v-for="row in paginatedTransactions"
          :key="'m-' + row.id"
          class="p-4 space-y-2.5 hover:bg-slate-50 transition"
        >
          <!-- Baris 1: No, Tanggal, Badge Jenis & Tombol Edit -->
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs text-slate-500">
              <span class="font-semibold text-slate-700">#{{ row.row_no }}</span>
              <span>•</span>
              <span>{{ formatDate(row.transaction_date) }}</span>
            </div>

            <div class="flex items-center gap-2">
              <span
                class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
                :class="
                  row.type === 'IN'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                    : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'
                "
              >
                {{ row.type === 'IN' ? 'Pemasukan' : 'Pengeluaran' }}
              </span>

              <button
                v-if="canEdit"
                type="button"
                class="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                title="Edit Transaksi"
                @click="openEditModal(row)"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Baris 2: Nama Barang & Rincian Harga Satuan x Jml -->
          <div>
            <p class="font-semibold text-slate-800 text-sm leading-snug">
              {{ row.nama_barang }}
            </p>
            <p class="text-xs text-slate-500 mt-0.5">
              {{ formatRupiah(row.harga_satuan) }} × {{ row.jml }} unit
            </p>
          </div>

          <!-- Baris 3: Total Harga & Saldo Berantai -->
          <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
            <div>
              <span class="text-slate-400 block">Total Harga</span>
              <span
                class="font-bold text-sm"
                :class="row.type === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
              >
                {{ row.type === 'IN' ? '+' : '-' }} {{ formatRupiah(row.amount) }}
              </span>
            </div>

            <div class="text-right">
              <span class="text-slate-400 block">Saldo</span>
              <span class="font-bold text-slate-800 text-sm">
                {{ formatRupiah(row.saldo) }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. TAMPILAN DESKTOP / LAPTOP (Tabel Lengkap 9 Kolom) -->
      <div class="hidden md:block w-full overflow-x-auto">
        <table class="w-full text-left border-collapse text-sm">
          <!-- Pertahankan <thead> dan <tbody> yang sudah ada di sini -->
          <thead>
            <tr class="bg-slate-800 text-white text-xs uppercase tracking-wider">
              <th class="px-4 py-3.5 font-semibold w-14">No</th>
              <th class="px-4 py-3.5 font-semibold whitespace-nowrap">Tanggal</th>
              <th class="px-4 py-3.5 font-semibold min-w-52">Nama Barang</th>
              <th class="px-4 py-3.5 font-semibold text-right whitespace-nowrap">Harga Satuan</th>
              <th class="px-4 py-3.5 font-semibold text-center w-16">Jml</th>
              <th class="px-4 py-3.5 font-semibold text-right whitespace-nowrap">Total Harga</th>
              <th class="px-4 py-3.5 font-semibold text-center w-28">Jenis</th>
              <th class="px-4 py-3.5 font-semibold text-right whitespace-nowrap">Saldo</th>
              <th v-if="isAdminOrAbove" class="px-4 py-3.5 font-semibold text-center w-20">Aksi</th>
            </tr>
          </thead>

          <tbody class="divide-y divide-slate-200">
            <!-- Loading State -->
            <tr v-if="isLoading">
              <td :colspan="isAdminOrAbove ? 9 : 8" class="px-4 py-12 text-center text-slate-500">
                Memuat data rekapan kas...
              </td>
            </tr>

            <!-- Empty State -->
            <tr v-else-if="paginatedTransactions.length === 0">
              <td :colspan="isAdminOrAbove ? 9 : 8" class="px-4 py-12 text-center text-slate-500">
                Belum ada catatan transaksi kas jurusan TKJ.
              </td>
            </tr>

            <!-- Baris Data -->
            <tr
              v-else
              v-for="row in paginatedTransactions"
              :key="row.id"
              class="hover:bg-slate-50/90 transition-colors"
            >
              <td class="px-4 py-3 text-slate-500 font-medium">{{ row.row_no }}</td>
              <td class="px-4 py-3 text-slate-700 whitespace-nowrap">
                {{ formatDate(row.transaction_date) }}
              </td>
              <td class="px-4 py-3">
                <div class="font-medium text-slate-800">{{ row.nama_barang }}</div>
                <div v-if="row.notes" class="text-xs text-slate-400 mt-0.5">
                  Catatan: {{ row.notes }}
                </div>
              </td>
              <td class="px-4 py-3 text-slate-600 text-right whitespace-nowrap">
                {{ formatRupiah(row.harga_satuan) }}
              </td>
              <td class="px-4 py-3 text-slate-700 text-center font-medium">
                {{ row.jml }}
              </td>
              <td
                class="px-4 py-3 font-semibold text-right whitespace-nowrap"
                :class="row.type === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
              >
                {{ formatRupiah(row.amount) }}
              </td>
              <td class="px-4 py-3 text-center">
                <span
                  class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold"
                  :class="
                    row.type === 'IN'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                      : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'
                  "
                >
                  {{ row.type === 'IN' ? 'Pemasukan' : 'Pengeluaran' }}
                </span>
              </td>
              <td class="px-4 py-3 font-bold text-slate-900 text-right whitespace-nowrap">
                {{ formatRupiah(row.saldo) }}
              </td>
              <td v-if="isAdminOrAbove" class="px-4 py-3 text-center">
                <button
                  type="button"
                  title="Edit Transaksi"
                  class="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                  @click="openEditModal(row)"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Paginator Footer -->
      <div
        v-if="filteredTransactions.length > 0"
        class="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-slate-600"
      >
        <div class="flex items-center gap-2">
          <span>Menampilkan</span>

          <!-- Dropdown Kustom Pengganti <select> -->
          <div class="relative inline-block">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition cursor-pointer"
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

          <span>dari <strong>{{ filteredTransactions.length }}</strong> transaksi</span>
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

    <!-- Modal Tambah / Edit Transaksi (Tailwind Murni) -->
    <Teleport to="body">
      <div
        v-if="showFormDialog"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
        @click.self="showFormDialog = false"
      >
        <div class="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="text-lg font-bold text-slate-800">
              {{ editingId !== null ? 'Edit Transaksi Kas' : 'Tambah Transaksi Baru' }}
            </h3>
            <button
              type="button"
              class="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              @click="showFormDialog = false"
            >
              ✕
            </button>
          </div>

          <form class="p-6 space-y-4" @submit.prevent="saveMutation.mutate()">
            <!-- Toggle Pemasukan / Pengeluaran -->
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-slate-700">Jenis Transaksi</label>
              <div class="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  class="py-2 rounded-lg text-sm font-semibold transition cursor-pointer"
                  :class="
                    formType === 'IN'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  "
                  @click="formType = 'IN'"
                >
                  Pemasukan (Masuk)
                </button>
                <button
                  type="button"
                  class="py-2 rounded-lg text-sm font-semibold transition cursor-pointer"
                  :class="
                    formType === 'OUT'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  "
                  @click="formType = 'OUT'"
                >
                  Pengeluaran (Keluar)
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-slate-700">Tanggal</label>
              <input
                v-model="formDate"
                type="date"
                required
                class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-slate-700">Nama Barang</label>
              <input
                v-model="formNamaBarang"
                type="text"
                placeholder="Misal: Voucher Android / Belanja DVD / Print Modul"
                required
                class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="flex flex-col gap-1.5">
                <label class="text-sm font-semibold text-slate-700">Harga Satuan (Rp)</label>
                <input
                  v-model.number="formHargaSatuan"
                  type="number"
                  min="1"
                  placeholder="0"
                  required
                  class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <div class="flex flex-col gap-1.5">
                <label class="text-sm font-semibold text-slate-700">Jml (Jumlah)</label>
                <input
                  v-model.number="formJml"
                  type="number"
                  min="1"
                  required
                  class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>

            <div class="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
              <span class="text-sm font-medium text-slate-600">Total Harga Otomatis:</span>
              <span
                class="text-base font-bold"
                :class="formType === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
              >
                {{ formatRupiah(formTotalHarga) }}
              </span>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-slate-700">Catatan Tambahan (Opsional)</label>
              <textarea
                v-model="formNotes"
                rows="2"
                placeholder="Keterangan detail jika diperlukan..."
                class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              ></textarea>
            </div>

            <div class="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                class="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                @click="showFormDialog = false"
              >
                Batal
              </button>
              <button
                type="submit"
                :disabled="saveMutation.isPending.value"
                class="px-5 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 shadow-xs transition cursor-pointer"
              >
                {{ saveMutation.isPending.value ? 'Menyimpan...' : editingId !== null ? 'Simpan Perubahan' : 'Simpan Transaksi' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Dialog Import & Template Excel -->
    <ExcelImportDialog
      v-model:visible="showExcelDialog"
      @success="handleExcelSuccess"
    />
  </div>
</template>