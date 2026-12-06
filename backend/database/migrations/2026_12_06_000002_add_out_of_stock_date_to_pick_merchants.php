<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// The day another store of a Pick was last seen out of stock; null when it is not marked. See the first store's attribute.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pick_merchants', function (Blueprint $table): void {
            $table->date('out_of_stock_date')->nullable()->after('price_checked_date');
        });
    }

    public function down(): void
    {
        Schema::table('pick_merchants', function (Blueprint $table): void {
            $table->dropColumn('out_of_stock_date');
        });
    }
};
