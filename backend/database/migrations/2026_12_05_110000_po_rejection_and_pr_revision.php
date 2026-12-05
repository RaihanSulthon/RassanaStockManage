<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * PO ditolak Finance = PO dibatalkan (status "rejected", tetap tersimpan & bisa dicetak sebagai arsip).
 * PR-nya kembali ke Purchasing, yang lalu membuat PO baru atau mengembalikan PR ke Logistic untuk direvisi
 * (status PR "revision"). Karena itu satu PR bisa punya beberapa PO (yang ditolak + satu yang aktif).
 * PO lama berstatus "revision" (alur lama) diubah menjadi "rejected" dan PR-nya kembali menunggu Purchasing.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->dropUnique(['purchase_requisition_id']);
            $table->index('purchase_requisition_id');
            $table->renameColumn('revision_note', 'rejection_note');
            $table->foreignId('rejected_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('rejected_at')->nullable();
        });

        Schema::table('purchase_requisitions', function (Blueprint $table) {
            $table->text('revision_note')->nullable();
            $table->foreignId('returned_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('returned_at')->nullable();
        });

        $prIds = DB::table('purchase_orders')->where('status', 'revision')->pluck('purchase_requisition_id');
        DB::table('purchase_orders')->where('status', 'revision')
            ->update(['status' => 'rejected', 'rejected_at' => DB::raw('updated_at')]);
        DB::table('purchase_requisitions')->whereIn('id', $prIds)
            ->update(['status' => 'submitted', 'processed_at' => null]);
    }

    public function down(): void
    {
        DB::table('purchase_requisitions')->where('status', 'revision')->update(['status' => 'submitted']);

        Schema::table('purchase_requisitions', function (Blueprint $table) {
            $table->dropConstrainedForeignId('returned_by');
            $table->dropColumn(['revision_note', 'returned_at']);
        });

        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->dropConstrainedForeignId('rejected_by');
            $table->dropColumn('rejected_at');
            $table->renameColumn('rejection_note', 'revision_note');
            $table->dropIndex(['purchase_requisition_id']);
            // Gagal bila sudah ada PR dengan lebih dari satu PO: hapus PO yang ditolak dulu sebelum rollback.
            $table->unique('purchase_requisition_id');
        });
    }
};
