import DateText from '@/Components/DateText';
import { GlassBackLink, GlassCard, GlassPage } from '@/Components/glass';
import { BackLink, Card, EmptyState, Page, StatusBadge } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { BookOpenIcon } from '@heroicons/react/24/outline';
import { usePage } from '@inertiajs/react';
import { useTranslation } from 'react-i18next';

// Any staff account's OWN library history -- no permission needed, the same self-service shape as My
// Leave/My Performance/My Payslips/My Timetable. Students have no login, so this is staff-only.
export default function Mine({ loans }) {
    const { t } = useTranslation();
    const { auth } = usePage().props;
    const plain = auth.role === 'parent' || auth.role === 'teacher';
    const PageC = plain ? Page : GlassPage;
    const CardC = plain ? Card : GlassCard;
    const BackLinkC = plain ? BackLink : GlassBackLink;

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('library.my_title')}</h2>}>
            <PageC title={t('library.my_title')} description={t('library.my_desc')} width="default" back={<BackLinkC big={auth.role === 'teacher'} href={route('dashboard')}>{t('common.back')}</BackLinkC>}>
                {loans.length === 0 ? (
                    <CardC><EmptyState icon={BookOpenIcon} title={t('library.my_none_title')}>{t('library.my_none_body')}</EmptyState></CardC>
                ) : (
                    <div className="space-y-3">
                        {loans.map((l) => (
                            <CardC key={l.id} data-testid="my-loan-row">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <p className="text-base font-semibold text-stone-900 dark:text-stone-100">{l.book_title}</p>
                                        <p className="text-sm text-stone-600 dark:text-stone-400">
                                            {l.returned_at ? t('library.my_returned_label') : t('library.my_due_label')} <DateText value={l.returned_at ?? l.due_date} />
                                        </p>
                                        {l.fine_amount && (
                                            <p className="text-sm text-stone-700 dark:text-stone-300">
                                                {l.fine_resolved ? t('library.my_fine_resolved', { amount: l.fine_amount }) : t('library.my_fine_owed', { amount: l.fine_amount })}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {l.overdue && <StatusBadge tone="danger" label={t('library.overdue_badge')} />}
                                        <StatusBadge tone={l.status === 'active' ? 'info' : l.status === 'returned' ? 'success' : 'warning'} label={t(`library.status_${l.status === 'active' ? 'on_loan' : l.status}`)} />
                                    </div>
                                </div>
                            </CardC>
                        ))}
                    </div>
                )}
            </PageC>
        </AuthenticatedLayout>
    );
}
