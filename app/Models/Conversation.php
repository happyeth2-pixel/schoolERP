<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A chat: `direct` (two people) or `group`. Members are in conversation_participants. */
class Conversation extends Model
{
    protected $fillable = ['school_id', 'type', 'system_key', 'title', 'created_by', 'only_admins_post', 'last_message_at'];

    protected $casts = ['only_admins_post' => 'boolean', 'last_message_at' => 'datetime'];

    public function participants(): HasMany
    {
        return $this->hasMany(ConversationParticipant::class);
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'conversation_participants')->withPivot(['is_admin', 'last_read_message_id']);
    }

    public function messages(): HasMany
    {
        return $this->hasMany(ChatMessage::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function scopeFor(Builder $q, User $user): Builder
    {
        return $q->whereHas('participants', fn ($p) => $p->where('user_id', $user->id));
    }

    public function isGroup(): bool
    {
        return $this->type === 'group';
    }

    public function participantFor(User $user): ?ConversationParticipant
    {
        return $this->participants->firstWhere('user_id', $user->id)
            ?? $this->participants()->where('user_id', $user->id)->first();
    }

    /** May this member write here? Everyone can in a direct chat; in a notice-board group only its admins. */
    public function canPost(User $user): bool
    {
        $me = $this->participantFor($user);
        if (! $me) {
            return false;
        }

        return ! $this->only_admins_post || $me->is_admin;
    }
}
