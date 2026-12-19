<?php

namespace App\Support;

/** What the web server itself lets through in one upload (php.ini), so the chat limit never promises more. */
class UploadLimit
{
    public static function serverMaxMb(): int
    {
        $bytes = min(self::toBytes(ini_get('upload_max_filesize') ?: '2M'), self::toBytes(ini_get('post_max_size') ?: '8M'));

        return max(1, (int) floor($bytes / 1048576));
    }

    /** The real chat limit: the owner's choice, never above what the server accepts. */
    public static function chatMaxMb(?\App\Models\School $school): int
    {
        return max(1, min((int) ($school?->chat_max_upload_mb ?: 50), self::serverMaxMb()));
    }

    private static function toBytes(string $v): int
    {
        $v = trim($v);
        $n = (float) $v;

        return (int) match (strtoupper(substr($v, -1))) {
            'G' => $n * 1073741824,
            'M' => $n * 1048576,
            'K' => $n * 1024,
            default => $n,
        };
    }
}
