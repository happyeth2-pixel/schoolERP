<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

/**
 * Deleting a chat message now really removes it: the text is blanked and the photo/file is erased from storage
 * (only the "This message was deleted" placeholder row stays, so the conversation keeps its shape).
 * `deleted_by_id` lets the person who deleted it see "You deleted this message", like WhatsApp.
 * Messages deleted before this change are purged the same way here.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('chat_messages', function (Blueprint $table) {
            $table->foreignId('deleted_by_id')->nullable()->after('edited_at')->constrained('users')->nullOnDelete();
        });

        DB::table('chat_messages')->whereNotNull('deleted_at')->orderBy('id')->chunkById(500, function ($rows) {
            foreach ($rows as $row) {
                if ($row->file_path) {
                    Storage::disk('local')->delete($row->file_path);
                }
            }
            DB::table('chat_messages')->whereIn('id', $rows->pluck('id'))->update([
                'body' => null, 'file_path' => null, 'file_name' => null, 'file_mime' => null, 'file_size' => null, 'duration' => null,
            ]);
        });
    }

    public function down(): void
    {
        Schema::table('chat_messages', function (Blueprint $table) {
            $table->dropConstrainedForeignId('deleted_by_id');
        });
    }
};
