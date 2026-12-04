<?php

namespace App\Services;

use App\Models\Location;
use Illuminate\Support\Facades\DB;

/**
 * Hapus paksa gudang / lapangan beserta semua data yang bergantung padanya (khusus Admin).
 *
 * Gudang : lapangan-lapangannya, barang miliknya, saldo & mutasi stok, UR, PR, PO, penerimaan,
 *          pembayaran, pengiriman, pemakaian, riwayat dokumen, dan pemetaan vendor.
 * Lapangan: saldo & mutasi stok lapangan, UR, pengiriman ke/dari lapangan, pemakaian, riwayat dokumen.
 *          PR/PO/penerimaan di gudang induk TIDAK ikut dihapus (stok gudang tetap benar);
 *          tautan PR ke UR yang dihapus dikosongkan.
 *
 * Mutasi stok di lokasi lain yang merujuk dokumen yang dihapus (mis. "keluar" di gudang untuk
 * pengiriman ke lapangan yang dihapus) tetap disimpan agar saldo gudang konsisten; hanya tautannya
 * ke dokumen yang dikosongkan (nomor dokumennya tetap tercatat).
 */
class LocationPurger
{
    /** Daftar id yang akan dihapus, per jenis data. */
    public function plan(Location $location): array
    {
        $isWarehouse = $location->isWarehouse();
        $fieldIds = $isWarehouse ? $location->children()->pluck('id')->all() : [];
        $locIds = [$location->id, ...$fieldIds];
        $itemIds = $isWarehouse ? DB::table('items')->where('warehouse_id', $location->id)->pluck('id')->all() : [];

        $urIds = DB::table('user_requests')
            ->whereIn('field_id', $locIds)->orWhereIn('warehouse_id', $locIds)
            ->pluck('id')->all();

        $prIds = $poIds = $grIds = $paymentIds = $excessIds = [];
        if ($isWarehouse) {
            $prIds = DB::table('purchase_requisitions')
                ->where('warehouse_id', $location->id)->orWhereIn('user_request_id', $urIds)
                ->pluck('id')->all();
            $poIds = DB::table('purchase_orders')
                ->where('warehouse_id', $location->id)->orWhereIn('purchase_requisition_id', $prIds)
                ->pluck('id')->all();
            $grIds = DB::table('goods_receipts')
                ->where('warehouse_id', $location->id)->orWhereIn('purchase_order_id', $poIds)
                ->pluck('id')->all();
            $excessIds = DB::table('excess_deliveries')
                ->where('warehouse_id', $location->id)->orWhereIn('purchase_order_id', $poIds)
                ->pluck('id')->all();
            $paymentIds = DB::table('payments')
                ->whereIn('purchase_order_id', $poIds)->orWhereIn('excess_delivery_id', $excessIds)
                ->pluck('id')->all();
        }

        $transferIds = DB::table('transfers')
            ->whereIn('from_location_id', $locIds)->orWhereIn('to_location_id', $locIds)
            ->pluck('id')->all();
        $usageIds = DB::table('usages')->whereIn('location_id', $locIds)->pluck('id')->all();

        return [
            'location_ids' => $locIds,
            'field_ids' => $fieldIds,
            'item_ids' => $itemIds,
            'user_request' => $urIds,
            'purchase_requisition' => $prIds,
            'purchase_order' => $poIds,
            'goods_receipt' => $grIds,
            'excess_delivery' => $excessIds,
            'payment' => $paymentIds,
            'transfer' => $transferIds,
            'usage' => $usageIds,
        ];
    }

    /** Ringkasan jumlah data yang akan ikut terhapus (untuk konfirmasi di layar). */
    public function summary(Location $location): array
    {
        $p = $this->plan($location);

        return [
            'fields' => count($p['field_ids']),
            'items' => count($p['item_ids']),
            'stock_balances' => $this->stockQuery('stock_balances', $p)->count(),
            'stock_movements' => $this->stockQuery('stock_movements', $p)->count(),
            'user_requests' => count($p['user_request']),
            'purchase_requisitions' => count($p['purchase_requisition']),
            'purchase_orders' => count($p['purchase_order']),
            'goods_receipts' => count($p['goods_receipt']),
            'excess_deliveries' => count($p['excess_delivery']),
            'payments' => count($p['payment']),
            'transfers' => count($p['transfer']),
            'usages' => count($p['usage']),
        ];
    }

    public function purge(Location $location): void
    {
        DB::transaction(function () use ($location) {
            $p = $this->plan($location);
            $docs = array_intersect_key($p, array_flip(['user_request', 'purchase_requisition', 'purchase_order', 'goods_receipt', 'excess_delivery', 'payment', 'transfer', 'usage']));

            // 1. Stok lokasi ini (dan barang milik gudang ini) dibuang.
            $this->stockQuery('stock_movements', $p)->delete();
            $this->stockQuery('stock_balances', $p)->delete();

            // 2. Mutasi di lokasi lain yang merujuk dokumen yang akan dihapus: lepas tautannya saja.
            // 3. Riwayat dokumen yang akan dihapus.
            foreach ($docs as $type => $ids) {
                foreach (array_chunk($ids, 1000) as $chunk) {
                    DB::table('stock_movements')->where('reference_type', $type)->whereIn('reference_id', $chunk)
                        ->update(['reference_type' => null, 'reference_id' => null]);
                    DB::table('document_logs')->where('loggable_type', $type)->whereIn('loggable_id', $chunk)->delete();
                }
            }

            // 4. Dokumen, dari yang paling hilir. Baris item ikut terhapus (cascade).
            if (! $location->isWarehouse()) {
                // PR tetap milik gudang induk; hanya tautan ke UR lapangan yang dihapus.
                DB::table('purchase_requisitions')->whereIn('user_request_id', $p['user_request'])->update(['user_request_id' => null]);
            }
            DB::table('payments')->whereIn('id', $p['payment'])->delete();
            DB::table('excess_deliveries')->whereIn('id', $p['excess_delivery'])->delete();
            DB::table('goods_receipts')->whereIn('id', $p['goods_receipt'])->delete();
            DB::table('purchase_orders')->whereIn('id', $p['purchase_order'])->delete();
            DB::table('purchase_requisitions')->whereIn('id', $p['purchase_requisition'])->delete();
            DB::table('transfers')->whereIn('id', $p['transfer'])->delete();
            DB::table('usages')->whereIn('id', $p['usage'])->delete();
            DB::table('user_requests')->whereIn('id', $p['user_request'])->delete();

            // 5. Barang gudang, lapangan-lapangannya, lalu lokasinya sendiri.
            //    location_user & vendor_warehouse ikut terhapus (cascade).
            DB::table('items')->whereIn('id', $p['item_ids'])->delete();
            DB::table('locations')->whereIn('id', $p['field_ids'])->delete();
            $location->delete();
        });
    }

    private function stockQuery(string $table, array $p)
    {
        return DB::table($table)->where(fn ($q) => $q
            ->whereIn('location_id', $p['location_ids'])
            ->when($p['item_ids'], fn ($q, $ids) => $q->orWhereIn('item_id', $ids)));
    }
}
