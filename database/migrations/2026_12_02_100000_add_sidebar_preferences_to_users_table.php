<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Which sidebar items/sections this account has chosen to hide -- an account-level preference, not
 * a per-device one, so it follows the person across devices and survives a cleared browser (unlike
 * the sidebar's open-section/collapsed-rail state, which stays in localStorage on purpose because
 * those really are per-device). A route name (e.g. "staff.index") or section id (e.g. "finance"),
 * never deleted -- hiding something just stops it rendering; it can always be un-hidden later.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->json('sidebar_hidden_items')->nullable()->after('locale');
            $table->json('sidebar_hidden_sections')->nullable()->after('sidebar_hidden_items');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['sidebar_hidden_items', 'sidebar_hidden_sections']);
        });
    }
};
