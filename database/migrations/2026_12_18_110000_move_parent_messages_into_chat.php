<?php

use App\Support\LegacyMessagesImport;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The older per-child Messages now live in Chat. `legacy_key` marks a copied message so the move never
 * duplicates anything; the parent_messages rows themselves stay as they were (see LegacyMessagesImport).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('chat_messages', function (Blueprint $table) {
            $table->string('legacy_key', 60)->nullable()->index();
        });

        LegacyMessagesImport::run();
    }

    public function down(): void
    {
        \Illuminate\Support\Facades\DB::table('chat_messages')->whereNotNull('legacy_key')->delete();
        Schema::table('chat_messages', function (Blueprint $table) {
            $table->dropIndex(['legacy_key']);
            $table->dropColumn('legacy_key');
        });
    }
};
