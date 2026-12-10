<script setup lang="ts">
import { ref, computed } from 'vue'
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

type PreviewRow = {
  no: number | string
  transaction_date: string
  nama_barang: string
  harga_satuan: number
  jml: number
  amount: number
  type: 'IN' | 'OUT'
  saldo_excel: number
  saldo_hitung: number
  source_or_destination: string
  actor_name: string
  is_fallback_date: boolean
}

const previewRows = ref<PreviewRow[]>([])
const loading = ref(false)
const errorMsg = ref('')
const fileName = ref('')

const MONTH_MAP: Record<string, string> = {
  jan: '01', januari: '01', january: '01',
  feb: '02', februari: '02', february: '02', peb: '02',
  mar: '03', maret: '03', march: '03',
  apr: '04', april: '04',
  may: '05', mei: '05',
  jun: '06', juni: '06', june: '06',
  jul: '07', juli: '07', july: '07',
  aug: '08', agu: '08', agt: '08', agustus: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', okt: '10', oktober: '10', october: '10',
  nov: '11', nop: '11', november: '11',
  dec: '12', des: '12', desember: '12', december: '12',
}

function getCol(row: Record<string, any>, names: string[]): any {
  const keys = Object.keys(row)
  for (const name of names) {
    const found = keys.find((k) => k.trim().toLowerCase() === name.toLowerCase())
    if (found !== undefined) return row[found]
  }
  return ''
}

function normalizeYear(y: string): string {
  if (y.length === 4) return y
  if (y.length === 2) return Number(y) > 50 ? `19${y}` : `20${y}`
  return y
}

function parseExcelDate(rawVal: any): string | null {
  if (rawVal === null || rawVal === undefined || rawVal === '') return null

  // 1. Objek Date dari SheetJS (cellDates: true)
  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
    const yyyy = rawVal.getFullYear()
    const mm = String(rawVal.getMonth() + 1).padStart(2, '0')
    const dd = String(rawVal.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }

  // 2. Angka serial tanggal Excel (misal: 43101 -> 2018-01-01, 44561 -> 2021-12-31)
  if (typeof rawVal === 'number' && rawVal > 20000 && rawVal < 70000) {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30))
    const parsed = new Date(excelEpoch.getTime() + rawVal * 86400000)
    const yyyy = parsed.getUTCFullYear()
    const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0')
    const dd = String(parsed.getUTCDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }

  const str = String(rawVal).trim()
  if (!str) return null

  // 3. Format YYYY-MM-DD atau YYYY/MM/DD
  const ymd = str.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/)
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`
  }

  // 4. Format DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY atau tahun 2 digit (DD/MM/YY)
  const dmy = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/)
  if (dmy) {
    const year = normalizeYear(dmy[3])
    return `${year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  }

  // 5. Format teks bulan: "01 Jan 2018", "14-Agt-2021", "5 Mei 21"
  const textMonth = str.match(/^(\d{1,2})[\s\-\/\.,]+([a-zA-Z]+)[\s\-\/\.,]+(\d{2,4})$/)
  if (textMonth) {
    const day = textMonth[1].padStart(2, '0')
    const month = MONTH_MAP[textMonth[2].toLowerCase()]
    const year = normalizeYear(textMonth[3])
    if (month) return `${year}-${month}-${day}`
  }

  return null
}

function cleanNumber(val: any): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  let str = String(val || '').trim()
  if (!str || str === '-') return 0

  // Hapus simbol mata uang "Rp" dan spasi
  str = str.replace(/rp/gi, '').replace(/\s+/g, '')

  // Jika ada titik dan koma sekaligus (misal: 1.500.000,00 -> format Indonesia)
  if (str.includes('.') && str.includes(',')) {
    str = str.replace(/\./g, '').replace(',', '.')
  } else if (str.includes('.')) {
    // Jika titik diikuti 3 digit (misal: 771.960 atau 3.663.000), itu pemisah ribuan
    if (/\.\d{3}($|\D)/.test(str)) {
      str = str.replace(/\./g, '')
    }
  } else if (str.includes(',')) {
    // Jika koma diikuti 3 digit (misal: 771,960), itu pemisah ribuan; selain itu desimal
    if (/,\d{3}($|\D)/.test(str)) {
      str = str.replace(/,/g, '')
    } else {
      str = str.replace(',', '.')
    }
  }

  const cleaned = str.replace(/[^0-9.-]/g, '')
  const num = Number(cleaned)
  return isNaN(num) ? 0 : num
}

const fallbackDateCount = computed(
  () => previewRows.value.filter((r) => r.is_fallback_date).length
)

const dateRangeSummary = computed(() => {
  if (previewRows.value.length === 0) return ''
  const first = previewRows.value[0].transaction_date
  const last = previewRows.value[previewRows.value.length - 1].transaction_date
  return `${first} s/d ${last}`
})

const finalCalculatedSaldo = computed(() => {
  if (previewRows.value.length === 0) return 0
  return previewRows.value[previewRows.value.length - 1].saldo_hitung
})

const finalExcelSaldo = computed(() => {
  if (previewRows.value.length === 0) return 0
  return previewRows.value[previewRows.value.length - 1].saldo_excel
})

function downloadTemplate() {
  const sampleData = [
    {
      No: 1,
      Tanggal: '2021-01-05',
      'Nama Barang': 'Voucher Android',
      'Harga Satuan': 1500,
      Jml: 2,
      'Total Harga': 3000,
      Jenis: 'Pemasukan',
      Saldo: 3000,
    },
    {
      No: 2,
      Tanggal: '2021-01-06',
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

  fileName.value = file.name

  const reader = new FileReader()
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target?.result as ArrayBuffer)
      const workbook = XLSX.read(data, { type: 'array', cellDates: true })
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]]

      // Cari baris header yang mengandung kolom "Nama Barang"
      const matrix = XLSX.utils.sheet_to_json<any[]>(firstSheet, { header: 1, defval: '' })
      const headerRowIdx = matrix.findIndex(
        (row) =>
          Array.isArray(row) &&
          row.some((cell) => String(cell).trim().toLowerCase() === 'nama barang')
      )

      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet, {
        defval: '',
        range: headerRowIdx >= 0 ? headerRowIdx : 0,
      })

let prevSaldo = 0
      let runningSaldo = 0
      let lastNamaBarang = ''
      let lastValidDate = ''

      const parsedList: PreviewRow[] = []

      rawRows.forEach((row, idx) => {
        const rawNama = String(getCol(row, ['Nama Barang', 'Keterangan', 'Uraian']) || '').trim()
        const rawTotalCol = getCol(row, ['Total Harga', 'Total', 'Nominal'])
        const rawSaldoVal = getCol(row, ['Saldo'])

        const saldoStr = String(rawSaldoVal).trim()
        const hasSaldo = saldoStr !== '' && saldoStr !== '-'
        const currentSaldo = cleanNumber(rawSaldoVal)

        // Lewati baris kosong, baris rekap/subtotal tahunan, atau baris yang tidak punya kolom Saldo
        if (!hasSaldo) return
        if (['total', 'jumlah', 'saldo akhir', 'subtotal'].includes(rawNama.toLowerCase())) return

        // Parsing Tanggal
        const rawTanggal = getCol(row, ['Tanggal', 'Tgl', 'Date'])
        const parsedDate = parseExcelDate(rawTanggal)
        let finalDate = ''
        let isFallback = false

        if (parsedDate) {
          finalDate = parsedDate
          lastValidDate = parsedDate
        } else if (lastValidDate) {
          finalDate = lastValidDate
        } else {
          finalDate = '2018-01-01'
          isFallback = true
        }

        // Parsing Harga Satuan & Jml
        const hargaSatuan = cleanNumber(getCol(row, ['Harga Satuan', 'Harga']))
        const jmlRaw = cleanNumber(getCol(row, ['Jml', 'Jumlah', 'Qty']))
        const jml = jmlRaw > 0 ? jmlRaw : 1

        // Hitung mutasi mutlak dari pergerakan kolom Saldo Excel
        const delta = currentSaldo - prevSaldo
        if (delta === 0) return // Lewati baris header pemisah/keterangan yang tidak mengubah saldo

        const isOut = delta < 0
        const totalHarga = Math.abs(delta)

        prevSaldo = currentSaldo
        runningSaldo += isOut ? -totalHarga : totalHarga

        // Tangani tanda kutip pengulangan nama barang di Excel (misal: " atau " 16 GB)
        let namaBarang = rawNama || 'Mutasi Saldo Kas'
        if (namaBarang === '"' || namaBarang === '" "') {
          namaBarang = lastNamaBarang || 'Transaksi Kas'
        } else if (namaBarang.startsWith('"') && lastNamaBarang) {
          const firstWord = lastNamaBarang.split(' ')[0]
          namaBarang = namaBarang.replace(/^"+/, firstWord).trim()
        }
        if (namaBarang) lastNamaBarang = namaBarang

        parsedList.push({
          no: getCol(row, ['No']) || idx + 1,
          transaction_date: finalDate,
          nama_barang: namaBarang,
          harga_satuan: hargaSatuan > 0 ? hargaSatuan : totalHarga,
          jml,
          amount: totalHarga,
          type: isOut ? 'OUT' : 'IN',
          saldo_excel: currentSaldo,
          saldo_hitung: runningSaldo,
          source_or_destination:
            jml > 1 && hargaSatuan > 0
              ? `${namaBarang} (${jml} x ${formatRupiah(hargaSatuan)})`
              : namaBarang,
          actor_name: 'Import Excel',
          is_fallback_date: isFallback,
        })
      })

      if (parsedList.length === 0) {
        errorMsg.value =
          'Tidak ada baris transaksi valid yang ditemukan. Pastikan header kolom sesuai template.'
      }

      previewRows.value = parsedList
    } catch {
      errorMsg.value = 'Gagal membaca file Excel. Pastikan format file adalah .xlsx atau .xls.'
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
        `Gagal menyimpan data (${res.status})`
      throw new Error(msg)
    }

    const successText = resData.message || `${items.length} transaksi berhasil diimport ke kas.`
    previewRows.value = []
    fileName.value = ''
    emit('update:visible', false)
    emit('success', successText)
  } catch (err: any) {
    errorMsg.value = err.message || 'Terjadi kesalahan saat menyimpan ke server.'
  } finally {
    loading.value = false
  }
}

function clearPreview() {
  previewRows.value = []
  fileName.value = ''
  errorMsg.value = ''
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
              Unggah buku kas Excel (.xlsx / .xls) dan periksa pratinjau tanggal & saldo sebelum disimpan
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

          <!-- Area Upload & Download Template -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-slate-50 border border-dashed border-slate-300">
            <div>
              <p class="text-sm font-semibold text-slate-800">
                {{ fileName ? `File terpilih: ${fileName}` : '1. Siapkan atau Pilih File Excel (.xlsx / .xls)' }}
              </p>
              <p class="text-xs text-slate-500 mt-1">
                Kolom wajib: No, Tanggal, Nama Barang, Harga Satuan, Jml, Total Harga, Saldo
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

          <!-- Peringatan jika ada tanggal fallback -->
          <div
            v-if="fallbackDateCount > 0"
            class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs"
          >
            Perhatian: Terdapat <strong>{{ fallbackDateCount }}</strong> baris awal yang tidak memiliki tanggal valid sehingga diisi default <code>2018-01-01</code>.
          </div>

          <!-- Tabel Pratinjau -->
          <div v-if="previewRows.length > 0" class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <p class="text-sm font-semibold text-slate-700">
                  Pratinjau Data ({{ previewRows.length }} Baris)
                </p>
                <span class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                  Tanggal: {{ dateRangeSummary }}
                </span>
                <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                  Saldo Akhir Hitung: {{ formatRupiah(finalCalculatedSaldo) }}
                </span>
                <span
                  v-if="finalExcelSaldo > 0"
                  class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20"
                >
                  Saldo Akhir Excel: {{ formatRupiah(finalExcelSaldo) }}
                </span>
              </div>
              <button
                type="button"
                class="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
                @click="clearPreview"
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
                    <tr
                      v-for="(row, idx) in previewRows"
                      :key="idx"
                      class="hover:bg-slate-50"
                    >
                      <td class="px-3.5 py-2 text-slate-500">{{ row.no }}</td>
                      <td class="px-3.5 py-2 text-slate-700 whitespace-nowrap font-mono text-xs">
                        {{ row.transaction_date }}
                      </td>
                      <td class="px-3.5 py-2 font-medium text-slate-800">{{ row.nama_barang }}</td>
                      <td class="px-3.5 py-2 text-slate-600 text-right whitespace-nowrap">
                        {{ formatRupiah(row.harga_satuan) }}
                      </td>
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