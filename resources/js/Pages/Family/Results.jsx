import { ChildSwitcher } from '@/Components/ParentParts';
import PercentBars from '@/Components/charts/PercentBars';
import { BackLink, Card, EmptyState, Page } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { AcademicCapIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { router } from '@inertiajs/react';
import { useTranslation } from 'react-i18next';

// A child's published exam scores, as they land through the term -- never waiting for the full report
// card, and never an unpublished/draft mark. Every term they have ever been enrolled in, newest first.

export default function Results({ children, student, terms }) {
    const { t } = useTranslation();
    const go = (params) => router.get(route('family.results'), params, { preserveScroll: true });
    const title = t('results.page_title');

    // One bar per exam, oldest first: the average of that exam's subject percentages.
    const examBars = [...terms].reverse().flatMap((term) => {
        const byExam = new Map();
        term.exams.forEach((e) => {
            if (e.percentage === null || e.percentage === undefined) return;
            const list = byExam.get(e.exam_name) ?? [];
            list.push(Number(e.percentage));
            byExam.set(e.exam_name, list);
        });
        return [...byExam.entries()].map(([exam, list]) => ({
            key: `${term.year_name}-${term.term_name}-${exam}`,
            short: exam.length > 10 ? `${exam.slice(0, 9)}…` : exam,
            label: `${exam} · ${term.term_name}`,
            value: Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10,
            note: t('charts.subjects_count', { count: list.length }),
        }));
    });

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{title}</h2>}>
            <Page title={title} width="default" back={<BackLink big href={route('dashboard')}>{t('parent.back_home')}</BackLink>}>
                {children.length === 0 && (
                    <Card><EmptyState icon={UserGroupIcon} title={t('parent.no_child_title')}>{t('parent.no_child_body')}</EmptyState></Card>
                )}

                {children.length > 0 && <ChildSwitcher children={children} value={student?.id} onChange={(id) => go({ student: id })} />}

                {student && (
                    terms.length === 0 ? (
                        <Card><EmptyState icon={AcademicCapIcon} title={t('results.none_title')}>{t('results.none_body')}</EmptyState></Card>
                    ) : (
                        <div className="space-y-4">
                            {examBars.length >= 2 && (
                                <Card as="section" aria-label={t('charts.results_by_exam')} data-testid="results-chart-card">
                                    <p className="text-lg font-bold text-stone-900 dark:text-stone-100">{t('charts.results_by_exam')}</p>
                                    <p className="mb-3 text-sm text-stone-600 dark:text-stone-400">{t('charts.results_by_exam_desc')}</p>
                                    <PercentBars testId="results-chart" ariaLabel={t('charts.results_by_exam')} items={examBars.slice(-10)} />
                                </Card>
                            )}
                            {terms.map((term) => (
                                <Card key={`${term.year_name}-${term.term_name}`} data-testid="results-term">
                                    <p className="text-lg font-bold text-stone-900 dark:text-stone-100">{term.term_name} &middot; {term.year_name}</p>
                                    <ul className="mt-3 divide-y divide-stone-200 dark:divide-stone-700">
                                        {term.exams.map((e, i) => (
                                            <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid="results-exam-row">
                                                <div>
                                                    <p className="text-base font-semibold text-stone-900 dark:text-stone-100">{e.subject}</p>
                                                    <p className="text-sm text-stone-600 dark:text-stone-400">{e.exam_name}</p>
                                                </div>
                                                <p className="text-xl font-bold text-stone-900 dark:text-stone-100">
                                                    {e.score === null ? t('results.not_entered') : `${e.score} / ${e.max_score}`}
                                                    {e.percentage !== null && <span className="ml-2 text-base font-semibold text-brand-600 dark:text-brand-400">{e.percentage}%</span>}
                                                </p>
                                            </li>
                                        ))}
                                    </ul>
                                </Card>
                            ))}
                        </div>
                    )
                )}
            </Page>
        </AuthenticatedLayout>
    );
}
