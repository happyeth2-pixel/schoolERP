<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * One chat message. Deleting really removes it: the text is blanked and the photo/file is erased from storage
 * (see purge()). Only an empty soft-deleted row stays so everyone sees "This message was deleted" in its place,
 * like WhatsApp; the audit log keeps who deleted which message and when, never the content.
 */
class ChatMessage extends Model
{
    use SoftDeletes;

    public const KINDS = ['text', 'image', 'video', 'audio', 'file'];

    protected $fillable = ['conversation_id', 'user_id', 'kind', 'body', 'reply_to_id', 'file_path', 'file_name', 'file_mime', 'file_size', 'duration', 'edited_at', 'deleted_by_id'];

    protected $casts = ['edited_at' => 'datetime', 'file_size' => 'integer', 'duration' => 'integer'];

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /** Erase the content and the stored file, then leave the "deleted" placeholder. */
    public function purge(User $by): void
    {
        if ($this->file_path) {
            \Illuminate\Support\Facades\Storage::disk('local')->delete($this->file_path);
        }
        $this->forceFill([
            'body' => null, 'file_path' => null, 'file_name' => null, 'file_mime' => null, 'file_size' => null, 'duration' => null,
            'deleted_by_id' => $by->id,
        ])->save();
        $this->delete();
    }

    public function replyTo(): BelongsTo
    {
        return $this->belongsTo(ChatMessage::class, 'reply_to_id')->withTrashed();
    }
}
