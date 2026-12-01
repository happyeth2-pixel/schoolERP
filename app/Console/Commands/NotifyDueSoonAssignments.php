<?php

namespace App\Console\Commands;

use App\Models\Assignment;
use App\Support\SchoolCalendar;
use Illuminate\Console\Command;

/**
 * "Assignment deadline approaching" (the brief's own notification example, section 10): once a day, tell the
 * guardians of every PUBLISHED assignment due tomorrow -- a draft is never due to anyone, and a reminder is
 * never repeated (due_soon_notified_at stays null until it actually succeeds, so a missed run never skips one,
 * same shape as NotifyDueAnnouncements).
 */
class NotifyDueSoonAssignments extends Command
{
    protected $signature = 'assignments:notify-due-soon';

    protected $description = "Notify guardians of every published assignment due tomorrow, once";

    public function handle(): int
    {
        $tomorrow = SchoolCalendar::today()->addDay()->toDateString();

        $due = Assignment::published()->whereNull('due_soon_notified_at')->whereDate('due_date', $tomorrow)->get();

        // Assignment::notifyDueSoon() already notifies before marking due_soon_notified_at, so a failure
        // here is never silently lost as "sent." Unlike overdue contracts/loans/invoices, a missed "due
        // tomorrow" reminder has nothing to retry into (tomorrow it would no longer be due tomorrow) --
        // the try/catch's real job here is making sure one bad assignment never blocks every OTHER
        // assignment due tomorrow in this same run.
        $failures = 0;
        foreach ($due as $assignment) {
            try {
                $assignment->notifyDueSoon();
            } catch (\Throwable $e) {
                $failures++;
                report($e);
                $this->error("Failed to notify guardians for assignment #{$assignment->id}: {$e->getMessage()}");
            }
        }

        $this->info('Notified guardians of '.($due->count() - $failures).' assignment(s) due tomorrow.');

        return $failures === 0 ? self::SUCCESS : self::FAILURE;
    }
}
