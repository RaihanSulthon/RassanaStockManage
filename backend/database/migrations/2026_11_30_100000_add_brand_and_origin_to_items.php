<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Nama brand dan asal barang (lokal/impor).
 * Keduanya nullable: barang lama belum punya data ini, dan bahan segar umumnya tanpa brand.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $table->string('brand', 100)->nullable()->after('name');
            $table->string('origin', 10)->nullable()->after('brand'); // lokal | impor
        });
    }

    public function down(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $table->dropColumn(['brand', 'origin']);
        });
    }
};
