<?php

namespace App\Notifications;

use App\Models\Section;
use App\Support\Localization\NotificationLocale;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

/** In-app only, to a section's own class teacher, sent when an owner/branch admin taps "Notify
 * Teachers" on the executive dashboard because that section has no attendance marked yet today --
 * see DashboardController::notifyAttendance(). Not scheduled/automatic and not guarded by a
 * "don't spam" timestamp column the way InvoiceOverdue/LoanOverdue are: it's a deliberate one-off
 * nudge a person chose to send, not a recurring system alert, so sending it twice in a day (if asked
 * twice) is the owner's own call, not a bug. */
class AttendanceReminderRequested extends Notification
{
    use Queueable;

    public function __construct(
        public Section $section,
    ) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        $locale = NotificationLocale::for($notifiable);
        $label = trim(($this->section->grade?->name ?? '').' '.$this->section->name);

        return [
            'title' => __('notifications.attendance_reminder.title', [], $locale),
            'body' => __('notifications.attendance_reminder.body', ['section' => $label], $locale),
            'section_id' => $this->section->id,
        ];
    }
}
