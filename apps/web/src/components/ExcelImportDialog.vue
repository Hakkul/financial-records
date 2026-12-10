<script setup lang="ts">
import { ref } from 'vue'
import * as XLSX from 'xlsx'
import { api } from '../lib/api'
import { formatRupiah } from '../lib/format'

const props = defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'success', message: string): void
}>()

const previewRows = ref<any[]>([])
const loading = ref(false)
const errorMsg = ref('')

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

  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/)
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  }

  const textMonth = str.match(/^(\d{1,2})[\s\-\/]+([a-zA-Z]+)[\s\-\/]+(\d{4})$/)
  if (textMonth) {
    const day = textMonth[1].padStart(2, '0')
    const month = MONTH_MAP[textMonth[2].toLowerCase()]
    const year = textMonth[3]
    if (month) return `${year}-${month}-${day}`
  }

  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function downloadTemplate() {
  const sampleData = [
    {
      No: 1,
      Tanggal: '2026-12-09',
      'Nama Barang': 'Voucher Android',
      'Harga Satuan': 1500,
      Jml: 2,
      'Total Harga': 3000,
      Jenis: 'Pemasukan',
      Saldo: 3000,
    },
    {
      No: 2,
      Tanggal: '2026-12-10',
      'Nama Barang': 'Belanja DVD',
      'Harga Satuan': 1700,
      Jml: 1,
      'Total Harga': 1700,
      Jenis: 'Pengeluaran',
      Saldo: 1300,
    },
  ]

  const worksheet = XLSX.utils.json_to_sheet(sampleData)
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 32 },
    { wch: 16 },
    { wch: 8 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
  ]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekapan Kas TKJ')
  XLSX.writeFile(workbook, 'Template_Rekapan_Kas_TKJ.xlsx')
}

function handleFileUpload(event: Event) {
  errorMsg.value = ''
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

          const jenisText = String(row['Jenis'] || '').toLowerCase()
          let isOut = false
          if (jenisText) {
            isOut = jenisText.includes('keluar') || jenisText === 'out'
          } else if (!isNaN(currentSaldo) && String(row['Saldo']).trim() !== '') {
            isOut = currentSaldo < prevSaldo
          } else {
            isOut = rawTotal < 0
          }

          if (!isNaN(currentSaldo) && String(row['Saldo']).trim() !== '') {
            prevSaldo = currentSaldo
          }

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
      errorMsg.value = 'Gagal membaca file. Pastikan format file adalah .xlsx atau .xls.'
    } finally {
      input.value = ''
    }
  }
  reader.readAsArrayBuffer(file)
}

async function saveImportedData() {
  if (previewRows.value.length === 0) return
  loading.value = true
  errorMsg.value = ''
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

    const successText = resData.message || `${items.length} baris transaksi berhasil direkap.`
    previewRows.value = []
    emit('update:visible', false)
    emit('success', successText)
  } catch (err: any) {
    errorMsg.value = err.message || 'Terjadi kesalahan saat menyimpan data Excel.'
  } finally {
    loading.value = false
  }
}

function closeModal() {
  if (loading.value) return
  errorMsg.value = ''
  emit('update:visible', false)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.visible"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      @click.self="closeModal"
    >
      <div class="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh]">
        <!-- Header Modal -->
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="text-lg font-bold text-slate-800">Import & Preview Rekapan Excel</h3>
            <p class="text-xs text-slate-500 mt-0.5">
              Unggah file Excel buku kas atau unduh template resmi terlebih dahulu
            </p>
          </div>
          <button
            type="button"
            class="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
            @click="closeModal"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Body Modal -->
        <div class="p-6 overflow-y-auto space-y-5">
          <!-- Alert Error -->
          <div
            v-if="errorMsg"
            class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2.5"
          >
            <svg class="w-5 h-5 shrink-0 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{{ errorMsg }}</span>
          </div>

          <!-- Area Pilih File & Download Template -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-slate-50 border border-dashed border-slate-300">
            <div>
              <p class="text-sm font-semibold text-slate-800">1. Siapkan atau Pilih File Excel (.xlsx / .xls)</p>
              <p class="text-xs text-slate-500 mt-1">
                Kolom: No, Tanggal, Nama Barang, Harga Satuan, Jml, Total Harga, Jenis, Saldo
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition cursor-pointer"
                @click="downloadTemplate"
              >
                <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download Template
              </button>

              <label class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition cursor-pointer">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                Pilih File Excel
                <input type="file" accept=".xlsx,.xls,.csv" class="hidden" @change="handleFileUpload" />
              </label>
            </div>
          </div>

          <!-- Tabel Preview -->
          <div v-if="previewRows.length > 0" class="space-y-2.5">
            <div class="flex items-center justify-between">
              <p class="text-sm font-semibold text-slate-700">
                Pratinjau Data ({{ previewRows.length }} Baris Siap Disimpan)
              </p>
              <button
                type="button"
                class="text-xs text-rose-600 hover:underline cursor-pointer"
                @click="previewRows = []"
              >
                Bersihkan Pratinjau
              </button>
            </div>

            <div class="border border-slate-200 rounded-xl overflow-hidden">
              <div class="overflow-x-auto max-h-80">
                <table class="w-full text-left border-collapse text-sm">
                  <thead class="bg-slate-800 text-white text-xs uppercase sticky top-0">
                    <tr>
                      <th class="px-3.5 py-2.5 font-semibold">No</th>
                      <th class="px-3.5 py-2.5 font-semibold">Tanggal</th>
                      <th class="px-3.5 py-2.5 font-semibold">Nama Barang</th>
                      <th class="px-3.5 py-2.5 font-semibold text-right">Harga Satuan</th>
                      <th class="px-3.5 py-2.5 font-semibold text-center">Jml</th>
                      <th class="px-3.5 py-2.5 font-semibold text-right">Total Harga</th>
                      <th class="px-3.5 py-2.5 font-semibold text-center">Jenis</th>
                      <th class="px-3.5 py-2.5 font-semibold text-right">Saldo (Excel)</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-200 bg-white">
                    <tr v-for="row in previewRows" :key="row.no" class="hover:bg-slate-50">
                      <td class="px-3.5 py-2 text-slate-500">{{ row.no }}</td>
                      <td class="px-3.5 py-2 text-slate-700 whitespace-nowrap">{{ row.transaction_date }}</td>
                      <td class="px-3.5 py-2 font-medium text-slate-800">{{ row.nama_barang }}</td>
                      <td class="px-3.5 py-2 text-slate-600 text-right whitespace-nowrap">{{ formatRupiah(row.harga_satuan) }}</td>
                      <td class="px-3.5 py-2 text-slate-700 text-center">{{ row.jml }}</td>
                      <td
                        class="px-3.5 py-2 font-semibold text-right whitespace-nowrap"
                        :class="row.type === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
                      >
                        {{ formatRupiah(row.amount) }}
                      </td>
                      <td class="px-3.5 py-2 text-center">
                        <span
                          class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium"
                          :class="
                            row.type === 'IN'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                              : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'
                          "
                        >
                          {{ row.type === 'IN' ? 'Pemasukan' : 'Pengeluaran' }}
                        </span>
                      </td>
                      <td class="px-3.5 py-2 font-medium text-slate-800 text-right whitespace-nowrap">
                        {{ formatRupiah(row.saldo_excel) }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Modal -->
        <div class="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            class="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
            @click="closeModal"
          >
            Batal
          </button>
          <button
            type="button"
            :disabled="previewRows.length === 0 || loading"
            class="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-xs transition cursor-pointer"
            @click="saveImportedData"
          >
            <svg v-if="loading" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            <span>{{ loading ? 'Menyimpan...' : 'Simpan ke Kas' }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>