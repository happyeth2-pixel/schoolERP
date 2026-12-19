<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * One chat message. Deleting is a soft delete: everyone then sees "Message deleted", but the row (and file)
 * stays for the school's safeguarding record -- a school must be able to look into what was said to a child's
 * family even after someone removed it.
 */
class ChatMessage extends Model
{
    use SoftDeletes;

    public const KINDS = ['text', 'image', 'video', 'audio', 'file'];

    protected $fillable = ['conversation_id', 'user_id', 'kind', 'body', 'reply_to_id', 'file_path', 'file_name', 'file_mime', 'file_size', 'duration', 'edited_at'];

    protected $casts = ['edited_at' => 'datetime', 'file_size' => 'integer', 'duration' => 'integer'];

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function replyTo(): BelongsTo
    {
        return $this->belongsTo(ChatMessage::class, 'reply_to_id')->withTrashed();
    }
}
