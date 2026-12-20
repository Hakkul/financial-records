<script setup lang="ts">
import { ref, computed } from 'vue'
import { formatRupiah } from '../lib/format'
import { uploadReceiptToDrive } from '../lib/gdrive'
import { api } from '../lib/api'
import type { MappedTransaction } from '../types/transaction'

const props = defineProps<{
  visible: boolean
  targetRow: MappedTransaction | null
  allTransactions: MappedTransaction[]
}>()

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'updated'): void
}>()

const fileInputRef = ref<HTMLInputElement | null>(null)
const isUploading = ref(false)
const uploadError = ref('')
const localUploadedUrl = ref<string | null>(null)

function extractBatchCode(notes?: string | null): string | null {
  if (!notes) return null
  const match = notes.match(/\[(NOTA-[A-Z0-9-]+)\]/)
  return match ? match[1] : null
}

function extractReceiptUrl(notes?: string | null): string | null {
  if (!notes) return null
  const match = notes.match(/\[BUKTI:(https?:\/\/[^\]]+)\]/)
  return match ? match[1] : null
}

function cleanDisplayNotes(notes?: string | null): string {
  if (!notes) return ''
  return notes
    .replace(/\[NOTA-[A-Z0-9-]+\]/g, '')
    .replace(/\[BUKTI:https?:\/\/[^\]]+\]/g, '')
    .trim()
}

// Kelompokkan semua baris yang memiliki kode [NOTA-...] yang sama
const groupedItems = computed<MappedTransaction[]>(() => {
  if (!props.targetRow) return []
  const batchCode = extractBatchCode(props.targetRow.notes)
  if (!batchCode) return [props.targetRow]

  const matched = props.allTransactions.filter(
    (tx) => extractBatchCode(tx.notes) === batchCode
  )
  return matched.length > 0 ? matched : [props.targetRow]
})

const batchCodeDisplay = computed(() => {
  if (!props.targetRow) return '-'
  return extractBatchCode(props.targetRow.notes) || `TRX-${props.targetRow.id}`
})

const cleanNoteDisplay = computed(() => {
  if (!props.targetRow) return ''
  return cleanDisplayNotes(props.targetRow.notes)
})

const driveReceiptUrl = computed(() => {
  if (localUploadedUrl.value) return localUploadedUrl.value
  for (const item of groupedItems.value) {
    const url = extractReceiptUrl(item.notes)
    if (url) return url
  }
  return null
})

// Hitung total bersih pengeluaran dalam 1 nota
const netTotalOut = computed(() => {
  return groupedItems.value.reduce((acc, item) => {
    const nominal = Number(item.harga_satuan || 0) * Number(item.jml || 1)
    if (item.type === 'OUT') return acc + nominal
    return acc - nominal
  }, 0)
})

function closeModal() {
  localUploadedUrl.value = null
  uploadError.value = ''
  emit('update:visible', false)
}

function triggerFilePick() {
  uploadError.value = ''
  fileInputRef.value?.click()
}

async function handleFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !props.targetRow) return

  isUploading.value = true
  uploadError.value = ''

  try {
    // 1. Kirim foto dari device langsung ke Google Drive lewat Apps Script
    const ext = file.name.split('.').pop() || 'jpg'
    const fileName = `bukti_${batchCodeDisplay.value}_${Date.now()}.${ext}`
    const result = await uploadReceiptToDrive(file, fileName)

    if (!result?.url) {
      throw new Error('URL Google Drive tidak diterima dari server.')
    }

    // 2. Tempelkan tag [BUKTI:...] ke catatan transaksi utama
    const oldNotes = props.targetRow.notes || ''
    const cleanedNotes = oldNotes.replace(/\[BUKTI:https?:\/\/[^\]]+\]/g, '').trim()
    const newNotes = `${cleanedNotes} [BUKTI:${result.url}]`.trim()

    // 3. Simpan perubahan ke backend
const res = await api.api.transactions[':id'].$put({
      param: { id: String(props.targetRow.id) },
      json: {
        transaction_date: props.targetRow.transaction_date,
        actor_name: props.targetRow.actor_name || 'Admin TKJ',
        type: props.targetRow.type,
        amount: props.targetRow.amount,
        source_or_destination: props.targetRow.source_or_destination,
        notes: newNotes,
      },
    })

    if (!res.ok) {
      throw new Error('Foto sudah masuk Google Drive, tetapi gagal menyimpan link ke database.')
    }

    // Tampilkan link langsung & refresh tabel di DashboardView
    localUploadedUrl.value = result.url
    emit('updated')
  } catch (err: any) {
    uploadError.value = err?.message || 'Gagal mengunggah foto bukti ke Google Drive.'
  } finally {
    isUploading.value = false
    input.value = ''
  }
}

function handlePrintPdf() {
  if (!props.targetRow) return

  const rowsHtml = groupedItems.value
    .map((item, idx) => {
      const subtotal = Number(item.harga_satuan || 0) * Number(item.jml || 1)
      const isDiscount = item.type === 'IN'
      return `
        <tr>
          <td style="padding:8px 4px;border-bottom:1px dashed #cbd5e1;vertical-align:top;">${idx + 1}.</td>
          <td style="padding:8px 4px;border-bottom:1px dashed #cbd5e1;">
            <div style="font-weight:600;color:#0f172a;">${item.nama_barang}</div>
            <div style="font-size:11px;color:#64748b;">${item.jml} x ${formatRupiah(item.harga_satuan)}</div>
          </td>
          <td style="padding:8px 4px;border-bottom:1px dashed #cbd5e1;text-align:right;font-weight:600;color:${isDiscount ? '#059669' : '#0f172a'};">
            ${isDiscount ? '- ' : ''}${formatRupiah(subtotal)}
          </td>
        </tr>
      `
    })
    .join('')

  const printWindow = window.open('', '_blank', 'width=480,height=720')
  if (!printWindow) return

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Struk_${batchCodeDisplay.value}</title>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; padding: 24px; color: #1e293b; max-width: 420px; margin: 0 auto; }
          .header { text-align: center; border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 14px; }
          .title { font-size: 18px; font-weight: 800; color: #064e3b; margin: 0; }
          .sub { font-size: 12px; color: #64748b; margin-top: 4px; }
          .meta { font-size: 12px; margin-bottom: 14px; line-height: 1.6; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; }
          .total-box { margin-top: 14px; padding: 12px; background: #f1f5f9; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; }
          .footer { margin-top: 18px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
          @media print { body { padding: 0; } }
        </style>
      </head>
      <body>
        <div class="header">
          <h1 class="title">NOTA PENGELUARAN KAS TKJ</h1>
          <div class="sub">Arsip Administrasi Keuangan Jurusan TKJ</div>
        </div>
        <div class="meta">
          <div><strong>No. Nota:</strong> ${batchCodeDisplay.value}</div>
          <div><strong>Tanggal:</strong> ${props.targetRow.transaction_date}</div>
          <div><strong>Dicatat Oleh:</strong> ${(props.targetRow as any).actor_name || 'Admin TKJ'}</div>
          ${cleanNoteDisplay.value ? `<div><strong>Keterangan:</strong> ${cleanNoteDisplay.value}</div>` : ''}
        </div>
        <table>
          <thead>
            <tr style="border-bottom:1px solid #94a3b8;font-size:11px;color:#475569;text-align:left;">
              <th style="padding-bottom:6px;width:24px;">No</th>
              <th style="padding-bottom:6px;">Rincian Barang</th>
              <th style="padding-bottom:6px;text-align:right;">Subtotal</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="total-box">
          <span style="font-size:13px;font-weight:700;">TOTAL PENGELUARAN</span>
          <span style="font-size:18px;font-weight:800;color:#be123c;">${formatRupiah(Math.abs(netTotalOut.value))}</span>
        </div>
        <div class="footer">
          ${driveReceiptUrl.value ? `<div>Lampiran Bukti Drive Tersedia di Sistem Kas TKJ</div>` : ''}
          <div style="margin-top:4px;">Dicetak otomatis dari Sistem Kas TKJ</div>
        </div>
      </body>
    </html>
  `)
  printWindow.document.close()
  printWindow.focus()
  setTimeout(() => {
    printWindow.print()
  }, 250)
}

function handleDownloadPng() {
  if (!props.targetRow) return

  const width = 640
  const headerHeight = 195
  const rowHeight = 58
  const footerHeight = 155
  const totalHeight = headerHeight + groupedItems.value.length * rowHeight + footerHeight

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = totalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, totalHeight)

  ctx.fillStyle = '#059669'
  ctx.fillRect(0, 0, width, 12)

  ctx.fillStyle = '#064e3b'
  ctx.font = 'bold 24px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('NOTA PENGELUARAN KAS TKJ', width / 2, 54)

  ctx.fillStyle = '#64748b'
  ctx.font = '14px sans-serif'
  ctx.fillText('Bukti Rincian Belanja & Operasional Jurusan', width / 2, 78)

  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(36, 98)
  ctx.lineTo(width - 36, 98)
  ctx.stroke()

  ctx.textAlign = 'left'
  ctx.fillStyle = '#334155'
  ctx.font = 'bold 14px sans-serif'
  ctx.fillText(`No. Nota : ${batchCodeDisplay.value}`, 36, 126)
  ctx.font = '14px sans-serif'
  ctx.fillText(`Tanggal  : ${props.targetRow.transaction_date}`, 36, 148)
  if (cleanNoteDisplay.value) {
    ctx.fillText(`Catatan  : ${cleanNoteDisplay.value.slice(0, 52)}`, 36, 170)
  }

  let y = headerHeight + 10
  groupedItems.value.forEach((item, index) => {
    const subtotal = Number(item.harga_satuan || 0) * Number(item.jml || 1)
    const isDiscount = item.type === 'IN'

    ctx.textAlign = 'left'
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 15px sans-serif'
    const itemTitle = `${index + 1}. ${item.nama_barang}`
    ctx.fillText(itemTitle.length > 42 ? itemTitle.slice(0, 42) + '...' : itemTitle, 36, y)

    ctx.fillStyle = '#64748b'
    ctx.font = '13px sans-serif'
    ctx.fillText(`${item.jml} x ${formatRupiah(item.harga_satuan)}`, 54, y + 20)

    ctx.textAlign = 'right'
    ctx.fillStyle = isDiscount ? '#059669' : '#0f172a'
    ctx.font = 'bold 15px sans-serif'
    ctx.fillText(`${isDiscount ? '- ' : ''}${formatRupiah(subtotal)}`, width - 36, y + 8)

    ctx.strokeStyle = '#e2e8f0'
    ctx.beginPath()
    ctx.moveTo(36, y + 34)
    ctx.lineTo(width - 36, y + 34)
    ctx.stroke()

    y += rowHeight
  })

  const boxY = y + 10
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.roundRect(36, boxY, width - 72, 60, 12)
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.fillStyle = '#94a3b8'
  ctx.font = 'bold 14px sans-serif'
  ctx.fillText('TOTAL PENGELUARAN', 56, boxY + 35)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#fb7185'
  ctx.font = 'bold 22px sans-serif'
  ctx.fillText(formatRupiah(Math.abs(netTotalOut.value)), width - 56, boxY + 37)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#64748b'
  ctx.font = '12px sans-serif'
  ctx.fillText(
    driveReceiptUrl.value
      ? '✓ Foto bukti transaksi terarsip di Google Drive Kas TKJ'
      : 'Dicetak otomatis dari Sistem Administrasi Kas TKJ',
    width / 2,
    boxY + 92
  )

  const link = document.createElement('a')
  link.download = `Struk_${batchCodeDisplay.value}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible && targetRow"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-2xs overflow-y-auto"
      @click.self="closeModal"
    >
      <div class="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <!-- Header Modal -->
        <div class="px-5 py-4 bg-emerald-950 text-white flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold">Pratinjau Struk / Nota Pengeluaran</h3>
            <p class="text-xs text-emerald-300 mt-0.5">
              {{ groupedItems.length }} rincian item tergabung dalam nota ini
            </p>
          </div>
          <button
            type="button"
            class="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-900 transition cursor-pointer"
            @click="closeModal"
          >
            ✕
          </button>
        </div>

        <!-- Kertas Struk Preview -->
        <div class="p-6 bg-slate-100/80 max-h-[68vh] overflow-y-auto">
          <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div class="text-center border-b-2 border-emerald-600 pb-3">
              <h4 class="text-base font-extrabold tracking-wide text-emerald-950">
                NOTA PENGELUARAN KAS TKJ
              </h4>
              <p class="text-[11px] text-slate-500 mt-0.5">
                Arsip Administrasi Keuangan Jurusan TKJ
              </p>
            </div>

            <div class="text-xs text-slate-600 space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200/70">
              <div class="flex justify-between">
                <span class="text-slate-400">No. Nota:</span>
                <span class="font-mono font-bold text-slate-800">{{ batchCodeDisplay }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-slate-400">Tanggal:</span>
                <span class="font-semibold text-slate-800">{{ targetRow.transaction_date }}</span>
              </div>
              <div v-if="cleanNoteDisplay" class="flex justify-between gap-4">
                <span class="text-slate-400 shrink-0">Keterangan:</span>
                <span class="font-medium text-slate-800 text-right">{{ cleanNoteDisplay }}</span>
              </div>
            </div>

            <!-- Tabel Rincian Barang dalam Nota -->
            <div class="divide-y divide-dashed divide-slate-200">
              <div
                v-for="(item, idx) in groupedItems"
                :key="item.id"
                class="py-2.5 flex items-start justify-between gap-3 text-xs"
              >
                <div>
                  <div class="font-semibold text-slate-800">
                    {{ idx + 1 }}. {{ item.nama_barang }}
                  </div>
                  <div class="text-[11px] text-slate-400 mt-0.5">
                    {{ item.jml }} × {{ formatRupiah(item.harga_satuan) }}
                  </div>
                </div>
                <div
                  class="font-bold tabular-nums shrink-0"
                  :class="item.type === 'IN' ? 'text-emerald-600' : 'text-slate-900'"
                >
                  {{ item.type === 'IN' ? '- ' : '' }}{{ formatRupiah(Number(item.harga_satuan) * Number(item.jml)) }}
                </div>
              </div>
            </div>

            <!-- Total Keseluruhan -->
            <div class="p-3.5 rounded-xl bg-slate-900 text-white flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-300">TOTAL PENGELUARAN</span>
              <span class="text-lg font-extrabold text-rose-400 tabular-nums">
                {{ formatRupiah(Math.abs(netTotalOut)) }}
              </span>
            </div>

            <!-- Upload Foto Bukti dari Device & Tautan Google Drive -->
            <div class="pt-2 text-center space-y-2 border-t border-dashed border-slate-200">
              <a
                v-if="driveReceiptUrl"
                :href="driveReceiptUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:underline"
              >
                <span>📎 Buka Lampiran Foto Bukti di Google Drive</span>
              </a>

              <input
                ref="fileInputRef"
                type="file"
                accept="image/*"
                class="hidden"
                @change="handleFileSelected"
              />

              <div>
                <button
                  type="button"
                  :disabled="isUploading"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 disabled:opacity-50 transition cursor-pointer"
                  @click="triggerFilePick"
                >
                  <span v-if="isUploading">⏳ Mengunggah foto ke Google Drive...</span>
                  <span v-else>{{ driveReceiptUrl ? '🔄 Ganti Foto Bukti Struk' : '📤 Upload Foto Struk dari Device' }}</span>
                </button>
              </div>

              <p v-if="uploadError" class="text-[11px] text-rose-600 font-medium">
                {{ uploadError }}
              </p>
            </div>
          </div>
        </div>

        <!-- Tombol Export Struk -->
        <div class="px-5 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            @click="closeModal"
          >
            Tutup
          </button>

          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
              @click="handleDownloadPng"
            >
              <span>🖼️ Simpan PNG (WA)</span>
            </button>

            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition cursor-pointer"
              @click="handlePrintPdf"
            >
              <span>🖨️ Cetak / Simpan PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>