<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kelebihan barang dari vendor (dicatat saat penerimaan PO; gudang hanya boleh menerima sebesar sisa PO).
 *  - Diterima  : lewat Berita Acara, ditandatangani Logistic lalu Admin (approval) -> stok gudang bertambah,
 *                nilainya menjadi hutang terpisah dari tagihan PO (payments.excess_delivery_id).
 *  - Tidak diterima: status "Menunggu Diambil Vendor" sampai diambil pengirim (stok tidak berubah).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('excess_deliveries', function (Blueprint $table) {
            $table->id();
            $table->string('number', 30)->nullable()->unique();
            $table->foreignId('purchase_order_id')->constrained()->restrictOnDelete();
            $table->foreignId('goods_receipt_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('warehouse_id')->constrained('locations')->restrictOnDelete();
            $table->string('status', 30)->index();
            $table->string('delivery_note_number', 100);
            $table->date('received_date');
            $table->text('note')->nullable();
            $table->decimal('total', 15, 2)->default(0);
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();

            // Tanda tangan berupa gambar PNG (data URL), digambar di layar atau diunggah.
            $table->foreignId('logistic_signed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('logistic_signed_at')->nullable();
            $table->mediumText('logistic_signature')->nullable();
            $table->foreignId('admin_signed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('admin_signed_at')->nullable();
            $table->mediumText('admin_signature')->nullable();

            $table->foreignId('rejected_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('rejected_at')->nullable();
            $table->text('rejection_note')->nullable();

            $table->foreignId('picked_up_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->date('picked_up_date')->nullable();
            $table->text('pickup_note')->nullable();
            $table->timestamps();
        });

        Schema::create('excess_delivery_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('excess_delivery_id')->constrained()->cascadeOnDelete();
            $table->foreignId('purchase_order_item_id')->constrained()->restrictOnDelete();
            $table->foreignId('item_id')->constrained()->restrictOnDelete();
            $table->decimal('quantity', 14, 3);
            $table->decimal('unit_price', 15, 2);
            $table->decimal('subtotal', 15, 2);
            $table->decimal('stock_before', 14, 3)->nullable();
            $table->decimal('stock_after', 14, 3)->nullable();
            $table->string('note', 255)->nullable();
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->foreignId('excess_delivery_id')->nullable()->after('purchase_order_id')->constrained()->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('excess_delivery_id');
        });
        Schema::dropIfExists('excess_delivery_items');
        Schema::dropIfExists('excess_deliveries');
    }
};
