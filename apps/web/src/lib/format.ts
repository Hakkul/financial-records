import dayjs from 'dayjs'
import 'dayjs/locale/id'

dayjs.locale('id')

export function formatRupiah(value: number | string) {
  const num = Number(value || 0)
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(num)
}

export function formatDate(dateStr: string) {
  return dayjs(dateStr).format('DD MMM YYYY')
}