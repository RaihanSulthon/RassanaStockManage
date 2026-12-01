<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Atribut khusus Bahan: tempat penyimpanan, sifat, dan peruntukan.
 * Selalu kosong untuk Barang. Nullable karena bahan lama belum punya data ini
 * (dilengkapi saat barang di-Edit).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $table->string('storage', 10)->nullable()->after('category'); // chiller | frozen | dry | umum
            $table->string('nature', 10)->nullable()->after('storage');   // cair | padat | gas
            $table->string('purpose', 15)->nullable()->after('nature');   // dapur | housekeeping | laundry
        });
    }

    public function down(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $table->dropColumn(['storage', 'nature', 'purpose']);
        });
    }
};
