import { ActionTile, Alert, Card, EmptyState } from '@/Components/ui';
import {
    AcademicCapIcon,
    BanknotesIcon,
    ChatBubbleOvalLeftEllipsisIcon,
    BookOpenIcon,
    CalendarDaysIcon,
    CalendarIcon,
    ClipboardDocumentCheckIcon,
    ClockIcon,
    PencilIcon,
    QuestionMarkCircleIcon,
    StarIcon,
    UserGroupIcon,
} from '@heroicons/react/24/outline';
import { greetingKey } from '@/greeting';
import PercentTrend from '@/Components/charts/PercentTrend';
import { dayLong, dayShort } from '@/Components/charts/chartLabels';
import { usePage } from '@inertiajs/react';
import { useTranslation } from 'react-i18next';

// A teacher's home: giant buttons, nothing else -- same reasoning as a parent's redesign (near-universally
// phone-only, many never having used a PC before). The classes they teach are shown plainly up top (their
// own roster, non-interactive, same shape as a parent's child roster); every action is listed flat below,
// nothing tucked behind a second "more" page. Attendance stays the one case with its own card per
// homeroom, since each needs its own live status, not just a static label.

const ATTENDANCE_LABEL_KEY = { none: 'attendance.home_take', partial: 'attendance.home_continue', complete: 'attendance.home_review', empty: 'attendance.home_take' };

export default function TeacherHome({ stats }) {
    const { t } = useTranslation();
    const { auth, today, chatUnread = 0, locale } = usePage().props;
    const calendar = auth.school?.calendar_preference ?? 'both';
    // the teacher's own page heading: a plain greeting by name, on the school's clock (see greeting.js)
    const greeting = <h1 className="font-display text-2xl font-bold text-brand-700 dark:text-stone-100 sm:text-3xl" data-testid="greeting">{t(greetingKey(today?.hour ?? 12), { name: auth.user.name })}</h1>;
    const has = (p) => (auth.permissions ?? []).includes(p);
    const homerooms = stats.homerooms ?? [];
    // teaching_assignments includes a teacher's OWN homerooms too (it's every subject they teach
    // anywhere) -- excluded here so a homeroom never appears twice in the roster, once as "Homeroom"
    // and again as "— Math".
    const homeroomLabels = new Set(homerooms.map((h) => h.label));
    const subjectClasses = (stats.teaching_assignments ?? []).filter((a) => !homeroomLabels.has(a.section));

    if (homerooms.length === 0 && subjectClasses.length === 0) {
        return (
            <div className="space-y-6" data-testid="teacher-home">
                {greeting}
                <Card data-testid="no-homeroom"><EmptyState icon={UserGroupIcon} title={t('attendance.no_class_title')}>{t('attendance.no_class_body')}</EmptyState></Card>
            </div>
        );
    }

    return (
        <div className="space-y-6" data-testid="teacher-home">
                {greeting}
            <ul className="flex flex-wrap gap-3" data-testid="class-roster">
                {homerooms.map((h) => (
                    <li key={`h-${h.id}`} data-testid="roster-homeroom" className="flex items-center gap-2 rounded-xl border-2 border-stone-300 bg-white px-4 py-2.5 dark:border-stone-600 dark:bg-stone-800">
                        <span className="block text-base font-bold leading-tight text-stone-900 dark:text-stone-100">{h.label}</span>
                        <span className="block text-sm font-semibold leading-tight text-brand-700 dark:text-brand-400">{t('dashboard.my_homeroom')}</span>
                    </li>
                ))}
                {subjectClasses.map((a, i) => (
                    <li key={`a-${i}`} data-testid="roster-subject" className="flex items-center gap-2 rounded-xl border-2 border-stone-300 bg-white px-4 py-2.5 dark:border-stone-600 dark:bg-stone-800">
                        <span className="block text-base font-bold leading-tight text-stone-900 dark:text-stone-100">{a.section}</span>
                        <span className="block text-sm font-semibold leading-tight text-brand-700 dark:text-brand-400">{a.subject}</span>
                    </li>
                ))}
            </ul>

            <div className="grid gap-4 sm:grid-cols-2">
                {has('mark-attendance') && homerooms.filter((h) => h.roster_count > 0).map((h) => (
                    <ActionTile
                        key={`att-${h.id}`}
                        data-testid="take-attendance"
                        data-status={h.attendance_status}
                        icon={ClipboardDocumentCheckIcon}
                        title={`${t(ATTENDANCE_LABEL_KEY[h.attendance_status])} — ${h.label}`}
                        href={route('attendance.show', h.id)}
                    />
                ))}
                {has('mark-attendance') && (
                    <ActionTile icon={ClockIcon} title={t('nav.period_attendance')} href={route('period-attendance.index')} />
                )}
                {homerooms.map((h) => (
                    <ActionTile
                        key={`rank-${h.id}`}
                        icon={AcademicCapIcon}
                        title={`${t('nav.class_ranking', 'Class Ranking')} — ${h.label}`}
                        href={route('sections.ranking', h.id)}
                    />
                ))}
                {has('enter-marks') && (
                    <ActionTile icon={PencilIcon} title={t('nav.enter_marks')} href={route('marks.index')} />
                )}
                <ActionTile icon={BookOpenIcon} title={t('nav.assignments')} href={route('assignments.index')} />
                <ActionTile icon={CalendarDaysIcon} title={t('nav.my_timetable')} href={route('timetable.mine')} />
                <ActionTile icon={AcademicCapIcon} title={t('nav.my_after_school')} href={route('optional-services.mine')} />
                <ActionTile
                    icon={ChatBubbleOvalLeftEllipsisIcon}
                    title={t('menu.chat', 'Chat')}
                    href={route('chat.index')}
                    badge={chatUnread > 0 ? { text: String(chatUnread), tone: 'danger' } : undefined}
                />
                <ActionTile icon={CalendarIcon} title={t('nav.calendar')} href={route('calendar.index')} />
                {(has('leave-request') || has('leave-approve')) && (
                    <ActionTile icon={CalendarDaysIcon} title={t('nav.my_leave')} href={route('leave-requests.mine')} />
                )}
                <ActionTile icon={StarIcon} title={t('nav.my_performance')} href={route('performance-reviews.mine')} />
                <ActionTile icon={BanknotesIcon} title={t('nav.my_payslips')} href={route('payslips.mine')} />
                <ActionTile icon={BookOpenIcon} title={t('nav.my_library_loans')} href={route('library.mine')} />
                <ActionTile icon={QuestionMarkCircleIcon} title={t('nav.help')} href={route('help.index')} />
            </div>

            {homerooms.filter((h) => (h.trend ?? []).length >= 2).map((h) => (
                <Card key={`trend-${h.id}`} as="section" aria-label={`${t('charts.att_two_weeks')} — ${h.label}`} data-testid="class-trend-card">
                    <p className="text-lg font-bold text-stone-900 dark:text-stone-100">{t('charts.att_two_weeks')} — {h.label}</p>
                    <p className="mb-3 text-sm text-stone-600 dark:text-stone-400">{t('charts.att_two_weeks_desc')}</p>
                    <PercentTrend
                        testId="class-trend"
                        ariaLabel={`${t('charts.att_two_weeks')} — ${h.label}`}
                        points={h.trend.map((d) => ({ key: d.date, short: dayShort(d.date, calendar), label: dayLong(d.date, calendar, locale), value: d.rate, note: t('charts.marks_count', { count: d.marked }) }))}
                    />
                </Card>
            ))}

            {subjectClasses.length > 0 && (
                <div data-testid="taught-only-note">
                    <Alert tone="info">{t('attendance.taught_only', { classes: subjectClasses.map((a) => a.section).join(', ') })}</Alert>
                </div>
            )}
        </div>
    );
}
