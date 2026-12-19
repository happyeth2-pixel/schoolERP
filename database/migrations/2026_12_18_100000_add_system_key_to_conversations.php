<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * School groups the system keeps up to date by itself (all parents of a branch, all staff, all teachers,
 * the parents of one class). `system_key` names which one ("parents:3", "class:12"); null = a group or chat
 * people made themselves. Membership of a system group follows the school's records, see App\Support\ChatGroups.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('conversations', function (Blueprint $table) {
            $table->string('system_key', 40)->nullable()->after('type');
            $table->unique(['school_id', 'system_key']);
        });
    }

    public function down(): void
    {
        Schema::table('conversations', function (Blueprint $table) {
            $table->dropUnique(['school_id', 'system_key']);
            $table->dropColumn('system_key');
        });
    }
};
