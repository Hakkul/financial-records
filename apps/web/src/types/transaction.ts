export type TransactionRow = {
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

export type MappedTransaction = TransactionRow & {
  row_no: number
  nama_barang: string
  harga_satuan: number
  jml: number
  saldo: number
}