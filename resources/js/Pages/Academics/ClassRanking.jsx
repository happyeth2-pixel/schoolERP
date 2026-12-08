import { BackLink, Button, Card, CheckRow, EmptyState, Page, StatusBadge } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { ArchiveBoxIcon, DocumentArrowDownIcon, IdentificationIcon, TrophyIcon } from '@heroicons/react/24/outline';
import { Head, Link, useForm } from '@inertiajs/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

// The homeroom teacher's and the principal's shared screen: pick which subjects count toward this class's
// ranking, then see exactly who is complete (ranked, with an average) and who isn't yet, and why -- the
// same ReportCardCalculator rules every individual report card already uses, just all of the class at once.
export default function ClassRanking({ section, roster, requiredSubjects, allSubjects, canManageRequiredSubjects, canExport, exams, classCodesUrl, backUrl }) {
    const { t } = useTranslation();
    const [editingSubjects, setEditingSubjects] = useState(false);
    // '' means the overall, every-exam-combined ranking (the export's original behaviour); picking one
    // exam switches the download to that exam's own raw scores across every subject instead.
    const [examId, setExamId] = useState('');
    const exportHref = examId ? `${route('sections.ranking.export', section.id)}?exam_id=${examId}` : route('sections.ranking.export', section.id);
    const { data, setData, post, processing } = useForm({
        subject_ids: requiredSubjects.map((s) => s.id),
    });

    const toggle = (id, checked) => {
        setData('subject_ids', checked ? [...data.subject_ids, id] : data.subject_ids.filter((x) => x !== id));
    };

    const save = () => {
        post(route('sections.required-subjects', section.id), {
            preserveScroll: true,
            onSuccess: () => setEditingSubjects(false),
        });
    };

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('rank.title', { name: section.name })}</h2>}>
            <Head title={t('rank.title', { name: section.name })} />
            <Page
                title={t('rank.title', { name: section.name })}
                description={`${section.academic_year}${section.class_teacher ? ` · ${t('struct.class_teacher', { name: section.class_teacher })}` : ''}`}
                back={<BackLink href={backUrl}>{backUrl === route('dashboard') ? t('rank.back_home') : t('rank.back_classes')}</BackLink>}
                actions={(
                    <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" as={Link} href={classCodesUrl} icon={IdentificationIcon}>{t('rank.codes')}</Button>
                        {canExport && (
                            <>
                                <select
                                    value={examId}
                                    onChange={(e) => setExamId(e.target.value)}
                                    aria-label={t('rank.which_exam')}
                                    className="h-10 rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-700 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200"
                                >
                                    <option value="">{t('rank.all_exams')}</option>
                                    {exams.map((exam) => (
                                        <option key={exam.id} value={exam.id}>{exam.name} only</option>
                                    ))}
                                </select>
                                <Button variant="secondary" as="a" href={exportHref} icon={DocumentArrowDownIcon}>{t('rank.export')}</Button>
                            </>
                        )}
                    </div>
                )}
            >
                <Card>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                        <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('rank.required_title')}</h3>
                        {canManageRequiredSubjects && !editingSubjects && (
                            <Button size="md" variant="secondary" onClick={() => setEditingSubjects(true)}>
                                {requiredSubjects.length ? t('rank.change_subjects') : t('rank.set_subjects')}
                            </Button>
                        )}
                    </div>

                    {!editingSubjects && (
                        requiredSubjects.length > 0 ? (
                            <p className="text-base text-stone-700 dark:text-stone-300">
                                {t('rank.ranked_against')} <strong>{requiredSubjects.map((s) => s.name).join(', ')}</strong>.
                            </p>
                        ) : (
                            <p className="text-base text-amber-800 dark:text-amber-300">
                                {t('rank.none_picked')}
                            </p>
                        )
                    )}

                    {editingSubjects && (
                        <div className="space-y-4">
                            <p className="text-base text-stone-700 dark:text-stone-300">
                                {t('rank.pick_hint')}
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {allSubjects.map((subj) => (
                                    <CheckRow
                                        key={subj.id}
                                        label={subj.name}
                                        checked={data.subject_ids.includes(subj.id)}
                                        onChange={(checked) => toggle(subj.id, checked)}
                                    />
                                ))}
                            </div>
                            <div className="flex gap-3">
                                <Button busy={processing} onClick={save}>{t('rank.save_subjects')}</Button>
                                <Button variant="secondary" onClick={() => setEditingSubjects(false)}>{t('rank.cancel')}</Button>
                            </div>
                        </div>
                    )}
                </Card>

                <Card className="mt-6">
                    <div className="mb-4 flex flex-wrap items-center gap-3">
                        <TrophyIcon className="h-6 w-6 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                        <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('rank.class_list')}</h3>
                        <StatusBadge tone="success" label={t('rank.ranked_count', { count: roster.complete_count })} />
                        {roster.incomplete_count > 0 && <StatusBadge tone="warning" label={t('rank.unranked_count', { count: roster.incomplete_count })} />}
                    </div>

                    {roster.students.length === 0 ? (
                        <EmptyState icon={ArchiveBoxIcon} title={t('rank.empty')} />
                    ) : (
                        <ul className="divide-y divide-stone-200 dark:divide-stone-700">
                            {roster.students.map((s) => (
                                <li key={s.enrollment_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                    <div className="min-w-0">
                                        <p className="flex items-center gap-2 text-base font-semibold text-stone-900 dark:text-stone-100">
                                            {s.complete && <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">{s.rank}</span>}
                                            {s.name}
                                        </p>
                                        <p className="text-sm text-stone-500 dark:text-stone-400">{s.student_id_number}</p>
                                        {!s.complete && s.problems.length > 0 && (
                                            <ul className="mt-1 list-disc pl-5 text-sm text-amber-800 dark:text-amber-300">
                                                {s.problems.map((p, i) => <li key={i}>{p}</li>)}
                                            </ul>
                                        )}
                                    </div>
                                    <div className="text-right">
                                        {s.complete ? (
                                            <>
                                                <p className="text-xl font-bold text-stone-900 dark:text-stone-100">{s.overall_average}%</p>
                                                <StatusBadge tone="success" label={t('rank.ranked')} />
                                            </>
                                        ) : (
                                            <StatusBadge tone="warning" label={t('rank.not_ranked')} />
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </Page>
        </AuthenticatedLayout>
    );
}
