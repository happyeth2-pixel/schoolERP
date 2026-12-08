import { Alert, BackLink, Button, Card, Page, SuccessPanel, usePdfPreview } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { PrinterIcon } from '@heroicons/react/24/outline';
import { Link } from '@inertiajs/react';
import { useTranslation } from 'react-i18next';

const money = (n) => Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// What StudentPaymentController::store() made: one payment (and one receipt) per bill the lump sum
// actually reached. Printing each one separately, rather than inventing a combined receipt format,
// keeps every individual bill's own paper trail exactly the same shape payments.receipt already produces.
export default function BulkReceipt({ student, amount, applied, leftover, payments, deskUrl }) {
    const { t } = useTranslation();
    const [openReceipt, receiptModal] = usePdfPreview();

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('bulkpay.done_title')}</h2>}>
            <Page title={t('bulkpay.done_title')} width="default" back={<BackLink href={deskUrl}>{t('bulkpay.back', { name: student.name })}</BackLink>}>
                <SuccessPanel
                    title={t('bulkpay.done_title')}
                    details={
                        <div className="space-y-4">
                            <ul className="space-y-1 rounded-xl bg-white/70 p-4 text-base text-emerald-950 dark:bg-stone-900/40 dark:text-emerald-50">
                                <li>{t('bulkpay.done_applied', { amount: money(applied), count: payments.length })}</li>
                                {leftover > 0 && <li>{t('bulkpay.done_leftover', { amount: money(leftover) })}</li>}
                            </ul>
                        </div>
                    }
                    actions={<Button as={Link} href={deskUrl} fullWidth>{t('bulkpay.back', { name: student.name })}</Button>}
                >
                    {t('bulkpay.done_body', { amount: money(amount), name: student.name })}
                </SuccessPanel>

                <Card className="mt-6">
                    <p className="mb-3 text-lg font-semibold text-stone-900 dark:text-stone-100">{t('bulkpay.receipts')}</p>
                    <ul className="divide-y divide-stone-200 dark:divide-stone-700">
                        {payments.map((p) => (
                            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                <div>
                                    <p className="font-semibold text-stone-900 dark:text-stone-100">{p.period} ({p.invoice_number})</p>
                                    <p className="text-sm text-stone-600 dark:text-stone-400">{t('bulkpay.receipt_line', { number: p.receipt_number, amount: money(p.amount) })}</p>
                                </div>
                                <Button variant="secondary" size="md" icon={PrinterIcon} onClick={() => openReceipt({ url: p.receipt_url, title: t('bulkpay.receipt_title', { number: p.receipt_number }), filename: `receipt-${p.receipt_number}.pdf` })}>{t('bulkpay.print')}</Button>
                            </li>
                        ))}
                    </ul>
                </Card>

                {leftover > 0 && (
                    <Alert tone="info" title={t('bulkpay.leftover_title')} className="mt-6">
                        {t('bulkpay.leftover_body', { amount: money(leftover) })}
                    </Alert>
                )}
            </Page>
            {receiptModal}
        </AuthenticatedLayout>
    );
}
