<script setup lang="ts">
import { ref } from 'vue'
import * as XLSX from 'xlsx'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import { api } from '../lib/api'
import { formatRupiah } from '../lib/format'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'success'): void
}>()

const toast = useToast()
const previewRows = ref<any[]>([])
const loading = ref(false)

const MONTH_MAP: Record<string, string> = {
  jan: '01', januari: '01', january: '01',
  feb: '02', februari: '02', february: '02',
  mar: '03', maret: '03', march: '03',
  apr: '04', april: '04',
  may: '05', mei: '05',
  jun: '06', juni: '06', june: '06',
  jul: '07', juli: '07', july: '07',
  aug: '08', agu: '08', agustus: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', okt: '10', oktober: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', des: '12', desember: '12', december: '12',
}

function normalizeDateToYMD(rawVal: any): string {
  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
    const yyyy = rawVal.getFullYear()
    const mm = String(rawVal.getMonth() + 1).padStart(2, '0')
    const dd = String(rawVal.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }

  const str = String(rawVal || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str

  // Tangani format DD/MM/YYYY atau DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/)
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  }

  // Tangani format teks seperti "01 Jan 2018" atau "14 Maret 2018"
  const textMonth = str.match(/^(\d{1,2})[\s\-\/]+([a-zA-Z]+)[\s\-\/]+(\d{4})$/)
  if (textMonth) {
    const day = textMonth[1].padStart(2, '0')
    const month = MONTH_MAP[textMonth[2].toLowerCase()]
    const year = textMonth[3]
    if (month) {
      return `${year}-${month}-${day}`
    }
  }

  // Fallback ke tanggal hari ini
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
function downloadTemplate() {
  const sampleData = [
    {
      No: 1,
      Tanggal: '2026-12-09',
      'Nama Barang': 'Iuran Kas Bulanan Kelas XI TKJ 1',
      'Harga Satuan': 250000,
      Jml: 1,
      'Total Harga': 250000,
      Jenis: 'Pemasukan',
      Saldo: 250000,
    },
    {
      No: 2,
      Tanggal: '2026-12-10',
      'Nama Barang': 'Konektor RJ45 Cat6 (1 Pack)',
      'Harga Satuan': 45000,
      Jml: 2,
      'Total Harga': 90000,
      Jenis: 'Pengeluaran',
      Saldo: 160000,
    },
  ]

  const worksheet = XLSX.utils.json_to_sheet(sampleData)
  worksheet['!cols'] = [
    { wch: 6 },  // No
    { wch: 14 }, // Tanggal
    { wch: 35 }, // Nama Barang
    { wch: 16 }, // Harga Satuan
    { wch: 8 },  // Jml
    { wch: 16 }, // Total Harga
    { wch: 14 }, // Jenis
    { wch: 16 }, // Saldo
  ]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekapan Kas TKJ')
  XLSX.writeFile(workbook, 'Template_Rekapan_Kas_TKJ.xlsx')
}

function handleFileUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target?.result as ArrayBuffer)
      const workbook = XLSX.read(data, { type: 'array', cellDates: true })
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet, { defval: '' })

      let prevSaldo = 0
      let lastNamaBarang = ''

      previewRows.value = rawRows
        .filter((row) => row['Nama Barang'] || row['Total Harga'])
        .map((row, idx) => {
          const hargaSatuan = Number(String(row['Harga Satuan']).replace(/[^0-9.-]/g, '')) || 0
          const jmlRaw = Number(String(row['Jml']).replace(/[^0-9.-]/g, ''))
          const jml = !isNaN(jmlRaw) && jmlRaw > 0 ? jmlRaw : 1
          const rawTotal = Number(String(row['Total Harga']).replace(/[^0-9.-]/g, ''))
          const totalHarga =
            !isNaN(rawTotal) && rawTotal !== 0 ? Math.abs(rawTotal) : hargaSatuan * jml

          const currentSaldo = Number(String(row['Saldo']).replace(/[^0-9.-]/g, ''))

          // 1. Deteksi Pemasukan vs Pengeluaran
          const jenisText = String(row['Jenis'] || '').toLowerCase()
          let isOut = false
          if (jenisText) {
            isOut = jenisText.includes('keluar') || jenisText === 'out'
          } else if (!isNaN(currentSaldo) && String(row['Saldo']).trim() !== '') {
            // Deteksi otomatis dari pergerakan kolom Saldo di Excel
            isOut = currentSaldo < prevSaldo
          } else {
            isOut = rawTotal < 0
          }

          if (!isNaN(currentSaldo) && String(row['Saldo']).trim() !== '') {
            prevSaldo = currentSaldo
          }

          // 2. Rapikan nama barang yang memakai tanda kutip pengulangan (")
          let namaBarang = String(row['Nama Barang'] || '').trim()
          if (namaBarang === '"' || namaBarang === '" "') {
            namaBarang = lastNamaBarang || 'Transaksi Kas'
          } else if (namaBarang.startsWith('"') && lastNamaBarang) {
            const firstWord = lastNamaBarang.split(' ')[0]
            namaBarang = namaBarang.replace(/^"+/, firstWord).trim()
          }
          if (namaBarang) lastNamaBarang = namaBarang

          return {
            no: row['No'] || idx + 1,
            transaction_date: normalizeDateToYMD(row['Tanggal']),
            nama_barang: namaBarang,
            harga_satuan: hargaSatuan,
            jml,
            amount: totalHarga,
            type: (isOut ? 'OUT' : 'IN') as 'IN' | 'OUT',
            saldo_excel: isNaN(currentSaldo) ? 0 : currentSaldo,
            source_or_destination:
              jml > 1 || hargaSatuan > 0
                ? `${namaBarang} (${jml} x ${formatRupiah(hargaSatuan)})`
                : namaBarang,
            actor_name: 'Import Excel',
          }
        })
        .filter((item) => item.amount > 0)
    } catch {
      toast.add({
        severity: 'error',
        summary: 'Gagal Membaca File',
        detail: 'Pastikan format file adalah .xlsx atau .xls sesuai template.',
        life: 4000,
      })
    } finally {
      input.value = ''
    }
  }
  reader.readAsArrayBuffer(file)
}

async function saveImportedData() {
  if (previewRows.value.length === 0) return
  loading.value = true
  try {
    const items = previewRows.value.map((item) => ({
      transaction_date: item.transaction_date,
      actor_name: item.actor_name,
      type: item.type,
      source_or_destination: item.source_or_destination,
      amount: item.amount,
      notes: null,
    }))

    const res = await api.api.transactions.bulk.$post({
      json: { items },
    })

    const resData = (await res.json()) as any
    if (!res.ok) {
      const msg =
        resData?.error?.issues?.[0]?.message ||
        resData?.error ||
        `Gagal menyimpan (${res.status})`
      throw new Error(msg)
    }

    toast.add({
      severity: 'success',
      summary: 'Import Berhasil',
      detail: resData.message || `${items.length} baris transaksi berhasil direkap.`,
      life: 3500,
    })
    previewRows.value = []
    emit('update:visible', false)
    emit('success')
  } catch (err: any) {
    toast.add({
      severity: 'error',
      summary: 'Gagal Menyimpan',
      detail: err.message || 'Terjadi kesalahan saat menyimpan data Excel.',
      life: 4000,
    })
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <Dialog
    :visible="props.visible"
    @update:visible="emit('update:visible', $event)"
    modal
    header="Import & Preview Rekapan Excel"
    :style="{ width: '90vw', maxWidth: '1050px' }"
  >
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
        <div>
          <p class="text-sm font-semibold text-slate-800">1. Unduh atau Siapkan File Excel</p>
          <p class="text-xs text-slate-500">
            Kolom: No, Tanggal, Nama Barang, Harga Satuan, Jml, Total Harga, Jenis, Saldo
          </p>
        </div>
        <div class="flex items-center gap-2">
          <Button
            label="Download Template"
            icon="pi pi-download"
            severity="secondary"
            outlined
            size="small"
            @click="downloadTemplate"
          />
          <label class="cursor-pointer inline-flex items-center gap-2 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-md transition">
            <i class="pi pi-upload"></i>
            <span>Pilih File Excel</span>
            <input type="file" accept=".xlsx,.xls,.csv" class="hidden" @change="handleFileUpload" />
          </label>
        </div>
      </div>

      <div v-if="previewRows.length > 0">
        <p class="text-sm font-semibold text-slate-700 mb-2">
          Pratinjau Data ({{ previewRows.length }} Baris)
        </p>
        <DataTable :value="previewRows" size="small" scrollable scrollHeight="350px" showGridlines>
          <Column field="no" header="No" style="width: 60px" />
          <Column field="transaction_date" header="Tanggal" style="width: 120px" />
          <Column field="nama_barang" header="Nama Barang" style="min-width: 220px" />
          <Column header="Harga Satuan" style="width: 140px">
            <template #body="{ data }">{{ formatRupiah(data.harga_satuan) }}</template>
          </Column>
          <Column field="jml" header="Jml" style="width: 70px" />
          <Column header="Total Harga" style="width: 150px">
            <template #body="{ data }">
              <span :class="data.type === 'IN' ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'">
                {{ formatRupiah(data.amount) }}
              </span>
            </template>
          </Column>
          <Column header="Jenis" style="width: 120px">
            <template #body="{ data }">
              <Tag
                :value="data.type === 'IN' ? 'Pemasukan' : 'Pengeluaran'"
                :severity="data.type === 'IN' ? 'success' : 'danger'"
              />
            </template>
          </Column>
          <Column header="Saldo (Excel)" style="width: 150px">
            <template #body="{ data }">{{ formatRupiah(data.saldo_excel) }}</template>
          </Column>
        </DataTable>
      </div>
    </div>

    <template #footer>
      <Button label="Batal" severity="secondary" text @click="emit('update:visible', false)" />
      <Button
        label="Simpan ke Kas"
        icon="pi pi-check"
        :disabled="previewRows.length === 0"
        :loading="loading"
        @click="saveImportedData"
      />
    </template>
  </Dialog>
</template>