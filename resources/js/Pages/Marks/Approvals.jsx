import { Alert, BackLink, Button, Card, EmptyState, Field, FlashMessages, Input, Page, StatusBadge, useConfirm } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { ClipboardDocumentCheckIcon } from '@heroicons/react/24/outline';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const STATUS_TONE = { submitted: 'warning', approved: 'info', published: 'success' };

// Reopening published results is the one step here that changes what parents already saw, so it asks for a
// reason (stored in the audit trail by MarkBatchController) before the button even turns on.
function ReopenForm({ batch, onDone }) {
    const { t } = useTranslation();
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = (e) => {
        e.preventDefault();
        setBusy(true);
        router.post(route('mark-batches.reopen', batch.id), { reason }, { preserveScroll: true, onSuccess: onDone, onFinish: () => setBusy(false) });
    };

    return (
        <form onSubmit={submit} className="mt-4 space-y-3 border-t border-stone-200 pt-4 dark:border-stone-700">
            <Field id={`reopen_${batch.id}`} label={t('mappr.reopen_reason')} hint={t('mappr.reopen_hint')}>
                <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus maxLength={500} />
            </Field>
            <div className="flex flex-wrap gap-3">
                <Button type="submit" variant="danger" disabled={!reason.trim()} busy={busy}>{t('mappr.reopen_confirm')}</Button>
                <Button type="button" variant="secondary" onClick={onDone}>{t('mappr.cancel')}</Button>
            </div>
        </form>
    );
}

// Principal's queue of marks teachers have handed in: approve or send back, then publish to parents.
// Every action is a full-size button (the old text links were too small to hit on a phone), and the two
// that are hard to take back -- send back and publish -- ask first. Permissions are unchanged: canApprove
// and canPublish come from the server, which re-checks them on every POST anyway.
export default function Approvals({ batches, canApprove, canPublish }) {
    const { t } = useTranslation();
    const { auth, errors } = usePage().props;
    const [reopeningId, setReopeningId] = useState(null);
    const [ask, confirmDialog] = useConfirm();

    const act = (name, id) => router.post(route(name, id), {}, { preserveScroll: true });

    const sendBack = async (id) => {
        if (await ask({ title: t('confirm.marks_return_batch'), confirmLabel: t('mappr.send_back'), tone: 'danger' })) {
            act('mark-batches.send-back', id);
        }
    };

    const publish = async (id) => {
        if (await ask({ title: t('mappr.publish_title'), body: <p>{t('mappr.publish_body')}</p>, confirmLabel: t('mappr.publish'), tone: 'info' })) {
            act('mark-batches.publish', id);
        }
    };

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('mappr.title')}</h2>}>
            <Head title={t('mappr.title')} />
            <Page
                title={t('mappr.title')}
                description={t('mappr.desc')}
                back={<BackLink big={auth.role === 'teacher'} href={route('marks.index')}>{t('common.back')}</BackLink>}
            >
                <div className="mb-4"><FlashMessages /></div>
                {errors?.publish && <Alert tone="danger" className="mb-4">{errors.publish}</Alert>}

                {batches.length === 0 ? (
                    <Card><EmptyState icon={ClipboardDocumentCheckIcon} title={t('mappr.empty_title')} description={t('mappr.empty_desc')} /></Card>
                ) : (
                    <ul className="space-y-3">
                        {batches.map((b) => (
                            <li key={b.id}>
                                <Card data-testid="approval-batch">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-lg font-semibold text-stone-900 dark:text-stone-100">{b.subject} · {b.section}</p>
                                            <p className="text-base text-stone-600 dark:text-stone-400">{b.exam}</p>
                                            <p className="text-sm text-stone-500 dark:text-stone-400">{t('mappr.teacher', { name: b.teacher })}</p>
                                        </div>
                                        <StatusBadge tone={STATUS_TONE[b.status] ?? 'neutral'} label={t(`marks.state_${b.status}`, b.status)} />
                                    </div>

                                    {canPublish && b.status === 'approved' && !b.weights_ok && (
                                        <Alert tone="warning" className="mt-3">{t('mappr.weights_bad', { total: b.weights_total })}</Alert>
                                    )}

                                    <div className="mt-4 flex flex-wrap gap-3">
                                        <Button as={Link} href={route('mark-batches.view', b.id)} variant="secondary" size="md">{t('marks.view_link')}</Button>
                                        {canApprove && b.status === 'submitted' && (
                                            <Button size="md" onClick={() => act('mark-batches.approve', b.id)}>{t('mappr.approve')}</Button>
                                        )}
                                        {canPublish && b.status === 'approved' && b.weights_ok && (
                                            <Button size="md" onClick={() => publish(b.id)}>{t('mappr.publish')}</Button>
                                        )}
                                        {canApprove && (b.status === 'submitted' || b.status === 'approved') && (
                                            <Button size="md" variant="quiet" onClick={() => sendBack(b.id)}>{t('mappr.send_back')}</Button>
                                        )}
                                        {canPublish && b.status === 'published' && reopeningId !== b.id && (
                                            <Button size="md" variant="quiet" onClick={() => setReopeningId(b.id)}>{t('mappr.reopen')}</Button>
                                        )}
                                    </div>

                                    {reopeningId === b.id && <ReopenForm batch={b} onDone={() => setReopeningId(null)} />}
                                </Card>
                            </li>
                        ))}
                    </ul>
                )}
            </Page>
            {confirmDialog}
        </AuthenticatedLayout>
    );
}
