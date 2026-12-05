<?php

namespace App\Http\Controllers;

use App\Enums\ItemPurpose;
use App\Enums\LocationType;
use App\Enums\MovementType;
use App\Enums\PoStatus;
use App\Enums\RequestStatus;
use App\Enums\Role;
use App\Models\Item;
use App\Models\Location;
use App\Models\User;
use App\Models\UserRequest;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Data grafik per bagian. Semua angka dihitung dari data yang sudah ada (tidak ada tabel baru).
 *  - field:      Kitchen & Operation1 (lapangan sendiri), Logistic (lapangan di bawah gudangnya), Admin/Purchasing/Finance.
 *  - warehouse:  Logistic (gudang sendiri), Admin/Purchasing/Finance. Tanpa harga.
 *  - purchasing / finance: Admin, Purchasing, Finance (berisi nilai Rupiah).
 *  - overview:   Admin.
 */
class GrafikController extends Controller
{
    /** PO yang sudah disetujui (dihitung sebagai pembelian). */
    private const PO_COMMITTED = ['approved', 'sent', 'partially_received', 'received', 'closed'];

    private const SHORTAGE_LABELS = [
        'open' => 'Belum ditindaklanjuti',
        'in_transit' => 'Tertinggal di perjalanan',
        'arrived' => 'Sudah diterima susulan',
        'returned' => 'Kembali ke gudang',
        'lost' => 'Hilang',
    ];

    public function show(Request $request, string $section): JsonResponse
    {
        $actor = $request->user();
        $privileged = $actor->role->isPrivileged();

        $data = match ($section) {
            'field' => $this->field($request, $actor),
            'warehouse' => $privileged || $actor->hasRole(Role::Logistic) ? $this->warehouse($request, $actor) : abort(403),
            'purchasing' => $privileged ? $this->purchasing($request) : abort(403),
            'finance' => $privileged ? $this->finance($request) : abort(403),
            'overview' => $actor->hasRole(Role::Admin) ? $this->overview($request) : abort(403),
            default => abort(404),
        };

        return response()->json($data);
    }

    // =====================================================================
    // Per brand / per jenis
    // =====================================================================

    /** Tampilan grafik barang: per brand (tiap barang) atau per jenis (semua brand bernama sama dijumlahkan). */
    private function group(Request $request): string
    {
        return $request->validate(['group' => ['nullable', Rule::in(['brand', 'jenis'])]])['group'] ?? 'brand';
    }

    /**
     * item_id => kelompoknya. Per brand: kunci = item_id. Per jenis: kunci = gudang + nama + satuan
     * (nama dibandingkan tanpa huruf besar/kecil; satuan dalam satu jenis dijamin sama saat barang disimpan).
     *
     * @return Collection<int, array{key: int|string, name: string, unit: string, brand: ?string}>
     */
    private function itemGroups(iterable $ids, string $group, ?string $purpose = null): Collection
    {
        return Item::whereIn('id', collect($ids)->all())->when($purpose, fn ($q) => $q->where('purpose', $purpose))
            ->get(['id', 'warehouse_id', 'name', 'brand', 'unit'])
            ->mapWithKeys(fn ($i) => [$i->id => $group === 'jenis'
                ? ['key' => self::jenisKey($i->warehouse_id, $i->name, $i->unit), 'name' => $i->name, 'unit' => $i->unit, 'brand' => $i->brand]
                : ['key' => $i->id, 'name' => $i->label, 'unit' => $i->unit, 'brand' => $i->brand]]);
    }

    /** Filter peruntukan bahan (Dapur/Housekeeping/Laundry) untuk grafik per barang; barang (non-bahan) ikut tersaring. */
    private function purpose(Request $request): ?string
    {
        return $request->validate(['purpose' => ['nullable', Rule::enum(ItemPurpose::class)]])['purpose'] ?? null;
    }

    /** Batasi query baris dokumen (alias tabel baris: $alias) ke bahan dengan peruntukan tertentu. */
    private static function wherePurpose($query, ?string $purpose, string $alias)
    {
        return $query->when($purpose, fn ($q) => $q->join('items as pi', 'pi.id', '=', "{$alias}.item_id")->where('pi.purpose', $purpose));
    }

    private static function jenisKey(int $warehouseId, string $name, string $unit): string
    {
        return "j{$warehouseId}:".mb_strtolower($name).'|'.mb_strtolower($unit);
    }

    /** Daftar brand unik dalam satu kelompok. */
    private static function brandsOf(Collection $ids, Collection $groups): array
    {
        return $ids->map(fn ($id) => $groups[$id]['brand'] ?? null)->filter()->unique()->sort()->values()->all();
    }

    // =====================================================================
    // Lapangan
    // =====================================================================

    private function field(Request $request, User $actor): array
    {
        [$field, $options] = $this->pickLocation($request, $actor, LocationType::Field, 'field_id');
        $p = $this->period($request);
        $group = $this->group($request);
        $purpose = $this->purpose($request);
        $usageTypes = [MovementType::Usage->value, MovementType::UsageCancel->value];

        // 1. Stok cukup untuk berapa hari: saldo ÷ rata-rata pemakaian 7 hari terakhir.
        //    Per jenis: saldo dan pemakaian semua brand dijumlahkan dulu.
        $balances = DB::table('stock_balances')->where('location_id', $field->id)->pluck('quantity', 'item_id');
        $used7 = DB::table('stock_movements')->where('location_id', $field->id)->whereIn('type', $usageTypes)
            ->where('movement_date', '>=', CarbonImmutable::today()->subDays(6)->toDateString())
            ->groupBy('item_id')->selectRaw('item_id, -sum(quantity) as qty')->pluck('qty', 'item_id');
        $ids = collect($balances)->filter(fn ($q) => $q > 0)->keys()
            ->merge(collect($used7)->filter(fn ($q) => $q > 0)->keys())->unique()->values();
        $groups = $this->itemGroups($ids, $group, $purpose);
        $cover = $ids->filter(fn ($id) => $groups->has($id))->groupBy(fn ($id) => $groups[$id]['key'])
            ->map(function (Collection $gIds, $key) use ($balances, $used7, $groups) {
                $g = $groups[$gIds->first()];
                $balance = $gIds->sum(fn ($id) => (float) ($balances[$id] ?? 0));
                $avg = max(0, $gIds->sum(fn ($id) => (float) ($used7[$id] ?? 0))) / 7;

                return [
                    'item_id' => $key,
                    'name' => $g['name'],
                    'brands' => self::brandsOf($gIds, $groups),
                    'unit' => $g['unit'],
                    'balance' => round($balance, 3),
                    'avg_daily' => round($avg, 3),
                    'days' => $avg > 0 ? round($balance / $avg, 1) : null,
                ];
            })->sortBy(fn ($r) => $r['days'] ?? INF)->values();

        // 2. Tren pemakaian 5 barang/jenis terbanyak (tiap barang grafik sendiri karena satuannya beda).
        $b = $this->bucketSql('movement_date', $p['unit']);
        $rows = DB::table('stock_movements')->where('location_id', $field->id)->whereIn('type', $usageTypes)
            ->whereBetween('movement_date', [$p['from'], $p['to']])
            ->groupBy('item_id', 'bucket')->selectRaw("item_id, {$b} as bucket, -sum(quantity) as qty")->get();
        $usedGroups = $this->itemGroups($rows->pluck('item_id')->unique(), $group, $purpose);
        $rows = $rows->filter(fn ($r) => $usedGroups->has($r->item_id))->map(fn ($r) => (object) [...(array) $r, 'key' => $usedGroups[$r->item_id]['key']]);
        $top = $rows->groupBy('key')->map(fn ($g) => $g->sum('qty'))->filter(fn ($t) => $t > 0)->sortDesc()->take(5);
        $usage = $top->map(function ($total, $key) use ($rows, $usedGroups, $p) {
            $gRows = $rows->where('key', $key);
            $g = $usedGroups[$gRows->first()->item_id];

            return [
                'item_id' => $key,
                'name' => $g['name'],
                'brands' => self::brandsOf($gRows->pluck('item_id')->unique(), $usedGroups),
                'unit' => $g['unit'],
                'total' => round($total, 3),
                'points' => $this->fill($p, $gRows->groupBy('bucket')->map(fn ($r) => $r->sum('qty'))),
            ];
        })->values();

        // 3. Penerimaan dari gudang: baris barang diterima lengkap vs kurang (dihitung per baris, tanpa campur satuan).
        $b = $this->bucketSql('t.transfer_date', $p['unit']);
        $rec = self::wherePurpose(DB::table('transfer_items as ti'), $purpose, 'ti')->join('transfers as t', 't.id', '=', 'ti.transfer_id')
            ->where('t.to_location_id', $field->id)->whereNotNull('t.received_at')
            ->whereBetween('t.transfer_date', [$p['from'], $p['to']])
            ->groupBy('bucket')
            ->selectRaw("{$b} as bucket, sum(case when ti.shortage_status is null then 1 else 0 end) as complete, sum(case when ti.shortage_status is not null then 1 else 0 end) as short")
            ->get()->keyBy('bucket');
        $receipts = collect($p['buckets'])->map(fn ($k) => [
            'bucket' => $k,
            'complete' => (int) ($rec[$k]->complete ?? 0),
            'short' => (int) ($rec[$k]->short ?? 0),
        ])->values();

        // 4. UR lapangan ini: jumlah per tahap + lama sampai barang diterima.
        $urs = UserRequest::where('field_id', $field->id)->where('status', '!=', RequestStatus::Draft->value)
            ->where('submitted_at', '>=', $p['from'])
            ->with(['transfers:id,user_request_id,status,received_at', 'purchaseRequisition:id,user_request_id', 'purchaseRequisition.purchaseOrder:id,purchase_requisition_id,status'])
            ->get();
        $byStage = $urs->countBy(fn ($ur) => $ur->progress());
        $stages = collect(UserRequest::PROGRESS)->except('draft')
            ->map(fn ($label, $key) => ['key' => $key, 'label' => $label, 'count' => (int) ($byStage[$key] ?? 0)])->values();
        $leads = $urs->filter(fn ($ur) => $ur->progress() === 'done' && $ur->transfers->max('received_at'))
            ->map(fn ($ur) => $ur->submitted_at->diffInHours($ur->transfers->max('received_at')) / 24);

        return [
            'period' => $this->periodMeta($p),
            'group' => $group,
            'purpose' => $purpose,
            'location' => ['id' => $field->id, 'name' => $field->name],
            'options' => $options,
            'cover' => $cover,
            'usage' => $usage,
            'receipts' => $receipts,
            'ur' => [
                'stages' => $stages,
                'total' => $urs->count(),
                'lead_days' => $leads->isNotEmpty() ? round($leads->avg(), 1) : null,
                'lead_count' => $leads->count(),
            ],
        ];
    }

    // =====================================================================
    // Gudang (tanpa harga)
    // =====================================================================

    private function warehouse(Request $request, User $actor): array
    {
        [$wh, $options] = $this->pickLocation($request, $actor, LocationType::Warehouse, 'warehouse_id');
        $p = $this->period($request);
        $group = $this->group($request);
        $purpose = $this->purpose($request);

        // 1. Stok vs batas min/max (min/max selalu per brand).
        $balances = DB::table('stock_balances')->where('location_id', $wh->id)->pluck('quantity', 'item_id');
        $all = Item::where('warehouse_id', $wh->id)->where('is_active', true)->when($purpose, fn ($q) => $q->where('purpose', $purpose))
            ->orderBy('name')->orderBy('brand')
            ->get(['id', 'name', 'brand', 'unit', 'min_stock', 'max_stock']);
        $statusOf = function ($i) use ($balances) {
            $bal = (float) ($balances[$i->id] ?? 0);

            return $i->min_stock !== null && $bal < $i->min_stock ? 'below' : ($i->max_stock !== null && $bal > $i->max_stock ? 'above' : 'ok');
        };
        $limits = $all->filter(fn ($i) => $i->min_stock !== null || $i->max_stock !== null)->map(fn ($i) => [
            'item_id' => $i->id, 'name' => $i->label, 'unit' => $i->unit, 'balance' => round((float) ($balances[$i->id] ?? 0), 3),
            'min' => $i->min_stock, 'max' => $i->max_stock, 'status' => $statusOf($i),
        ])->sortBy(fn ($r) => [['below' => 0, 'above' => 1, 'ok' => 2][$r['status']], $r['name']])->values();

        // Kelompok untuk pilihan barang/jenis: item_id => key, dan key => daftar item_id.
        $keyOf = fn ($i) => $group === 'jenis' ? self::jenisKey($wh->id, $i->name, $i->unit) : $i->id;
        $byKey = $all->groupBy(fn ($i) => $keyOf($i));

        // Per jenis: total stok semua brand + berapa brand yang di bawah min / di atas max.
        $jenisStock = $group !== 'jenis' ? null : $byKey->map(fn (Collection $g, $key) => [
            'key' => $key,
            'name' => $g->first()->name,
            'unit' => $g->first()->unit,
            'brands' => $g->pluck('brand')->filter()->values()->all(),
            'brand_count' => $g->count(),
            'balance' => round($g->sum(fn ($i) => (float) ($balances[$i->id] ?? 0)), 3),
            'below' => $g->filter(fn ($i) => $statusOf($i) === 'below')->count(),
            'above' => $g->filter(fn ($i) => $statusOf($i) === 'above')->count(),
            // Rincian per brand (komposisi stok + status min/max masing-masing).
            'parts' => $g->map(fn ($i) => [
                'item_id' => $i->id, 'brand' => $i->brand ?? '-', 'balance' => round((float) ($balances[$i->id] ?? 0), 3),
                'min' => $i->min_stock, 'max' => $i->max_stock, 'status' => $statusOf($i),
            ])->values()->all(),
        ])->sortBy(fn ($r) => [-$r['below'], mb_strtolower($r['name'])])->values();

        // Barang/jenis untuk grafik arus & distribusi: pilihan user, atau yang paling banyak bergerak.
        $moveTypes = [MovementType::VendorReceipt->value, MovementType::TransferOut->value, MovementType::TransferReturn->value];
        $selected = $request->query('item_id');
        $selected = $group === 'jenis' ? (string) $selected : (int) $selected;
        if (! $byKey->has($selected)) {
            $moved = DB::table('stock_movements')->where('location_id', $wh->id)->whereIn('type', $moveTypes)
                ->whereBetween('movement_date', [$p['from'], $p['to']])
                ->groupBy('item_id')->selectRaw('item_id, sum(abs(quantity)) as qty')->pluck('qty', 'item_id');
            $selected = $byKey->map(fn (Collection $g) => $g->sum(fn ($i) => (float) ($moved[$i->id] ?? 0)))
                ->filter()->sortDesc()->keys()->first() ?? $byKey->keys()->first();
        }
        $selIds = $selected !== null && $byKey->has($selected) ? $byKey[$selected]->pluck('id')->all() : [];
        $selItems = $selected !== null && $byKey->has($selected) ? $byKey[$selected] : collect();
        $item = $selItems->isEmpty() ? null : [
            'id' => $selected,
            'name' => $group === 'jenis' ? $selItems->first()->name : $selItems->first()->label,
            'unit' => $selItems->first()->unit,
            'brands' => $selItems->pluck('brand')->filter()->values()->all(),
        ];

        // 2. Barang masuk vs keluar per periode (satu barang/jenis, satu satuan).
        $b = $this->bucketSql('movement_date', $p['unit']);
        $flowRows = DB::table('stock_movements')->where('location_id', $wh->id)->whereIn('item_id', $selIds)
            ->whereIn('type', $moveTypes)->whereBetween('movement_date', [$p['from'], $p['to']])->groupBy('bucket')
            ->selectRaw("{$b} as bucket, sum(case when quantity > 0 then quantity else 0 end) as qty_in, sum(case when quantity < 0 then -quantity else 0 end) as qty_out")
            ->get()->keyBy('bucket');
        $flow = collect($p['buckets'])->map(fn ($k) => [
            'bucket' => $k,
            'in' => round((float) ($flowRows[$k]->qty_in ?? 0), 3),
            'out' => round((float) ($flowRows[$k]->qty_out ?? 0), 3),
        ])->values();

        // 3. Distribusi ke tiap lapangan (barang terpilih).
        $distribution = DB::table('transfer_items as ti')->join('transfers as t', 't.id', '=', 'ti.transfer_id')
            ->join('locations as l', 'l.id', '=', 't.to_location_id')
            ->where('t.from_location_id', $wh->id)->whereIn('ti.item_id', $selIds)
            ->whereBetween('t.transfer_date', [$p['from'], $p['to']])
            ->groupBy('l.id', 'l.name')
            ->selectRaw('l.id, l.name, sum(ti.quantity_sent) as sent, count(distinct t.id) as transfers')
            ->orderByDesc('sent')->get()
            ->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'sent' => round((float) $r->sent, 3), 'transfers' => (int) $r->transfers]);

        // 4. Selisih kiriman per status (jumlah baris barang).
        $short = self::wherePurpose(DB::table('transfer_items as ti'), $purpose, 'ti')->join('transfers as t', 't.id', '=', 'ti.transfer_id')
            ->where('t.from_location_id', $wh->id)->whereNotNull('ti.shortage_status')
            ->whereBetween('t.transfer_date', [$p['from'], $p['to']])
            ->groupBy('ti.shortage_status')->selectRaw('ti.shortage_status as status, count(*) as lines')->pluck('lines', 'status');
        $shortages = collect(self::SHORTAGE_LABELS)
            ->map(fn ($label, $key) => ['key' => $key, 'label' => $label, 'count' => (int) ($short[$key] ?? 0)])->values();

        return [
            'period' => $this->periodMeta($p),
            'group' => $group,
            'purpose' => $purpose,
            'location' => ['id' => $wh->id, 'name' => $wh->name],
            'options' => $options,
            'items' => $byKey->map(fn (Collection $g, $key) => [
                'id' => $key,
                'name' => $group === 'jenis' ? $g->first()->name.($g->count() > 1 ? " ({$g->count()} brand)" : '') : $g->first()->label,
                'unit' => $g->first()->unit,
            ])->values(),
            'item' => $item,
            'jenis_stock' => $jenisStock,
            'limits' => $limits,
            'limits_missing' => $all->count() - $limits->count(),
            'flow' => $flow,
            'distribution' => $distribution,
            'shortages' => $shortages,
            'vendors' => $this->vendorPerformance($p, $wh->id, false),
        ];
    }

    // =====================================================================
    // Pembelian (Purchasing)
    // =====================================================================

    private function purchasing(Request $request): array
    {
        $p = $this->period($request);
        $whId = $this->optionalWarehouse($request);
        $b = $this->bucketSql('po.order_date', $p['unit']);

        // 1. Nilai pembelian per periode, dipecah per vendor.
        $rows = DB::table('purchase_orders as po')->join('vendors as v', 'v.id', '=', 'po.vendor_id')
            ->whereIn('po.status', self::PO_COMMITTED)->whereBetween('po.order_date', [$p['from'], $p['to']])
            ->when($whId, fn ($q) => $q->where('po.warehouse_id', $whId))
            ->groupBy('bucket', 'v.id', 'v.name')
            ->selectRaw("{$b} as bucket, v.id as entity_id, v.name, sum(po.total) as amount")->get();

        // 2. Riwayat harga satu barang (per brand) atau satu jenis (semua brand-nya, per gudang).
        $group = $this->group($request);
        $purpose = $this->purpose($request);
        $priced = DB::table('purchase_order_items as poi')->join('purchase_orders as po', 'po.id', '=', 'poi.purchase_order_id')
            ->join('items as i', 'i.id', '=', 'poi.item_id')->join('locations as l', 'l.id', '=', 'i.warehouse_id')
            ->whereIn('po.status', self::PO_COMMITTED)->whereBetween('po.order_date', [$p['from'], $p['to']])
            ->when($whId, fn ($q) => $q->where('po.warehouse_id', $whId))
            ->when($purpose, fn ($q) => $q->where('i.purpose', $purpose))
            ->groupBy('i.id', 'i.warehouse_id', 'i.name', 'i.brand', 'i.unit', 'l.name')
            ->selectRaw('i.id, i.warehouse_id, i.name, i.brand, i.unit, l.name as warehouse, count(*) as lines')
            ->orderByDesc('lines')->orderBy('i.name')->get();
        $byKey = $priced->groupBy(fn ($r) => $group === 'jenis' ? self::jenisKey($r->warehouse_id, $r->name, $r->unit) : $r->id)
            ->sortByDesc(fn ($g) => $g->sum('lines'));
        $selected = $request->query('item_id');
        $selected = $group === 'jenis' ? (string) $selected : (int) $selected;
        if (! $byKey->has($selected)) {
            $selected = $byKey->keys()->first();
        }
        $selIds = $selected !== null ? $byKey[$selected]->pluck('id')->all() : [];
        $prices = DB::table('purchase_order_items as poi')->join('purchase_orders as po', 'po.id', '=', 'poi.purchase_order_id')
            ->join('vendors as v', 'v.id', '=', 'po.vendor_id')->join('items as i', 'i.id', '=', 'poi.item_id')
            ->whereIn('poi.item_id', $selIds)->whereIn('po.status', self::PO_COMMITTED)
            ->whereBetween('po.order_date', [$p['from'], $p['to']])
            ->orderBy('po.order_date')->orderBy('po.id')
            ->get(['po.order_date as date', 'poi.unit_price as price', 'po.number', 'v.name as vendor', 'i.brand'])
            ->map(fn ($r) => ['date' => $r->date, 'price' => (float) $r->price, 'number' => $r->number, 'vendor' => $r->vendor, 'brand' => $r->brand]);

        return [
            'period' => $this->periodMeta($p),
            'group' => $group,
            'purpose' => $purpose,
            'options' => $this->warehouseOptions(),
            'spend' => $this->stack($p, $rows, 'amount'),
            'items' => $byKey->map(fn ($g, $key) => [
                'id' => $key,
                'name' => $group === 'jenis' ? $g->first()->name.($g->count() > 1 ? " ({$g->count()} brand)" : '') : Item::makeLabel($g->first()->name, $g->first()->brand),
                'unit' => $g->first()->unit,
                'warehouse' => $g->first()->warehouse,
            ])->values(),
            'item_id' => $selected,
            'prices' => $prices,
            'vendors' => $this->vendorPerformance($p, $whId, true),
            'pipeline' => $this->pipeline($p, $whId),
        ];
    }

    // =====================================================================
    // Keuangan (Finance)
    // =====================================================================

    private function finance(Request $request): array
    {
        $p = $this->period($request);
        $whId = $this->optionalWarehouse($request);
        $today = CarbonImmutable::today()->toDateString();

        // 1. Tagihan belum dibayar per umur (dari tanggal invoice).
        $aging = DB::table('payments as pay')->join('purchase_orders as po', 'po.id', '=', 'pay.purchase_order_id')
            ->where('pay.status', 'prepared')->when($whId, fn ($q) => $q->where('po.warehouse_id', $whId))
            ->selectRaw("case when date '{$today}' - pay.invoice_date <= 30 then '0-30' when date '{$today}' - pay.invoice_date <= 60 then '31-60' else '60+' end as bucket, count(*) as n, sum(pay.invoice_amount) as amount")
            ->groupBy('bucket')->get()->keyBy('bucket');
        $agingOut = collect(['0-30' => '0–30 hari', '31-60' => '31–60 hari', '60+' => 'Lebih dari 60 hari'])
            ->map(fn ($label, $key) => ['key' => $key, 'label' => $label, 'count' => (int) ($aging[$key]->n ?? 0), 'amount' => (float) ($aging[$key]->amount ?? 0)])
            ->values();

        // 2. Pembayaran per periode, dipecah per vendor.
        $b = $this->bucketSql('pay.paid_date', $p['unit']);
        $rows = DB::table('payments as pay')->join('purchase_orders as po', 'po.id', '=', 'pay.purchase_order_id')
            ->join('vendors as v', 'v.id', '=', 'po.vendor_id')
            ->where('pay.status', 'paid')->whereBetween('pay.paid_date', [$p['from'], $p['to']])
            ->when($whId, fn ($q) => $q->where('po.warehouse_id', $whId))
            ->groupBy('bucket', 'v.id', 'v.name')
            ->selectRaw("{$b} as bucket, v.id as entity_id, v.name, sum(pay.invoice_amount) as amount")->get();

        // 3. Tagihan vs nilai barang yang benar-benar diterima, per PO.
        $invoiced = DB::table('payments')->whereBetween('invoice_date', [$p['from'], $p['to']])
            ->groupBy('purchase_order_id')->selectRaw('purchase_order_id, sum(invoice_amount) as invoiced');
        $received = DB::table('purchase_order_items')->groupBy('purchase_order_id')
            ->selectRaw('purchase_order_id, sum(quantity_received * unit_price) as received_value');
        $compare = DB::table('purchase_orders as po')->join('vendors as v', 'v.id', '=', 'po.vendor_id')
            ->joinSub($invoiced, 'inv', 'inv.purchase_order_id', '=', 'po.id')
            ->leftJoinSub($received, 'rec', 'rec.purchase_order_id', '=', 'po.id')
            ->when($whId, fn ($q) => $q->where('po.warehouse_id', $whId))
            ->get(['po.id', 'po.number', 'v.name as vendor', 'inv.invoiced', 'rec.received_value'])
            ->map(fn ($r) => ['id' => $r->id, 'number' => $r->number, 'vendor' => $r->vendor,
                'invoiced' => (float) $r->invoiced, 'received' => round((float) $r->received_value, 2),
                'diff' => round((float) $r->invoiced - (float) $r->received_value, 2)]);
        $mismatch = $compare->filter(fn ($r) => abs($r['diff']) >= 1)->sortByDesc(fn ($r) => abs($r['diff']))->values();

        // 4. Approval PO: yang menunggu sekarang + rata-rata lama approval per periode.
        $pending = DB::table('purchase_orders')->where('status', PoStatus::PendingApproval->value)
            ->when($whId, fn ($q) => $q->where('warehouse_id', $whId))
            ->selectRaw('count(*) as n, min(submitted_at) as oldest')->first();
        $b = $this->bucketSql('approved_at', $p['unit']);
        $appr = DB::table('purchase_orders')->whereNotNull('approved_at')->whereNotNull('submitted_at')
            ->whereBetween('approved_at', [$p['from'], $p['to'].' 23:59:59'])
            ->when($whId, fn ($q) => $q->where('warehouse_id', $whId))
            ->groupBy('bucket')
            ->selectRaw("{$b} as bucket, avg(extract(epoch from (approved_at - submitted_at)) / 3600) as hours, count(*) as n")
            ->get()->keyBy('bucket');
        $allAppr = DB::table('purchase_orders')->whereNotNull('approved_at')->whereNotNull('submitted_at')
            ->whereBetween('approved_at', [$p['from'], $p['to'].' 23:59:59'])
            ->when($whId, fn ($q) => $q->where('warehouse_id', $whId))
            ->selectRaw('avg(extract(epoch from (approved_at - submitted_at)) / 3600) as hours, count(*) as n')->first();

        return [
            'period' => $this->periodMeta($p),
            'options' => $this->warehouseOptions(),
            'aging' => $agingOut,
            'unpaid_total' => $agingOut->sum('amount'),
            'paid' => $this->stack($p, $rows, 'amount'),
            'mismatch' => $mismatch->take(10)->values(),
            'compare_total' => $compare->count(),
            'mismatch_total' => $mismatch->count(),
            'approval' => [
                'pending' => (int) $pending->n,
                'oldest_days' => $pending->oldest ? round(CarbonImmutable::parse($pending->oldest)->diffInHours(now()) / 24, 1) : null,
                'avg_hours' => $allAppr->n ? round((float) $allAppr->hours, 1) : null,
                'count' => (int) $allAppr->n,
                'points' => collect($p['buckets'])->map(fn ($k) => [
                    'bucket' => $k,
                    'hours' => isset($appr[$k]) ? round((float) $appr[$k]->hours, 1) : null,
                    'count' => (int) ($appr[$k]->n ?? 0),
                ])->values(),
            ],
        ];
    }

    // =====================================================================
    // Ringkasan (Admin)
    // =====================================================================

    private function overview(Request $request): array
    {
        $p = $this->period($request);

        // 1. Nilai persediaan per gudang (gudang + lapangan di bawahnya), harga acuan barang.
        $value = DB::table('stock_balances as b')->join('items as i', 'i.id', '=', 'b.item_id')
            ->join('locations as l', 'l.id', '=', 'b.location_id')->where('b.quantity', '>', 0)
            ->groupBy('wh_key')
            ->selectRaw("coalesce(l.parent_id, l.id) as wh_key,
                sum(case when l.type = 'warehouse' then b.quantity * coalesce(i.price, 0) else 0 end) as wh_value,
                sum(case when l.type = 'field' then b.quantity * coalesce(i.price, 0) else 0 end) as field_value,
                count(distinct case when i.price is null then i.id end) as unpriced")
            ->get()->keyBy('wh_key');
        $inventory = Location::where('type', LocationType::Warehouse->value)->where('is_active', true)->orderBy('name')->get(['id', 'name'])
            ->map(fn ($w) => [
                'id' => $w->id, 'name' => $w->name,
                'warehouse' => round((float) ($value[$w->id]->wh_value ?? 0), 2),
                'fields' => round((float) ($value[$w->id]->field_value ?? 0), 2),
                'unpriced' => (int) ($value[$w->id]->unpriced ?? 0),
            ])->sortByDesc(fn ($r) => $r['warehouse'] + $r['fields'])->values();

        // 2. Nilai pemakaian per lapangan (Rupiah, agar barang beda satuan bisa dibandingkan).
        $usage = DB::table('stock_movements as m')->join('items as i', 'i.id', '=', 'm.item_id')
            ->join('locations as l', 'l.id', '=', 'm.location_id')->leftJoin('locations as w', 'w.id', '=', 'l.parent_id')
            ->where('l.type', LocationType::Field->value)
            ->whereIn('m.type', [MovementType::Usage->value, MovementType::UsageCancel->value])
            ->whereBetween('m.movement_date', [$p['from'], $p['to']])
            ->groupBy('l.id', 'l.name', 'w.name')
            ->selectRaw('l.id, l.name, w.name as warehouse, -sum(m.quantity * coalesce(i.price, 0)) as amount, count(distinct m.movement_date) as days')
            ->orderByDesc('amount')->get()
            ->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'warehouse' => $r->warehouse, 'amount' => round((float) $r->amount, 2), 'days' => (int) $r->days]);

        // 3. Angka ringkas.
        $belowMin = DB::table('items as i')->leftJoin('stock_balances as b', fn ($j) => $j->on('b.item_id', '=', 'i.id')->on('b.location_id', '=', 'i.warehouse_id'))
            ->where('i.is_active', true)->whereNotNull('i.min_stock')->whereRaw('coalesce(b.quantity, 0) < i.min_stock')->count();
        $nonDraft = UserRequest::where('status', '!=', RequestStatus::Draft->value)->count();

        return [
            'period' => $this->periodMeta($p),
            'inventory' => $inventory,
            'usage' => $usage,
            'tiles' => [
                'inventory_value' => $inventory->sum(fn ($r) => $r['warehouse'] + $r['fields']),
                'spend' => (float) DB::table('purchase_orders')->whereIn('status', self::PO_COMMITTED)
                    ->whereBetween('order_date', [$p['from'], $p['to']])->sum('total'),
                'unpaid' => (float) DB::table('payments')->where('status', 'prepared')->sum('invoice_amount'),
                'ur_active' => $nonDraft - UserRequest::whereProgress('done')->count(),
                'shortage_open' => DB::table('transfer_items')->whereIn('shortage_status', ['open', 'in_transit'])->count(),
                'below_min' => $belowMin,
            ],
        ];
    }

    // =====================================================================
    // Bagian bersama
    // =====================================================================

    /** Ketepatan vendor (dan kelengkapan jika $withCompleteness). Tidak memuat harga. */
    private function vendorPerformance(array $p, ?int $whId, bool $withCompleteness): array
    {
        $today = CarbonImmutable::today()->toDateString();
        $first = DB::table('goods_receipts')->groupBy('purchase_order_id')
            ->selectRaw('purchase_order_id, min(received_date) as first_received');
        $pos = DB::table('purchase_orders as po')->join('vendors as v', 'v.id', '=', 'po.vendor_id')
            ->leftJoinSub($first, 'gr', 'gr.purchase_order_id', '=', 'po.id')
            ->whereIn('po.status', ['sent', 'partially_received', 'received', 'closed'])
            ->whereBetween('po.order_date', [$p['from'], $p['to']])
            ->when($whId, fn ($q) => $q->where('po.warehouse_id', $whId))
            ->get(['po.id', 'po.status', 'v.id as vendor_id', 'v.name', 'po.expected_date', 'gr.first_received']);

        $completeness = $withCompleteness
            ? DB::table('purchase_order_items as poi')->join('purchase_orders as po', 'po.id', '=', 'poi.purchase_order_id')
                ->whereIn('po.id', $pos->whereIn('status', ['received', 'closed'])->pluck('id'))
                ->groupBy('po.vendor_id')
                ->selectRaw('po.vendor_id, sum(least(poi.quantity_received, poi.quantity)) / nullif(sum(poi.quantity), 0) * 100 as pct')
                ->pluck('pct', 'vendor_id')
            : collect();

        return $pos->groupBy('vendor_id')->map(function (Collection $g) use ($today, $completeness, $withCompleteness) {
            $onTime = $late = $lateOpen = 0;
            $daysLate = [];
            foreach ($g as $po) {
                if (! $po->expected_date) {
                    continue;
                }
                if ($po->first_received) {
                    $diff = CarbonImmutable::parse($po->expected_date)->diffInDays(CarbonImmutable::parse($po->first_received), false);
                    if ($diff <= 0) {
                        $onTime++;
                    } else {
                        $late++;
                        $daysLate[] = $diff;
                    }
                } elseif ($po->expected_date < $today) {
                    $lateOpen++;
                }
            }
            $measured = $onTime + $late;
            $vendorId = $g->first()->vendor_id;

            return [
                'vendor_id' => $vendorId,
                'name' => $g->first()->name,
                'po_count' => $g->count(),
                'on_time' => $onTime,
                'late' => $late,
                'late_open' => $lateOpen,
                'on_time_pct' => $measured ? round($onTime / $measured * 100) : null,
                'avg_days_late' => $daysLate ? round(array_sum($daysLate) / count($daysLate), 1) : null,
                ...($withCompleteness ? ['complete_pct' => isset($completeness[$vendorId]) ? round((float) $completeness[$vendorId]) : null] : []),
            ];
        })->sortByDesc('po_count')->values()->all();
    }

    /** Alur PR -> PO: jumlah dokumen per tahap sekarang + rata-rata lama tiap langkah. */
    private function pipeline(array $p, ?int $whId): array
    {
        $prWaiting = DB::table('purchase_requisitions')->where('status', RequestStatus::Submitted->value)
            ->when($whId, fn ($q) => $q->where('warehouse_id', $whId))->count();
        $po = DB::table('purchase_orders')->when($whId, fn ($q) => $q->where('warehouse_id', $whId))
            ->groupBy('status')->selectRaw('status, count(*) as n')->pluck('n', 'status');
        $stages = [
            ['key' => 'pr_submitted', 'label' => 'PR menunggu Purchasing', 'count' => $prWaiting],
            ['key' => 'pr_revision', 'label' => 'PR direvisi Logistic', 'count' => DB::table('purchase_requisitions')->where('status', RequestStatus::Revision->value)
                ->when($whId, fn ($q) => $q->where('warehouse_id', $whId))->count()],
            ...collect([PoStatus::Draft, PoStatus::PendingApproval, PoStatus::Approved, PoStatus::Sent, PoStatus::PartiallyReceived])
                ->map(fn ($s) => ['key' => $s->value, 'label' => 'PO '.strtolower($s->label()), 'count' => (int) ($po[$s->value] ?? 0)])->all(),
        ];

        $to = $p['to'].' 23:59:59';
        $avg = fn ($q) => ($r = $q->first()) && $r->n ? ['days' => round((float) $r->days, 1), 'count' => (int) $r->n] : ['days' => null, 'count' => 0];
        $base = fn () => DB::table('purchase_orders as po')->when($whId, fn ($q) => $q->where('po.warehouse_id', $whId));
        $first = DB::table('goods_receipts')->groupBy('purchase_order_id')->selectRaw('purchase_order_id, min(received_date) as first_received');

        return [
            'stages' => $stages,
            'durations' => [
                ['label' => 'PR dikirim → PO dibuat', ...$avg($base()->join('purchase_requisitions as pr', 'pr.id', '=', 'po.purchase_requisition_id')
                    ->where('po.status', '!=', PoStatus::Rejected->value)->whereNotNull('pr.submitted_at')->whereBetween('po.created_at', [$p['from'], $to])
                    ->selectRaw('avg(extract(epoch from (po.created_at - pr.submitted_at)) / 86400) as days, count(*) as n'))],
                ['label' => 'PO diajukan → disetujui Finance', ...$avg($base()->whereNotNull('po.submitted_at')->whereBetween('po.approved_at', [$p['from'], $to])
                    ->selectRaw('avg(extract(epoch from (po.approved_at - po.submitted_at)) / 86400) as days, count(*) as n'))],
                ['label' => 'Disetujui → dikirim ke vendor', ...$avg($base()->whereNotNull('po.approved_at')->whereBetween('po.sent_at', [$p['from'], $to])
                    ->selectRaw('avg(extract(epoch from (po.sent_at - po.approved_at)) / 86400) as days, count(*) as n'))],
                ['label' => 'Dikirim ke vendor → barang datang', ...$avg($base()->joinSub($first, 'gr', 'gr.purchase_order_id', '=', 'po.id')
                    ->whereNotNull('po.sent_at')->whereBetween('gr.first_received', [$p['from'], $p['to']])
                    ->selectRaw('avg(gr.first_received - po.sent_at::date) as days, count(*) as n'))],
            ],
        ];
    }

    /** Baris {bucket, entity_id, name, amount} -> 4 teratas + "Lainnya", per periode (warna mengikuti entitas). */
    private function stack(array $p, Collection $rows, string $field): array
    {
        $totals = $rows->groupBy('entity_id')->map(fn ($g) => $g->sum($field))->sortDesc();
        $top = $totals->keys()->take(4);
        $names = $rows->pluck('name', 'entity_id');
        $series = $top->map(fn ($id) => ['key' => "e{$id}", 'name' => $names[$id], 'total' => round((float) $totals[$id], 2)])->values()->all();
        $hasOther = $totals->count() > 4;
        if ($hasOther) {
            $series[] = ['key' => 'other', 'name' => 'Lainnya ('.($totals->count() - 4).' vendor)', 'total' => round((float) $totals->slice(4)->sum(), 2)];
        }

        $points = collect($p['buckets'])->map(function ($k) use ($rows, $top, $field, $hasOther) {
            $point = ['bucket' => $k];
            $inBucket = $rows->where('bucket', $k);
            foreach ($top as $id) {
                $point["e{$id}"] = round((float) $inBucket->where('entity_id', $id)->sum($field), 2);
            }
            if ($hasOther) {
                $point['other'] = round((float) $inBucket->whereNotIn('entity_id', $top->all())->sum($field), 2);
            }

            return $point;
        })->values();

        return ['series' => $series, 'points' => $points, 'total' => round((float) $totals->sum(), 2)];
    }

    /**
     * Lokasi yang dipilih + daftar pilihan sesuai hak akses.
     *
     * @return array{0: Location, 1: array}
     */
    private function pickLocation(Request $request, User $actor, LocationType $type, string $param): array
    {
        $visible = $actor->visibleLocationIds();
        if ($type === LocationType::Warehouse && $actor->hasRole(Role::Logistic)) {
            $visible = $actor->assignedLocationIds();
        }

        $locations = Location::where('type', $type->value)
            ->when($visible !== null, fn ($q) => $q->whereIn('id', $visible))
            ->with('parent:id,name')->orderBy('name')->get(['id', 'name', 'parent_id', 'is_active']);
        if ($locations->isEmpty()) {
            abort(response()->json(['message' => $type === LocationType::Field
                ? 'Belum ada lapangan yang bisa ditampilkan untuk akun ini.'
                : 'Belum ada gudang yang bisa ditampilkan untuk akun ini.'], 422));
        }

        $id = (int) $request->query($param, 0);
        $picked = $id ? $locations->firstWhere('id', $id) : ($locations->firstWhere('is_active', true) ?? $locations->first());
        abort_unless($picked, 403);

        return [$picked, $locations->map(fn ($l) => [
            'id' => $l->id, 'name' => $l->name, 'parent' => $l->parent?->name, 'is_active' => $l->is_active,
        ])->values()->all()];
    }

    private function optionalWarehouse(Request $request): ?int
    {
        $id = (int) $request->query('warehouse_id', 0);

        return $id && Location::where('id', $id)->where('type', LocationType::Warehouse->value)->exists() ? $id : null;
    }

    private function warehouseOptions(): array
    {
        return Location::where('type', LocationType::Warehouse->value)->orderBy('name')->get(['id', 'name', 'is_active'])
            ->map(fn ($l) => ['id' => $l->id, 'name' => $l->name, 'is_active' => $l->is_active])->all();
    }

    /** 30 hari (harian) · 90 hari (mingguan, Senin) · 12 bulan (bulanan). */
    private function period(Request $request): array
    {
        $today = CarbonImmutable::today();
        $range = in_array($request->query('range'), ['30d', '90d', '12m'], true) ? $request->query('range') : '30d';
        [$from, $unit, $step] = match ($range) {
            '30d' => [$today->subDays(29), 'day', 'addDay'],
            '90d' => [$today->subDays(89)->startOfWeek(CarbonImmutable::MONDAY), 'week', 'addWeek'],
            '12m' => [$today->subMonths(11)->startOfMonth(), 'month', 'addMonth'],
        };

        $buckets = [];
        for ($d = $from; $d->lte($today); $d = $d->{$step}()) {
            $buckets[] = $d->toDateString();
        }

        return ['range' => $range, 'unit' => $unit, 'from' => $from->toDateString(), 'to' => $today->toDateString(), 'buckets' => $buckets];
    }

    private function periodMeta(array $p): array
    {
        return ['range' => $p['range'], 'unit' => $p['unit'], 'from' => $p['from'], 'to' => $p['to']];
    }

    /** Kunci periode (tanggal awal hari/minggu/bulan) sebagai teks YYYY-MM-DD. */
    private function bucketSql(string $column, string $unit): string
    {
        $unit = in_array($unit, ['day', 'week', 'month'], true) ? $unit : 'day';

        return "to_char(date_trunc('{$unit}', {$column}), 'YYYY-MM-DD')";
    }

    /** Isi semua periode (yang kosong = 0) agar sumbu waktu tidak bolong. */
    private function fill(array $p, Collection|array $values): array
    {
        $values = collect($values);

        return array_map(fn ($k) => ['bucket' => $k, 'value' => round((float) ($values[$k] ?? 0), 3)], $p['buckets']);
    }
}
