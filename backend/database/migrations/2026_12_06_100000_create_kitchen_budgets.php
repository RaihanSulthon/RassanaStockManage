<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Budget bulanan Kitchen per lapangan.
 *  - kitchen_budgets: riwayat penetapan budget oleh Admin (tidak pernah ditimpa).
 *      regular  : berlaku mulai bulan `month` dan seterusnya sampai ada budget reguler yang lebih baru.
 *      override : nominal khusus hanya untuk bulan `month`.
 *  - user_requests: estimasi nilai UR (harga master saat dikirim), bulan budget, dan data Unbudget Request
 *    (UR yang melebihi sisa budget, perlu persetujuan Admin; additional budget hanya berlaku di bulan itu).
 *  - user_request_items.unit_price: harga master saat UR dikirim (snapshot, agar riwayat tidak berubah).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kitchen_budgets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('field_id')->constrained('locations')->cascadeOnDelete();
            $table->date('month'); // tanggal 1 bulan tersebut
            $table->string('type', 10); // regular | override
            $table->decimal('amount', 15, 2);
            $table->text('note')->nullable();
            $table->foreignId('set_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->index(['field_id', 'type', 'month']);
        });

        Schema::table('user_requests', function (Blueprint $table) {
            $table->date('budget_month')->nullable()->index();
            $table->decimal('estimated_total', 15, 2)->nullable();
            $table->boolean('is_unbudget')->default(false);
            $table->decimal('requested_additional', 15, 2)->nullable();
            $table->decimal('additional_budget', 15, 2)->nullable();
            $table->foreignId('budget_reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('budget_reviewed_at')->nullable();
            $table->text('budget_note')->nullable();
        });

        Schema::table('user_request_items', function (Blueprint $table) {
            $table->decimal('unit_price', 15, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('user_request_items', function (Blueprint $table) {
            $table->dropColumn('unit_price');
        });
        Schema::table('user_requests', function (Blueprint $table) {
            $table->dropConstrainedForeignId('budget_reviewed_by');
            $table->dropColumn(['budget_month', 'estimated_total', 'is_unbudget', 'requested_additional', 'additional_budget', 'budget_reviewed_at', 'budget_note']);
        });
        Schema::dropIfExists('kitchen_budgets');
    }
};
