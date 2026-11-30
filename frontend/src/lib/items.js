// Atribut khusus Bahan (nilai harus sama dengan enum ItemStorage / ItemNature / ItemPurpose di backend).
export const STORAGES = [['chiller', 'Chiller'], ['frozen', 'Frozen'], ['dry', 'Dry'], ['umum', 'Umum']]
export const NATURES = [['cair', 'Cair'], ['padat', 'Padat'], ['gas', 'Gas']]
export const PURPOSES = [['dapur', 'Dapur'], ['housekeeping', 'Housekeeping'], ['laundry', 'Laundry']]

/** Keterangan singkat bahan, mis. "Chiller · Padat · Dapur" (kosong untuk barang). */
export const bahanInfo = (i) => [i?.storage_label, i?.nature_label, i?.purpose_label].filter(Boolean).join(' · ')
