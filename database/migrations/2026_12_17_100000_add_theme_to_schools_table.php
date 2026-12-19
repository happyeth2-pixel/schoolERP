<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The owner's choice of the school's colours and light/dark look (Settings > Appearance). Null colours
 * mean "the built-in forest green and brass" -- see App\Support\ThemePalette.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('schools', function (Blueprint $table) {
            $table->string('theme_primary', 7)->nullable();
            $table->string('theme_secondary', 7)->nullable();
            // light | dark: everyone sees that; user: each person may switch for themselves (the default)
            $table->string('theme_mode', 10)->default('user');
        });
    }

    public function down(): void
    {
        Schema::table('schools', function (Blueprint $table) {
            $table->dropColumn(['theme_primary', 'theme_secondary', 'theme_mode']);
        });
    }
};
