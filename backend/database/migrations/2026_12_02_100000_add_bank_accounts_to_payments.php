<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Rekening sumber (perusahaan) & rekening tujuan (vendor) untuk pembayaran via transfer bank. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->string('source_bank', 100)->nullable()->after('method');
            $table->string('source_account_number', 50)->nullable()->after('source_bank');
            $table->string('destination_bank', 100)->nullable()->after('source_account_number');
            $table->string('destination_account_number', 50)->nullable()->after('destination_bank');
            $table->string('destination_account_name', 150)->nullable()->after('destination_account_number');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn(['source_bank', 'source_account_number', 'destination_bank', 'destination_account_number', 'destination_account_name']);
        });
    }
};
