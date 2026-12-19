<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

/**
 * A live chat update for the people in one conversation: a new/edited/deleted message (`chat.message`) or
 * "read up to" (`chat.read`). Sent on each member's own private user channel, the same one the bell uses.
 * Chat pages also poll every few seconds, so a missing Reverb only makes them slower, never broken.
 */
class ChatEvent implements ShouldBroadcastNow
{
    use InteractsWithSockets;

    /** @param array<int,int> $userIds */
    public function __construct(private array $userIds, private string $name, private array $payload) {}

    public function broadcastOn(): array
    {
        return array_map(fn ($id) => new PrivateChannel("App.Models.User.{$id}"), array_values(array_unique($this->userIds)));
    }

    public function broadcastAs(): string
    {
        return $this->name;
    }

    public function broadcastWith(): array
    {
        return $this->payload;
    }
}
