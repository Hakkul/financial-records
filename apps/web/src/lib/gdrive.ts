const UPLOAD_URL = import.meta.env.VITE_GDRIVE_UPLOAD_URL as string | undefined

export interface DriveUploadResult {
  success: boolean
  fileId: string
  url: string
  error?: string
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      // Ambil bagian base64 murni setelah "data:image/...;base64,"
      const base64 = result.includes(',') ? result.split(',')[1] : result
      resolve(base64)
    }
    reader.onerror = () => reject(new Error('Gagal membaca file gambar dari device.'))
    reader.readAsDataURL(file)
  })
}

export async function uploadReceiptToDrive(
  file: File,
  customFileName?: string
): Promise<DriveUploadResult> {
  if (!UPLOAD_URL) {
    throw new Error(
      'VITE_GDRIVE_UPLOAD_URL belum terbaca. Pastikan file apps/web/.env sudah diisi lalu restart server dev.'
    )
  }

  const base64 = await fileToBase64(file)

  const response = await fetch(UPLOAD_URL, {
    method: 'POST',
    headers: {
      // Gunakan text/plain agar Google Apps Script tidak memblokir request CORS preflight
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      base64,
      fileName: customFileName || file.name,
      mimeType: file.type || 'image/jpeg',
    }),
  })

  if (!response.ok) {
    throw new Error(`Gagal menghubungi Google Apps Script (HTTP ${response.status}).`)
  }

  const data = (await response.json()) as DriveUploadResult
  if (!data.success || !data.url) {
    throw new Error(data.error || 'Upload ke Google Drive gagal tanpa pesan error.')
  }

  return data
}