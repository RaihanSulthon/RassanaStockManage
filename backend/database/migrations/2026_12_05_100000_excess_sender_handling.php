<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Kelebihan barang sesuai keberadaan pengirim saat barang datang:
 *  - Pengirim masih di lokasi            : langsung dibawa kembali (status "returned"), tanpa berita acara.
 *  - Pengirim tidak di lokasi, diterima  : berita acara penerimaan (tanda tangan Gudang & Admin), seperti sebelumnya.
 *  - Pengirim tidak di lokasi, tidak diterima: berita acara titipan (status baru "held"), ditandatangani Gudang &
 *    Pengirim saat pengirim mengambil barangnya. Status lama "awaiting_pickup" menjadi "held".
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('excess_deliveries', function (Blueprint $table) {
            // Tanda tangan saat penyerahan barang titipan: petugas gudang (picked_up_by) & pengirim.
            $table->mediumText('pickup_signature')->nullable()->after('pickup_note');
            $table->string('sender_name', 100)->nullable()->after('pickup_signature');
            $table->mediumText('sender_signature')->nullable()->after('sender_name');
        });

        DB::table('excess_deliveries')->where('status', 'awaiting_pickup')->update(['status' => 'held']);
    }

    public function down(): void
    {
        DB::table('excess_deliveries')->where('status', 'held')->update(['status' => 'awaiting_pickup']);
        DB::table('excess_deliveries')->where('status', 'returned')->update(['status' => 'picked_up']);

        Schema::table('excess_deliveries', function (Blueprint $table) {
            $table->dropColumn(['pickup_signature', 'sender_name', 'sender_signature']);
        });
    }
};
