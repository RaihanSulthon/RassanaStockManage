<?php

namespace App\Http\Controllers;

use App\Enums\ItemCategory;
use App\Enums\ItemOrigin;
use App\Enums\LocationType;
use App\Enums\MovementType;
use App\Enums\Role;
use App\Models\Item;
use App\Models\Location;
use App\Models\User;
use App\Support\StockService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Barang & bahan milik satu gudang (lapangan memakai barang milik gudang induknya).
 * Semua role bisa melihat barang di lokasi yang boleh ia lihat, tetapi harga hanya untuk
 * Purchasing/Finance/Admin dan min/max hanya untuk role gudang ke atas (bukan Operation1/User).
 * Tambah/ubah: Purchasing/Finance/Admin (semua gudang) dan Logistic (gudang yang ditugaskan, tanpa harga).
 */
class ItemController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'location_id' => ['required', 'integer', 'exists:locations,id'],
            'category' => ['nullable', Rule::enum(ItemCategory::class)],
            'search' => ['nullable', 'string', 'max:100'],
        ], ['location_id.required' => 'Pilih gudang.']);

        $location = Location::findOrFail($request->query('location_id'));
        abort_unless($request->user()->canSeeLocation($location->id), 403, 'Anda tidak punya akses ke lokasi ini.');
        $search = trim((string) $request->query('search', ''));

        $items = Item::query()
            ->where('warehouse_id', $location->warehouseId())
            ->when($request->query('category'), fn ($q, $v) => $q->where('category', $v))
            ->when($search !== '', fn ($q) => $q->where(fn ($q) => $q->where('name', 'ilike', "%{$search}%")->orWhere('brand', 'ilike', "%{$search}%")))
            ->when(! $request->boolean('all'), fn ($q) => $q->where('is_active', true))
            ->orderBy('category')->orderBy('name')->orderBy('brand')
            ->get();

        return response()->json(['data' => $items->map(fn ($i) => $this->present($i, $request->user()))]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate([
            'warehouse_id' => ['required', 'integer', Rule::exists('locations', 'id')->where('type', LocationType::Warehouse->value)],
        ], ['warehouse_id.required' => 'Pilih gudang.', 'warehouse_id.exists' => 'Gudang tidak ditemukan.']);

        $warehouseId = (int) $request->input('warehouse_id');
        $this->authorizeWarehouse($request->user(), $warehouseId);

        $data = $this->validated($request, $warehouseId);
        $initial = $request->validate(
            ['initial_stock' => ['nullable', 'numeric', 'min:0', 'max:99999999']],
            ['initial_stock.min' => 'Stok awal tidak boleh negatif.'],
        )['initial_stock'] ?? null;

        // Stok awal dicatat sebagai mutasi "Saldo awal", sama seperti lewat Ubah Stok,
        // supaya saldo dan buku mutasi tetap konsisten.
        $item = DB::transaction(function () use ($data, $warehouseId, $initial, $request) {
            $item = Item::create([...$data, 'warehouse_id' => $warehouseId]);
            if ($initial > 0) {
                StockService::move($warehouseId, $item->id, (float) $initial, MovementType::Adjustment,
                    now()->toDateString(), null, $request->user(), 'Saldo awal', 'initial_stock');
            }

            return $item;
        });

        return response()->json(['data' => $this->present($item, $request->user())], 201);
    }

    public function update(Request $request, Item $item): JsonResponse
    {
        $this->authorizeWarehouse($request->user(), $item->warehouse_id);
        $data = $this->validated($request, $item->warehouse_id, $item);

        if ($data['unit'] !== $item->unit && $this->isUsed($item)) {
            throw ValidationException::withMessages(['unit' => ['Satuan tidak bisa diubah karena barang sudah dipakai di stok/dokumen.']]);
        }

        $item->update($data);

        return response()->json(['data' => $this->present($item, $request->user())]);
    }

    public function destroy(Request $request, Item $item): JsonResponse
    {
        $this->authorizeWarehouse($request->user(), $item->warehouse_id);
        if ($this->isUsed($item)) {
            throw ValidationException::withMessages(['item' => ['Barang sudah dipakai di stok/dokumen. Nonaktifkan saja.']]);
        }

        $item->delete();

        return response()->json(['message' => 'Barang dihapus.']);
    }

    private function validated(Request $request, int $warehouseId, ?Item $item = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'brand' => ['required', 'string', 'max:100'],
            'origin' => ['required', Rule::enum(ItemOrigin::class)],
            'category' => ['required', Rule::enum(ItemCategory::class)],
            'unit' => ['required', 'string', 'max:30'],
            'min_stock' => ['nullable', 'numeric', 'min:0', 'max:99999999'],
            'max_stock' => ['nullable', 'numeric', 'min:0', 'max:99999999'],
            'price' => ['nullable', 'numeric', 'min:0', 'max:9999999999999'],
            'note' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
        ], [
            'origin.required' => 'Pilih asal barang.',
            'brand.required' => 'Isi nama brand. Untuk bahan tanpa merek, tulis "Tanpa merek".',
        ]);
        if (isset($data['min_stock'], $data['max_stock']) && $data['max_stock'] < $data['min_stock']) {
            throw ValidationException::withMessages(['max_stock' => ['Stok maksimal harus lebih besar atau sama dengan stok minimal.']]);
        }
        $clean = fn ($v) => preg_replace('/\s+/u', ' ', trim((string) $v));
        foreach (['name', 'brand', 'unit'] as $k) {
            $data[$k] = $clean($data[$k]);
        }

        // Nama = kunci "jenis" untuk total per jenis di laporan, jadi dibandingkan tanpa membedakan
        // huruf besar/kecil dan ejaannya mengikuti barang yang sudah ada ("beras" → "Beras").
        $others = fn () => Item::where('warehouse_id', $warehouseId)->when($item, fn ($q) => $q->whereKeyNot($item->id));
        $same = fn ($q, string $col, string $v) => $q->whereRaw("lower({$col}) = ?", [mb_strtolower($v)]);

        $sibling = $same($others(), 'name', $data['name'])->orderBy('id')->first();
        if ($sibling) {
            $data['name'] = $sibling->name;
            $label = "{$sibling->name} di gudang ini";
            // Satuan & jenis harus sama untuk satu jenis barang supaya stok semua brand bisa dijumlahkan.
            if (mb_strtolower($sibling->unit) !== mb_strtolower($data['unit'])) {
                throw ValidationException::withMessages(['unit' => ["{$label} memakai satuan {$sibling->unit}. Gunakan satuan yang sama agar total semua brand bisa dijumlahkan."]]);
            }
            if ($sibling->category->value !== $data['category']) {
                throw ValidationException::withMessages(['category' => ["{$label} tercatat sebagai {$sibling->category->label()}. Gunakan jenis yang sama."]]);
            }
            $data['unit'] = $sibling->unit;
        }
        $data['brand'] = $same($others(), 'brand', $data['brand'])->orderBy('id')->value('brand') ?? $data['brand'];

        // Unik per gudang: nama + brand (lihat index items_warehouse_name_brand_unique).
        if ($same($same($others(), 'name', $data['name']), 'brand', $data['brand'])->exists()) {
            throw ValidationException::withMessages(['brand' => ["{$data['name']} dengan brand {$data['brand']} sudah ada di gudang ini."]]);
        }

        // Harga hanya diatur Purchasing/Finance/Admin; Logistic tidak bisa mengubahnya.
        if (! $request->user()->role->isPrivileged()) {
            unset($data['price']);
        }

        return $data;
    }

    /** Logistic hanya boleh mengelola barang di gudang yang ditugaskan kepadanya. */
    private function authorizeWarehouse(User $actor, int $warehouseId): void
    {
        abort_unless(
            $actor->role->isPrivileged() || ($actor->hasRole(Role::Logistic) && $actor->isAssignedTo($warehouseId)),
            403,
            'Anda hanya bisa mengelola barang di gudang yang ditugaskan.',
        );
    }

    private function isUsed(Item $item): bool
    {
        return DB::table('stock_movements')->where('item_id', $item->id)->exists()
            || DB::table('user_request_items')->where('item_id', $item->id)->exists()
            || DB::table('purchase_requisition_items')->where('item_id', $item->id)->exists()
            || DB::table('purchase_order_items')->where('item_id', $item->id)->exists()
            || DB::table('transfer_items')->where('item_id', $item->id)->exists()
            || DB::table('usage_items')->where('item_id', $item->id)->exists();
    }

    private function present(Item $i, User $actor): array
    {
        return [
            'id' => $i->id,
            'warehouse_id' => $i->warehouse_id,
            'name' => $i->name,
            'brand' => $i->brand,
            'label' => $i->label,
            'origin' => $i->origin?->value,
            'origin_label' => $i->origin?->label(),
            'category' => $i->category->value,
            'category_label' => $i->category->label(),
            'unit' => $i->unit,
            'note' => $i->note,
            'is_active' => $i->is_active,
            // Min/max acuan PR: hanya role gudang ke atas.
            ...($actor->role->isFieldRole() ? [] : ['min_stock' => $i->min_stock, 'max_stock' => $i->max_stock]),
            // Harga hanya Purchasing/Finance/Admin.
            ...($actor->role->isPrivileged() ? ['price' => $i->price] : []),
        ];
    }
}
