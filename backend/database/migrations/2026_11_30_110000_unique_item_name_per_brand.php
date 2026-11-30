<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Nama barang boleh sama di satu gudang selama brand-nya berbeda ("Beras · Bango" dan "Beras · Ramos").
 * Perbandingan tidak membedakan huruf besar/kecil ("Beras" = "beras"), karena nama dipakai sebagai
 * kunci total per jenis di laporan. coalesce(brand, '') supaya barang lama tanpa brand tetap dicek
 * (index unik biasa menganggap NULL selalu berbeda).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('items', fn ($t) => $t->dropUnique(['warehouse_id', 'name']));
        DB::statement("CREATE UNIQUE INDEX items_warehouse_name_brand_unique ON items (warehouse_id, lower(name), lower(coalesce(brand, '')))");
    }

    public function down(): void
    {
        DB::statement('DROP INDEX items_warehouse_name_brand_unique');
        Schema::table('items', fn ($t) => $t->unique(['warehouse_id', 'name']));
    }
};
