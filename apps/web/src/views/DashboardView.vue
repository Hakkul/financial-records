<script setup lang="ts">
import { ref, computed } from 'vue'
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import * as XLSX from 'xlsx'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import Tag from 'primevue/tag'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { api } from '../lib/api'
import { isAdminOrAbove } from '../lib/auth'
import { formatRupiah, formatDate } from '../lib/format'
import ExcelImportDialog from '../components/ExcelImportDialog.vue'

type TransactionRow = {
  id: number
  transaction_date: string
  actor_name: string
  type: 'IN' | 'OUT'
  source_or_destination: string
  previous_balance: number
  amount: number
  current_balance: number
  notes: string | null
  recorder?: { full_name: string; email: string } | null
  updater?: { full_name: string; email: string } | null
}

const toast = useToast()
const queryClient = useQueryClient()

// Filter state (kosong secara default agar seluruh buku kas tampil berurutan dari awal)
const startDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const searchQuery = ref('')

// Dialog state
const showExcelDialog = ref(false)
const showFormDialog = ref(false)
const editingId = ref<number | null>(null)

// Form state sesuai struktur Excel (Tanggal, Nama Barang, Harga Satuan, Jml, Total Harga, Jenis)
const formDate = ref<Date>(new Date())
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

const typeOptions = [
  { label: 'Pemasukan (Masuk)', value: 'IN' },
  { label: 'Pengeluaran (Keluar)', value: 'OUT' },
]

function toYMD(d: Date | null): string | undefined {
  if (!d) return undefined
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

// Ekstrak Nama Barang, Harga Satuan, dan Jml dari string tersimpan (misal: "Voucher Android (2 x Rp 1.500)")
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

// Fetch data transaksi
const {
  data: transactions,
  isLoading,
  refetch,
} = useQuery({
  queryKey: ['transactions', startDate, endDate],
  queryFn: async () => {
    const res = await api.api.transactions.$get({
      query: {
        start_date: toYMD(startDate.value),
        end_date: toYMD(endDate.value),
      },
    })
    if (!res.ok) {
      throw new Error('Gagal memuat data transaksi kas')
    }
    const json = (await res.json()) as { data: TransactionRow[] }
    return json.data || []
  },
})

// Gabungkan data dengan hasil parsing kolom Excel
const mappedTransactions = computed(() => {
  const list = transactions.value || []
  return list.map((item) => {
    const parsed = parseItemDetail(item)
    return {
      ...item,
      nama_barang: parsed.nama_barang,
      harga_satuan: parsed.harga_satuan,
      jml: parsed.jml,
    }
  })
})

// Filter pencarian lokal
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

// Ringkasan saldo & total pemasukan/pengeluaran
// Ringkasan saldo & total pemasukan/pengeluaran
const latestBalance = computed(() => {
  const list = transactions.value || []
  if (list.length === 0) return 0
  const lastRow = list[list.length - 1] as any
  return Number(lastRow.balance_after ?? lastRow.current_balance ?? 0)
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
  startDate.value = null
  endDate.value = null
  searchQuery.value = ''
}

// Export rekapan saat ini ke file Excel dengan struktur kolom yang sama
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
    Saldo: Number((item as any).balance_after ?? item.current_balance ?? 0),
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
  XLSX.writeFile(workbook, `Rekapan_Kas_TKJ_${toYMD(new Date())}.xlsx`)
}

// Buka modal Tambah Transaksi
function openAddModal() {
  editingId.value = null
  formDate.value = new Date()
  formType.value = 'IN'
  formNamaBarang.value = ''
  formHargaSatuan.value = null
  formJml.value = 1
  formNotes.value = ''
  showFormDialog.value = true
}

// Buka modal Edit Transaksi
function openEditModal(row: any) {
  editingId.value = row.id
  const [y, m, d] = row.transaction_date.split('-').map(Number)
  formDate.value = new Date(y, m - 1, d)
  formType.value = row.type
  formNamaBarang.value = row.nama_barang
  formHargaSatuan.value = Number(row.harga_satuan)
  formJml.value = Number(row.jml) || 1
  formNotes.value = row.notes || ''
  showFormDialog.value = true
}

// Mutasi Simpan (Tambah / Edit)
const saveMutation = useMutation({
  mutationFn: async () => {
    const dateStr = toYMD(formDate.value)
    if (!dateStr) throw new Error('Tanggal transaksi wajib diisi')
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
      transaction_date: dateStr,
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
    toast.add({
      severity: 'success',
      summary: 'Berhasil',
      detail: resData?.message || 'Data kas berhasil disimpan',
      life: 3000,
    })
    showFormDialog.value = false
    queryClient.invalidateQueries({ queryKey: ['transactions'] })
  },
  onError: (err: any) => {
    toast.add({
      severity: 'error',
      summary: 'Gagal Menyimpan',
      detail: err.message || 'Terjadi kesalahan pada server',
      life: 4000,
    })
  },
})
</script>

<template>
  <div class="space-y-6">
    <!-- Baris Header & Tombol Aksi -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="text-xl font-bold text-slate-800">Rekapan Keuangan Kas TKJ</h1>
        <p class="text-sm text-slate-500">
          Buku kas pemasukan, pengeluaran, dan mutasi saldo berantai jurusan TKJ
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Button
          label="Export Excel"
          icon="pi pi-download"
          severity="secondary"
          outlined
          size="small"
          :disabled="filteredTransactions.length === 0"
          @click="exportToExcel"
        />
        <Button
          v-if="isAdminOrAbove"
          label="Import / Template Excel"
          icon="pi pi-file-excel"
          severity="secondary"
          outlined
          size="small"
          @click="showExcelDialog = true"
        />
        <Button
          v-if="isAdminOrAbove"
          label="Tambah Transaksi"
          icon="pi pi-plus"
          size="small"
          @click="openAddModal"
        />
      </div>
    </div>

    <!-- Kartu Ringkasan Saldo -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <p class="text-xs font-medium text-slate-500 uppercase tracking-wider">
          Saldo Kas Akhir Saat Ini
        </p>
        <p class="text-2xl font-bold text-slate-800 mt-2">
          {{ formatRupiah(latestBalance) }}
        </p>
      </div>

      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <p class="text-xs font-medium text-slate-500 uppercase tracking-wider">
          Total Pemasukan (Periode Tampil)
        </p>
        <p class="text-2xl font-bold text-emerald-600 mt-2">
          + {{ formatRupiah(totalIncome) }}
        </p>
      </div>

      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <p class="text-xs font-medium text-slate-500 uppercase tracking-wider">
          Total Pengeluaran (Periode Tampil)
        </p>
        <p class="text-2xl font-bold text-rose-600 mt-2">
          - {{ formatRupiah(totalExpense) }}
        </p>
      </div>
    </div>

    <!-- Baris Filter Tanggal & Pencarian -->
    <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
      <div class="flex flex-wrap items-end gap-4">
        <div class="flex flex-col gap-1.5">
          <label class="text-xs font-medium text-slate-600">Dari Tanggal</label>
          <DatePicker
            v-model="startDate"
            dateFormat="dd/mm/yy"
            placeholder="Pilih tanggal"
            showIcon
            size="small"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-xs font-medium text-slate-600">Sampai Tanggal</label>
          <DatePicker
            v-model="endDate"
            dateFormat="dd/mm/yy"
            placeholder="Pilih tanggal"
            showIcon
            size="small"
          />
        </div>

        <div class="flex flex-col gap-1.5 flex-1 min-w-[220px]">
          <label class="text-xs font-medium text-slate-600">Cari Nama Barang / Keterangan</label>
          <InputText
            v-model="searchQuery"
            placeholder="Ketik nama barang atau catatan..."
            size="small"
            class="w-full"
          />
        </div>

        <Button
          label="Reset"
          icon="pi pi-times"
          severity="secondary"
          text
          size="small"
          @click="resetFilters"
        />
      </div>
    </div>

    <!-- Tabel Utama Sesuai Struktur Kolom Excel -->
    <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <DataTable
        :value="filteredTransactions"
        :loading="isLoading"
        paginator
        :rows="15"
        :rowsPerPageOptions="[15, 30, 50, 100]"
        responsiveLayout="scroll"
        stripedRows
        class="text-sm"
      >
        <template #empty>
          <div class="py-10 text-center text-slate-500">
            Belum ada catatan transaksi kas jurusan TKJ.
          </div>
        </template>

        <!-- 1. No -->
        <Column header="No" style="width: 65px">
          <template #body="slotProps">
            <span class="font-medium text-slate-500">{{ slotProps.index + 1 }}</span>
          </template>
        </Column>

        <!-- 2. Tanggal -->
        <Column header="Tanggal" style="min-width: 130px">
          <template #body="{ data }">
            <span class="text-slate-700">{{ formatDate(data.transaction_date) }}</span>
          </template>
        </Column>

        <!-- 3. Nama Barang -->
        <Column field="nama_barang" header="Nama Barang" style="min-width: 230px">
          <template #body="{ data }">
            <div class="font-medium text-slate-800">{{ data.nama_barang }}</div>
            <div v-if="data.notes" class="text-xs text-slate-400 mt-0.5">
              Catatan: {{ data.notes }}
            </div>
          </template>
        </Column>

        <!-- 4. Harga Satuan -->
        <Column header="Harga Satuan" style="min-width: 140px">
          <template #body="{ data }">
            <span class="text-slate-600">{{ formatRupiah(data.harga_satuan) }}</span>
          </template>
        </Column>

        <!-- 5. Jml -->
        <Column field="jml" header="Jml" style="width: 80px">
          <template #body="{ data }">
            <span class="text-slate-700 font-medium">{{ data.jml }}</span>
          </template>
        </Column>

        <!-- 6. Total Harga -->
        <Column header="Total Harga" style="min-width: 150px">
          <template #body="{ data }">
            <span
              :class="
                data.type === 'IN'
                  ? 'font-semibold text-emerald-600'
                  : 'font-semibold text-rose-600'
              "
            >
              {{ formatRupiah(data.amount) }}
            </span>
          </template>
        </Column>

        <!-- 7. Jenis -->
        <Column header="Jenis" style="width: 120px">
          <template #body="{ data }">
            <Tag
              :value="data.type === 'IN' ? 'Pemasukan' : 'Pengeluaran'"
              :severity="data.type === 'IN' ? 'success' : 'danger'"
            />
          </template>
        </Column>

        <!-- 8. Saldo -->
        <!-- 8. Saldo -->
        <Column header="Saldo" style="min-width: 150px">
          <template #body="{ data }">
            <span class="font-bold text-slate-900">
              {{ formatRupiah(data.balance_after ?? data.current_balance ?? 0) }}
            </span>
          </template>
        </Column>

        <!-- Aksi Edit (Admin & Super Admin) -->
        <Column v-if="isAdminOrAbove" header="Aksi" style="width: 80px" alignFrozen="right" frozen>
          <template #body="{ data }">
            <Button
              icon="pi pi-pencil"
              severity="secondary"
              text
              rounded
              size="small"
              @click="openEditModal(data)"
            />
          </template>
        </Column>
      </DataTable>
    </div>

    <!-- Modal Tambah / Edit Transaksi Sesuai Struktur Excel -->
    <Dialog
      v-model:visible="showFormDialog"
      modal
      :header="editingId !== null ? 'Edit Transaksi Kas' : 'Tambah Transaksi Baru'"
      :style="{ width: '95vw', maxWidth: '500px' }"
    >
      <form class="space-y-4 pt-1" @submit.prevent="saveMutation.mutate()">
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium text-slate-700">Jenis Transaksi</label>
          <SelectButton
            v-model="formType"
            :options="typeOptions"
            optionLabel="label"
            optionValue="value"
            :allowEmpty="false"
            class="w-full"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium text-slate-700">Tanggal</label>
          <DatePicker
            v-model="formDate"
            dateFormat="dd/mm/yy"
            showIcon
            class="w-full"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium text-slate-700">Nama Barang</label>
          <InputText
            v-model="formNamaBarang"
            placeholder="Misal: Voucher Android / Belanja DVD / Print Modul"
            required
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-medium text-slate-700">Harga Satuan (Rp)</label>
            <InputNumber
              v-model="formHargaSatuan"
              mode="currency"
              currency="IDR"
              locale="id-ID"
              :minFractionDigits="0"
              placeholder="Rp 0"
              class="w-full"
            />
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-medium text-slate-700">Jml (Jumlah)</label>
            <InputNumber
              v-model="formJml"
              :min="1"
              showButtons
              class="w-full"
            />
          </div>
        </div>

        <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between">
          <span class="text-sm font-medium text-slate-600">Total Harga Otomatis:</span>
          <span
            class="text-base font-bold"
            :class="formType === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
          >
            {{ formatRupiah(formTotalHarga) }}
          </span>
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium text-slate-700">Catatan Tambahan (Opsional)</label>
          <Textarea
            v-model="formNotes"
            rows="2"
            placeholder="Keterangan detail jika diperlukan..."
            autoResize
          />
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button
            type="button"
            label="Batal"
            severity="secondary"
            text
            @click="showFormDialog = false"
          />
          <Button
            type="submit"
            :label="editingId !== null ? 'Simpan Perubahan' : 'Simpan Transaksi'"
            icon="pi pi-check"
            :loading="saveMutation.isPending.value"
          />
        </div>
      </form>
    </Dialog>

    <!-- Dialog Template & Import Excel -->
    <ExcelImportDialog
      v-model:visible="showExcelDialog"
      @success="refetch()"
    />
  </div>
</template>