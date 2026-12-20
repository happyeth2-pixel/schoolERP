<?php

namespace App\Support;

use App\Models\AttendanceRecord;
use Illuminate\Database\Eloquent\Builder;

/**
 * Attendance over time for the charts (office overview, teacher home, parent attendance page).
 * Same formula as everywhere else: present + late, out of every recorded mark. Days or months with
 * no marks at all are left out rather than drawn as 0% -- "nobody took attendance" is not "everyone
 * was absent".
 */
class AttendanceTrend
{
    /**
     * The last $days calendar days that have marks, oldest first: [['date' => 'Y-m-d', 'rate' => 93.5, 'marked' => 120], ...].
     *
     * @param  callable(Builder): void  $scope  narrows the records (a school's sections, one class, one child)
     */
    public static function daily(callable $scope, int $days = 14): array
    {
        $to = SchoolCalendar::today();
        $from = $to->copy()->subDays($days - 1);

        $query = AttendanceRecord::query()
            ->whereDate('date', '>=', $from->toDateString())
            ->whereDate('date', '<=', $to->toDateString());
        $scope($query);

        return self::summarise($query->get(['date', 'status']), fn ($r) => $r->date->toDateString(), 'date');
    }

    /** The last $months months that have marks, oldest first: [['month' => 'Y-m', 'rate' => .., 'marked' => ..], ...]. */
    public static function monthly(callable $scope, int $months = 12): array
    {
        $from = SchoolCalendar::today()->startOfMonth()->subMonthsNoOverflow($months - 1);

        $query = AttendanceRecord::query()->whereDate('date', '>=', $from->toDateString());
        $scope($query);

        return self::summarise($query->get(['date', 'status']), fn ($r) => $r->date->format('Y-m'), 'month');
    }

    private static function summarise($records, callable $key, string $label): array
    {
        return $records->groupBy($key)->sortKeys()->map(function ($group, $k) use ($label) {
            $present = $group->whereIn('status', ['present', 'late'])->count();

            return [$label => $k, 'rate' => round($present / $group->count() * 100, 1), 'marked' => $group->count()];
        })->values()->all();
    }
}
