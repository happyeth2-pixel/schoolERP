<?php

namespace App\Support;

use App\Models\School;

/**
 * Turns the owner's two chosen colours into the full light-to-dark shade scales the interface uses
 * (Tailwind's `brand` = primary, `gold` = secondary; see tailwind.config.js and the --c-* variables in
 * app.css). Readability is guaranteed, whatever is picked:
 *   - primary-700 is what buttons, the active menu item and tile icons sit on, always with white text,
 *     so it is darkened until white text on it reaches 4.5:1;
 *   - secondary-600 is used as text on white, so it is darkened the same way.
 * Picking the built-in colours gives back exactly the built-in scales.
 */
class ThemePalette
{
    public const DEFAULT_PRIMARY = '#143628';

    public const DEFAULT_SECONDARY = '#B08D57';

    public const MODES = ['user', 'light', 'dark'];

    /** Ready-made pairs for owners who would rather not pick colours by hand. */
    public const PRESETS = [
        'forest' => ['#143628', '#B08D57'],
        'navy' => ['#1E3A5F', '#C9A227'],
        'royal' => ['#1D4ED8', '#F59E0B'],
        'maroon' => ['#6B1D2A', '#C9A227'],
        'emerald' => ['#065F46', '#D97706'],
        'purple' => ['#4C1D95', '#DB2777'],
        'teal' => ['#115E59', '#EA580C'],
        'charcoal' => ['#1F2937', '#CA8A04'],
    ];

    private const DEFAULT_BRAND = [
        50 => '#EEF5F1', 100 => '#D7E8DF', 200 => '#B0D0C0', 300 => '#7FB29A', 400 => '#4F8F74',
        500 => '#2E6E55', 600 => '#1F563F', 700 => '#143628', 800 => '#0E2A20', 900 => '#0A1F17',
    ];

    private const DEFAULT_GOLD = [
        50 => '#FAF6EE', 100 => '#F3EBDD', 200 => '#E8D8BC', 300 => '#D9B978',
        400 => '#C4A36E', 500 => '#B08D57', 600 => '#8A6A3E', 700 => '#6E5431',
    ];

    public static function isHex(?string $value): bool
    {
        return is_string($value) && preg_match('/^#[0-9A-Fa-f]{6}$/', $value) === 1;
    }

    /** @return array{primary: string, secondary: string, mode: string, vars: array<string, string>} */
    public static function forSchool(?School $school): array
    {
        $primary = self::isHex($school?->theme_primary) ? strtoupper($school->theme_primary) : self::DEFAULT_PRIMARY;
        $secondary = self::isHex($school?->theme_secondary) ? strtoupper($school->theme_secondary) : self::DEFAULT_SECONDARY;
        $mode = in_array($school?->theme_mode, self::MODES, true) ? $school->theme_mode : 'user';

        return ['primary' => $primary, 'secondary' => $secondary, 'mode' => $mode, 'vars' => self::vars($primary, $secondary)];
    }

    /** CSS custom properties as "R G B" triplets, e.g. ['--c-brand-700' => '20 54 40', ...]. */
    public static function vars(string $primary, string $secondary): array
    {
        $vars = [];
        foreach (self::brandScale($primary) as $step => $hex) {
            $vars["--c-brand-$step"] = self::triplet($hex);
        }
        foreach (self::goldScale($secondary) as $step => $hex) {
            $vars["--c-gold-$step"] = self::triplet($hex);
        }

        return $vars;
    }

    /** One inline `:root{...}` rule for the page head, so the first paint already has the school's colours. */
    public static function css(array $vars): string
    {
        $body = '';
        foreach ($vars as $name => $value) {
            $body .= $name.':'.$value.';';
        }

        return ':root{'.$body.'}';
    }

    /** @return array<int, string> */
    public static function brandScale(string $hex): array
    {
        if (strtoupper($hex) === self::DEFAULT_PRIMARY) {
            return self::DEFAULT_BRAND;
        }
        [$h, $s, $l] = self::toHsl($hex);
        // the shade buttons use must carry white text
        while ($l > 4 && self::contrastWithWhite(self::fromHsl($h, $s, $l)) < 4.5) {
            $l -= 1;
        }
        $towardsWhite = [600 => 0.12, 500 => 0.25, 400 => 0.42, 300 => 0.58, 200 => 0.75, 100 => 0.89, 50 => 0.96];
        $scale = [700 => self::fromHsl($h, $s, $l), 800 => self::fromHsl($h, $s, $l * 0.75), 900 => self::fromHsl($h, $s, $l * 0.55)];
        foreach ($towardsWhite as $step => $f) {
            $scale[$step] = self::fromHsl($h, $s * (1 - 0.35 * $f), $l + (97 - $l) * $f);
        }
        ksort($scale);

        return $scale;
    }

    /** @return array<int, string> */
    public static function goldScale(string $hex): array
    {
        if (strtoupper($hex) === self::DEFAULT_SECONDARY) {
            return self::DEFAULT_GOLD;
        }
        [$h, $s, $l] = self::toHsl($hex);
        $towardsWhite = [400 => 0.18, 300 => 0.35, 200 => 0.6, 100 => 0.8, 50 => 0.92];
        $scale = [500 => self::fromHsl($h, $s, $l)];
        foreach ($towardsWhite as $step => $f) {
            $scale[$step] = self::fromHsl($h, $s * (1 - 0.3 * $f), $l + (97 - $l) * $f);
        }
        // 600 is secondary-coloured TEXT on white: darken it until it is readable
        $l600 = $l * 0.78;
        while ($l600 > 4 && self::contrastWithWhite(self::fromHsl($h, $s, $l600)) < 4.5) {
            $l600 -= 1;
        }
        $scale[600] = self::fromHsl($h, $s, $l600);
        $scale[700] = self::fromHsl($h, $s, min($l * 0.62, $l600 * 0.85));
        ksort($scale);

        return $scale;
    }

    public static function contrastWithWhite(string $hex): float
    {
        return 1.05 / (self::luminance($hex) + 0.05);
    }

    private static function luminance(string $hex): float
    {
        [$r, $g, $b] = self::rgb($hex);
        $lin = fn ($c) => ($c /= 255) <= 0.03928 ? $c / 12.92 : (($c + 0.055) / 1.055) ** 2.4;

        return 0.2126 * $lin($r) + 0.7152 * $lin($g) + 0.0722 * $lin($b);
    }

    /** @return array{int, int, int} */
    private static function rgb(string $hex): array
    {
        $hex = ltrim($hex, '#');

        return [hexdec(substr($hex, 0, 2)), hexdec(substr($hex, 2, 2)), hexdec(substr($hex, 4, 2))];
    }

    private static function triplet(string $hex): string
    {
        return implode(' ', self::rgb($hex));
    }

    /** @return array{float, float, float} hue 0-360, saturation and lightness 0-100 */
    private static function toHsl(string $hex): array
    {
        [$r, $g, $b] = array_map(fn ($c) => $c / 255, self::rgb($hex));
        $max = max($r, $g, $b);
        $min = min($r, $g, $b);
        $l = ($max + $min) / 2;
        if ($max === $min) {
            return [0.0, 0.0, $l * 100];
        }
        $d = $max - $min;
        $s = $l > 0.5 ? $d / (2 - $max - $min) : $d / ($max + $min);
        $h = match ($max) {
            $r => ($g - $b) / $d + ($g < $b ? 6 : 0),
            $g => ($b - $r) / $d + 2,
            default => ($r - $g) / $d + 4,
        };

        return [$h * 60, $s * 100, $l * 100];
    }

    private static function fromHsl(float $h, float $s, float $l): string
    {
        $s = max(0, min(100, $s)) / 100;
        $l = max(0, min(100, $l)) / 100;
        $c = (1 - abs(2 * $l - 1)) * $s;
        $x = $c * (1 - abs(fmod($h / 60, 2) - 1));
        $m = $l - $c / 2;
        [$r, $g, $b] = match (true) {
            $h < 60 => [$c, $x, 0],
            $h < 120 => [$x, $c, 0],
            $h < 180 => [0, $c, $x],
            $h < 240 => [0, $x, $c],
            $h < 300 => [$x, 0, $c],
            default => [$c, 0, $x],
        };

        return sprintf('#%02X%02X%02X', (int) round(($r + $m) * 255), (int) round(($g + $m) * 255), (int) round(($b + $m) * 255));
    }
}
