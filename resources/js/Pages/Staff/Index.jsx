import Avatar from '@/Components/Avatar';
import { CredentialsModal } from '@/Components/CredentialsPanel';
import Dropdown from '@/Components/Dropdown';
import { CannotManageNote, PermissionPicker, PermissionSummary, ROLE_ORDER, TitleVersusAccess } from '@/Components/StaffParts';
import Modal from '@/Components/Modal';
import Pagination from '@/Components/Pagination';
import SearchInput from '@/Components/SearchInput';
import { GlassBackLink, GlassPagination } from '@/Components/glass';
import { Alert, BackLink, Button, EmptyState, Field, FlashMessages, Input, Page, Select, StatusBadge, useConfirm } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { ArrowDownTrayIcon, EllipsisHorizontalIcon, PlusIcon } from '@heroicons/react/24/outline';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// The staff list. Each person shows their JOB TITLE (only a label) and their SYSTEM ROLE (what decides access)
// as two clearly named things. Adding someone is the three-step wizard (Staff/Wizard); "Change" here edits the
// label, phone, whether they may sign in, and -- for branch admins -- their individual permissions.
//
// Two renders share every hook/action below: the plain stacked-card list (unchanged from before this page's
// "warm glass" redesign -- parent/teacher never actually reach this permission-gated route, but the split
// stays consistent with every other redesigned page) and the glass ledger table (every other role).

const ROLE_BADGE = {
    owner: 'border border-[var(--glass-brass)] bg-[var(--glass-active-bg)] text-white',
    branch_admin: 'bg-[#3B4F6B]/10 text-[#2F4260] dark:bg-[#8EAAD6]/20 dark:text-[#AEC2E6]',
    teacher: 'bg-[var(--glass-brass-tint)] text-[var(--glass-brass-text)]',
    accountant: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
    auditor: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
};

function monogram(name) {
    const parts = name.trim().split(/\s+/);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
}

function ViewStaffPanel({ staff, onClose }) {
    const { t } = useTranslation();

    const signIn = staff.sign_in_lock?.locked ? t('staff.sign_in_locked') : staff.sign_in_lock?.waiting ? t('staff.sign_in_paused') : t('status.active');

    return (
        <div className="space-y-6 p-6" data-testid="view-staff">
            <div>
                <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100">{staff.name}</h2>
                <p className="mt-1 text-base text-stone-600 dark:text-stone-400">{t(`staff.role_${staff.role}`)}{staff.title ? ` · ${staff.title}` : ''}</p>
            </div>
            <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-base">
                <dt className="text-stone-600 dark:text-stone-400">{t('staff.phone')}</dt>
                <dd className="text-stone-900 dark:text-stone-100">{staff.phone || '—'}</dd>
                <dt className="text-stone-600 dark:text-stone-400">{t('staff.email')}</dt>
                <dd className="text-stone-900 dark:text-stone-100">{staff.email || '—'}</dd>
                <dt className="text-stone-600 dark:text-stone-400">{t('staff.col_branch')}</dt>
                <dd className="text-stone-900 dark:text-stone-100">{staff.branch ?? t('staff.all_branches')}</dd>
                <dt className="text-stone-600 dark:text-stone-400">{t('staff.status_label')}</dt>
                <dd className="text-stone-900 dark:text-stone-100">{t(`status.${staff.status}`)}</dd>
                <dt className="text-stone-600 dark:text-stone-400">{t('staff.col_last_login')}</dt>
                <dd className="text-stone-900 dark:text-stone-100" data-testid="view-last-login">{staff.last_login_at ?? t('staff.never_signed_in')}</dd>
                <dt className="text-stone-600 dark:text-stone-400">{t('staff.pw_question')}</dt>
                <dd className="text-stone-900 dark:text-stone-100">{staff.must_change_password ? t('staff.must_change') : t('staff.col_password_ok')}</dd>
                <dt className="text-stone-600 dark:text-stone-400">{t('staff.sign_in_status')}</dt>
                <dd className="text-stone-900 dark:text-stone-100" data-testid="view-sign-in-status">{signIn}</dd>
            </dl>
            <div>
                <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('staff.r_can_do')}</h3>
                <div className="mt-2"><PermissionSummary names={staff.permissions} /></div>
            </div>
            <div className="flex justify-end">
                <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
            </div>
        </div>
    );
}

function EditStaffForm({ staff, availablePermissions, permissionGroups, tierDefaults, myPermissions, assignableRoles, branches, isOwnAccount, onDone }) {
    const { t } = useTranslation();
    const mine = new Set(myPermissions);
    const beyond = staff.permissions.filter((p) => !mine.has(p));
    const roles = ROLE_ORDER.filter((r) => assignableRoles.includes(r) || r === staff.role);
    const orgWideRole = (r) => r === 'owner' || r === 'auditor';

    const { data, setData, patch, processing, errors, clearErrors } = useForm({
        name: staff.name,
        title: staff.title ?? '',
        phone: staff.phone ?? '',
        status: staff.status,
        role: staff.role,
        branch_id: staff.branch_id ?? '',
        // Switching to a different role starts from that role's usual permissions, not whatever this
        // person happened to have before -- the server enforces this too (see StaffController::update()).
        permissions: staff.permissions.filter((p) => mine.has(p)),
    });
    const set = (k) => (v) => { clearErrors(k); setData(k, v); };
    const changeRole = (r) => {
        clearErrors('role');
        setData((d) => ({ ...d, role: r, permissions: r === 'branch_admin' ? (tierDefaults[r] ?? []).filter((p) => mine.has(p)) : [] }));
    };

    const submit = (e) => {
        e.preventDefault();
        patch(route('staff.update', staff.id), { onSuccess: onDone, preserveScroll: true });
    };

    const customises = data.role === 'branch_admin';
    const roleChanged = data.role !== staff.role;
    const effective = customises ? data.permissions : (tierDefaults[data.role] ?? []);
    const needsBranch = roles.length > 1 && !orgWideRole(data.role);

    return (
        <form onSubmit={submit} className="space-y-6 p-6" data-testid="edit-staff">
            <div>
                <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100">{t('staff.edit_title', { name: staff.name })}</h2>
                <p className="mt-1 text-base text-stone-600 dark:text-stone-400">{t(`staff.role_${staff.role}`)}{staff.email ? ` · ${staff.email}` : ''}</p>
            </div>

            <Field id="edit_name" label={t('staff.name')} error={errors.name}>
                <Input value={data.name} onChange={(e) => set('name')(e.target.value)} maxLength={255} autoComplete="off" />
            </Field>
            <Field id="edit_title" label={t('staff.title_label')} hint={t('staff.title_hint')} optional error={errors.title}>
                <Input value={data.title} onChange={(e) => set('title')(e.target.value)} maxLength={255} autoComplete="off" />
            </Field>
            <Field id="edit_phone" label={t('staff.phone')} hint={staff.can_sign_in_with_phone ? t('staff.phone_change_hint') : t('staff.phone_add_hint')} optional error={errors.phone}>
                <Input type="tel" inputMode="tel" value={data.phone} onChange={(e) => set('phone')(e.target.value)} maxLength={50} autoComplete="off" />
            </Field>

            {isOwnAccount ? (
                <Field id="edit_role" label={t('staff.col_role')} hint={t('staff.cannot_change_own_role')}>
                    <Input value={t(`staff.role_${staff.role}`)} disabled />
                </Field>
            ) : roles.length > 1 ? (
                <Field id="edit_role" label={t('staff.col_role')} hint={t('staff.role_change_hint')} error={errors.role}>
                    <Select value={data.role} onChange={(e) => changeRole(e.target.value)}>
                        {roles.map((r) => <option key={r} value={r}>{t(`staff.role_${r}`)}</option>)}
                    </Select>
                </Field>
            ) : (
                <Field id="edit_role" label={t('staff.col_role')}>
                    <Input value={t(`staff.role_${staff.role}`)} disabled />
                </Field>
            )}

            {needsBranch && (
                <Field id="edit_branch" label={t('enroll.branch_label')} error={errors.branch_id}>
                    <Select value={data.branch_id} onChange={(e) => set('branch_id')(e.target.value)}>
                        <option value="">{t('enroll.branch_placeholder')}</option>
                        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </Select>
                </Field>
            )}

            {roleChanged && <Alert tone="warning">{t('staff.role_change_warning', { role: t(`staff.role_${data.role}`) })}</Alert>}

            <TitleVersusAccess compact />

            {customises ? (
                <div className="space-y-3">
                    <div>
                        <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('staff.perm_head')}</h3>
                        <p className="text-base text-stone-600 dark:text-stone-400">{t('staff.perm_intro')}</p>
                    </div>
                    <CannotManageNote names={beyond} />
                    <PermissionPicker groups={permissionGroups} value={data.permissions} onChange={set('permissions')} myPermissions={myPermissions} defaults={tierDefaults.branch_admin} />
                </div>
            ) : (
                <div className="space-y-2" data-testid="fixed-permissions">
                    <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('staff.fixed_head', { role: t(`staff.role_${staff.role}`) })}</h3>
                    <p className="text-base text-stone-600 dark:text-stone-400">{t('staff.fixed_intro')}</p>
                    <PermissionSummary names={effective} />
                </div>
            )}

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button variant="secondary" onClick={onDone}>{t('common.cancel')}</Button>
                <Button type="submit" busy={processing}>{t('staff.save_changes')}</Button>
            </div>
        </form>
    );
}

/** The ••• action menu: every action the plain list's button row already offered, just tucked behind one
 *  frosted dropdown instead of a wall of buttons -- same handlers, same permission gates. */
function ActionsMenu({ s, me, canManage, canView, onView, onEdit, onResetPassword, onUnlock, onDisable, onReactivate, onReactivateWithReset }) {
    const { t } = useTranslation();

    return (
        <Dropdown>
            <Dropdown.Trigger>
                <button type="button" aria-label={t('staff.menu_actions')} className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--glass-ink-muted)] hover:bg-[var(--glass-hover)] hover:text-[var(--glass-ink)]">
                    <EllipsisHorizontalIcon className="h-5 w-5" />
                </button>
            </Dropdown.Trigger>
            <Dropdown.Content align="right" width="56" contentClasses="py-1 bg-[var(--glass-surface-strong)] backdrop-blur-md border border-[var(--glass-border)]">
                {canManage && <button type="button" onClick={onEdit} className="block w-full px-4 py-2.5 text-start font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">{t('staff.change')}</button>}
                {canManage && <button type="button" onClick={onResetPassword} className="block w-full px-4 py-2.5 text-start font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">{t('staff.reset_button')}</button>}
                {canManage && s.sign_in_lock?.waiting && <button type="button" onClick={onUnlock} className="block w-full px-4 py-2.5 text-start font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">{t('staff.unlock_button')}</button>}
                {canManage && s.status === 'inactive' && <button type="button" onClick={onReactivate} className="block w-full px-4 py-2.5 text-start font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">{t('staff.enable_button')}</button>}
                {canManage && s.status === 'inactive' && <button type="button" onClick={onReactivateWithReset} className="block w-full px-4 py-2.5 text-start font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">{t('staff.enable_reset_button')}</button>}
                {/* Disable is hidden for Owner accounts (never just one's own) -- an explicit safeguard against
                    accidentally locking the school out of its own top tier, beyond the self-protection the
                    server already enforces for s.id === me. */}
                {canManage && s.role !== 'owner' && s.status === 'active' && s.id !== me && (
                    <button type="button" onClick={onDisable} className="block w-full border-t border-[var(--glass-divider)] px-4 py-2.5 text-start font-['Inter',sans-serif] text-sm text-red-700 hover:bg-red-50">{t('staff.disable_button')}</button>
                )}
                {!canManage && canView && <button type="button" onClick={onView} className="block w-full px-4 py-2.5 text-start font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">{t('staff.view_button')}</button>}
            </Dropdown.Content>
        </Dropdown>
    );
}

function GlassStaffRow({ s, me, canManage, canView, onView, onEdit, onResetPassword, onUnlock, onDisable, onReactivate, onReactivateWithReset }) {
    const { t } = useTranslation();
    const badge = ROLE_BADGE[s.role] ?? 'bg-stone-100 text-stone-700 dark:bg-stone-700 dark:text-stone-200';
    const activityTone = s.status === 'inactive' ? 'bg-stone-400' : 'bg-emerald-500';

    return (
        <tr data-testid="staff-row" data-status={s.status} className={`border-t border-[var(--glass-divider)] transition-colors hover:bg-[var(--glass-surface-hover)] ${s.status === 'inactive' ? 'opacity-60' : ''}`}>
            <td className="py-3 pl-4 pr-3 sm:pl-6">
                <div className="flex items-center gap-3">
                    {s.photo_url ? (
                        <Avatar src={s.photo_url} name={s.name} size={40} fallback="initials" />
                    ) : (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--glass-ink-tint)] font-['Inter',sans-serif] text-sm font-bold text-[var(--glass-ink)]">
                            {monogram(s.name)}
                        </span>
                    )}
                    <div className="min-w-0">
                        <p className="truncate font-['Inter',sans-serif] font-bold capitalize text-[var(--glass-ink)]">{s.name}</p>
                        <p className="truncate font-['Inter',sans-serif] text-xs text-[var(--glass-ink-faint)]">{s.email || '—'}</p>
                        {s.phone ? (
                            <p className="font-['Inter',sans-serif] text-xs tabular-nums text-[var(--glass-ink-muted)]">{s.phone}</p>
                        ) : (
                            <span className="inline-flex rounded bg-[var(--glass-hover)] px-1.5 py-0.5 font-['Inter',sans-serif] text-[11px] font-medium text-[var(--glass-brass-text)]">{t('staff.email_login_only')}</span>
                        )}
                    </div>
                </div>
            </td>
            <td className="px-3 py-3">
                <span className={`inline-flex rounded-full px-2.5 py-1 font-['Inter',sans-serif] text-xs font-semibold ${badge}`} title={t('staff.r_can_do')}>
                    {t(`staff.role_${s.role}`)}
                </span>
            </td>
            <td className="px-3 py-3">
                <p className="font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)]">{s.title ?? '—'}</p>
                <span className="mt-0.5 inline-flex rounded-full bg-[var(--glass-surface-soft)] px-2 py-0.5 font-['Inter',sans-serif] text-xs text-[var(--glass-ink-muted)]">{s.branch ?? t('staff.all_branches')}</span>
            </td>
            <td className="px-3 py-3">
                <span className="flex items-center gap-1.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)]">
                    <span className={`h-2 w-2 rounded-full ${activityTone}`} aria-hidden="true" />
                    {s.status === 'inactive' ? t('staff.disabled_badge') : t('status.active')}
                </span>
                <p className={`mt-0.5 font-['Inter',sans-serif] text-xs text-[var(--glass-ink-faint)] ${!s.last_login_at ? 'italic' : ''}`}>{s.last_login_at ?? t('staff.never_signed_in')}</p>
                {s.must_change_password && <StatusBadge tone="warning" label={t('staff.must_change')} className="mt-1" />}
                {s.sign_in_lock?.locked && <StatusBadge tone="danger" label={t('staff.sign_in_locked')} className="mt-1" />}
            </td>
            <td className="py-3 pl-3 pr-4 text-right sm:pr-6">
                <div className="flex items-center justify-end gap-1">
                    {canView && (
                        <button type="button" onClick={onView} className="rounded-lg px-3 py-1.5 font-['Inter',sans-serif] text-sm font-semibold text-[var(--glass-ink)] opacity-80 hover:bg-[var(--glass-hover)] hover:opacity-100">
                            {t('staff.view_button')}
                        </button>
                    )}
                    <ActionsMenu s={s} me={me} canManage={canManage} canView={canView} onView={onView} onEdit={onEdit} onResetPassword={onResetPassword} onUnlock={onUnlock} onDisable={onDisable} onReactivate={onReactivate} onReactivateWithReset={onReactivateWithReset} />
                </div>
            </td>
        </tr>
    );
}

export default function Index({ staff, staffMeta, search: initialSearch, roleGroup: initialRoleGroup, branchId: initialBranchId, roleCounts, assignableRoles, availablePermissions, permissionGroups, tierDefaults, myPermissions, branches, canManage, canView }) {
    const { t } = useTranslation();
    const [editing, setEditing] = useState(null);
    const [viewing, setViewing] = useState(null);
    const [search, setSearch] = useState(initialSearch ?? '');
    const [ask, confirmDialog] = useConfirm();
    const { flash, auth } = usePage().props;
    const plain = auth.role === 'parent' || auth.role === 'teacher';
    const me = auth?.user?.id;
    const credentials = flash?.credentials;
    const [hidden, setHidden] = useState(null);
    const roleGroup = initialRoleGroup ?? 'all';
    const branchId = initialBranchId ?? null;

    const unlock = async (s) => {
        const ok = await ask({
            tone: 'primary',
            title: t('staff.unlock_title', { name: s.name }),
            body: <p>{t('staff.unlock_body')}</p>,
            confirmLabel: t('staff.unlock_confirm', { name: s.name }),
        });
        if (ok) router.post(route('staff.unlock-sign-in', s.id), {}, { preserveScroll: true });
    };

    const disable = async (s) => {
        const ok = await ask({
            tone: 'danger',
            title: t('staff.disable_title', { name: s.name }),
            body: <><p>{t('staff.disable_body1', { name: s.name })}</p><p>{t('staff.disable_body2')}</p></>,
            confirmLabel: t('staff.disable_confirm', { name: s.name }),
        });
        if (ok) router.post(route('staff.deactivate', s.id), {}, { preserveScroll: true });
    };

    const reactivate = async (s) => {
        const ok = await ask({
            tone: 'primary',
            title: t('staff.enable_title', { name: s.name }),
            body: <p>{t('staff.enable_body')}</p>,
            confirmLabel: t('staff.enable_confirm', { name: s.name }),
        });
        if (ok) router.post(route('staff.reactivate', s.id), {}, { preserveScroll: true });
    };

    const reactivateWithReset = async (s) => {
        const ok = await ask({
            tone: 'primary',
            title: t('staff.enable_reset_title', { name: s.name }),
            body: <p>{t('staff.enable_reset_body')}</p>,
            confirmLabel: t('staff.enable_reset_confirm', { name: s.name }),
        });
        if (ok) router.post(route('staff.reactivate', s.id), { reset_password: true }, { preserveScroll: true });
    };

    const resetPassword = async (s) => {
        const ok = await ask({
            tone: 'primary',
            title: t('staff.reset_title', { name: s.name }),
            body: <><p>{t('staff.reset_body', { name: s.name })}</p><p>{t('staff.reset_body2')}</p></>,
            confirmLabel: t('staff.reset_confirm', { name: s.name }),
        });
        if (ok) router.post(route('staff.reset-password', s.id), {}, { preserveScroll: true });
    };

    const goToPage = (page) => router.get(route('staff.index'), { search: search || undefined, role_group: roleGroup !== 'all' ? roleGroup : undefined, branch_id: branchId ?? undefined, page }, { preserveState: true, preserveScroll: true, replace: true });
    const setFilter = (next) => router.get(route('staff.index'), {
        search: search || undefined,
        role_group: 'roleGroup' in next ? (next.roleGroup === 'all' ? undefined : next.roleGroup) : (roleGroup !== 'all' ? roleGroup : undefined),
        branch_id: 'branchId' in next ? (next.branchId ?? undefined) : (branchId ?? undefined),
        page: 1,
    }, { preserveState: true, preserveScroll: true, replace: true });

    // search is resolved on the server (StaffController@staffQuery) so the list stays paginated however many
    // staff match; typing is debounced so each keystroke doesn't fire its own request
    useEffect(() => {
        const handle = setTimeout(() => {
            if (search !== (initialSearch ?? '')) {
                router.get(route('staff.index'), { search: search || undefined, role_group: roleGroup !== 'all' ? roleGroup : undefined, branch_id: branchId ?? undefined, page: 1 }, { preserveState: true, preserveScroll: true, replace: true });
            }
        }, 300);
        return () => clearTimeout(handle);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const modals = (
        <>
            {confirmDialog}
            <Modal show={!!viewing} onClose={() => setViewing(null)} maxWidth="xl">
                {viewing && <ViewStaffPanel staff={viewing} onClose={() => setViewing(null)} />}
            </Modal>
            <Modal show={!!editing} onClose={() => setEditing(null)} maxWidth="2xl">
                {editing && (
                    <EditStaffForm
                        key={editing.id}
                        staff={editing}
                        availablePermissions={availablePermissions}
                        permissionGroups={permissionGroups}
                        tierDefaults={tierDefaults}
                        myPermissions={myPermissions}
                        assignableRoles={assignableRoles}
                        branches={branches}
                        isOwnAccount={editing.id === me}
                        onDone={() => setEditing(null)}
                    />
                )}
            </Modal>
        </>
    );

    if (plain) {
        return (
            <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('staff.page_title')}</h2>}>
                <Page
                    title={t('staff.page_title')}
                    description={t('staff.page_desc')}
                    width="wide"
                    back={<BackLink big={auth.role === 'teacher'} href={route('dashboard')}>{t('common.back')}</BackLink>}
                    actions={
                        <>
                            <Button as="a" href={route('staff.export')} variant="secondary" icon={ArrowDownTrayIcon}>{t('staff.export')}</Button>
                            {canManage && <Button as={Link} href={route('staff.create')} icon={PlusIcon}>{t('staff.add_button')}</Button>}
                        </>
                    }
                >
                    <FlashMessages errorKeys={['reset', 'status']} />
                    <div data-testid="reset-result">
                        <CredentialsModal
                            credentials={credentials && hidden !== credentials.password ? credentials : null}
                            tone="notice"
                            onClose={() => setHidden(credentials.password)}
                        />
                    </div>

                    <div className="max-w-md">
                        <SearchInput value={search} onChange={setSearch} placeholder={t('staff.search')} />
                    </div>

                    {staff.length === 0 ? (
                        <EmptyState title={staffMeta.total === 0 ? t('staff.empty_title') : t('staff.no_match')}>{staffMeta.total === 0 ? t('staff.empty_body') : undefined}</EmptyState>
                    ) : (
                        <ul className="grid gap-4 lg:grid-cols-2" data-testid="staff-list">
                            {staff.map((s) => (
                                <li key={s.id} data-testid="staff-row" data-status={s.status} className={`rounded-2xl border-2 p-5 ${s.status === 'inactive' ? 'border-stone-300 bg-stone-100 dark:border-stone-600 dark:bg-stone-900/60' : 'border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-800'}`}>
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="flex min-w-0 items-start gap-3">
                                            <Avatar src={s.photo_url} name={s.name} size={48} fallback="initials" />
                                            <div className="min-w-0">
                                                <p className="text-lg font-bold text-stone-900 dark:text-stone-100">{s.name}</p>
                                                <p className="break-all text-sm text-stone-600 dark:text-stone-400" data-testid="staff-contact">{[s.phone, s.email].filter(Boolean).join(' · ') || '—'}</p>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            <StatusBadge status={s.status} label={s.status === 'inactive' ? t('staff.disabled_badge') : undefined} />
                                            {s.must_change_password && <StatusBadge tone="warning" label={t('staff.must_change')} />}
                                            {!s.can_sign_in_with_phone && <StatusBadge tone="neutral" label={t('staff.no_phone')} />}
                                            {s.sign_in_lock?.locked && <StatusBadge tone="danger" label={t('staff.sign_in_locked')} />}
                                            {s.sign_in_lock?.waiting && !s.sign_in_lock?.locked && <StatusBadge tone="danger" label={t('staff.sign_in_paused')} />}
                                        </div>
                                    </div>
                                    <dl className="mt-3 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-base">
                                        <dt className="text-stone-600 dark:text-stone-400">{t('staff.col_role')}</dt>
                                        <dd className="font-semibold text-stone-900 dark:text-stone-100">{t(`staff.role_${s.role}`)}</dd>
                                        <dt className="text-stone-600 dark:text-stone-400">{t('staff.col_title')}</dt>
                                        <dd className="text-stone-900 dark:text-stone-100">{s.title ?? '—'}</dd>
                                        <dt className="text-stone-600 dark:text-stone-400">{t('staff.col_branch')}</dt>
                                        <dd className="text-stone-900 dark:text-stone-100">{s.branch ?? t('staff.all_branches')}</dd>
                                        <dt className="text-stone-600 dark:text-stone-400">{t('staff.col_last_login')}</dt>
                                        <dd className="text-stone-900 dark:text-stone-100">{s.last_login_at ?? t('staff.never_signed_in')}</dd>
                                    </dl>
                                    <div className="mt-4 flex flex-wrap gap-3">
                                        {canView && <Button size="md" variant="quiet" onClick={() => setViewing(s)}>{t('staff.view_button')}</Button>}
                                        {canManage && <Button size="md" variant="secondary" onClick={() => setEditing(s)}>{t('staff.change')}</Button>}
                                        {canManage && <Button size="md" variant="quiet" onClick={() => resetPassword(s)}>{t('staff.reset_button')}</Button>}
                                        {canManage && s.sign_in_lock?.waiting && <Button size="md" variant="quiet" onClick={() => unlock(s)}>{t('staff.unlock_button')}</Button>}
                                        {canManage && s.status === 'active' && s.id !== me && <Button size="md" variant="quiet" className="!text-red-700 hover:!bg-red-50 dark:!text-red-300" onClick={() => disable(s)}>{t('staff.disable_button')}</Button>}
                                        {canManage && s.status === 'inactive' && <Button size="md" variant="secondary" onClick={() => reactivate(s)}>{t('staff.enable_button')}</Button>}
                                        {canManage && s.status === 'inactive' && <Button size="md" variant="quiet" onClick={() => reactivateWithReset(s)}>{t('staff.enable_reset_button')}</Button>}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}

                    <Pagination meta={staffMeta} onPageChange={goToPage} />
                </Page>
                {modals}
            </AuthenticatedLayout>
        );
    }

    const PILLS = [
        { key: 'all', label: t('staff.filter_all') },
        { key: 'owner', label: t('staff.filter_owners') },
        { key: 'branch_admin', label: t('staff.filter_branch_admins') },
        { key: 'teacher', label: t('staff.filter_teachers') },
        { key: 'finance_audit', label: t('staff.filter_finance_audit') },
    ];

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('staff.page_title')}</h2>}>
            <div className="py-6 sm:py-8">
                <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 lg:px-8">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <GlassBackLink href={route('dashboard')}>{t('common.back')}</GlassBackLink>
                            <h1 className="mt-1 font-['Playfair_Display',serif] text-2xl font-bold text-[var(--glass-ink)] sm:text-3xl">{t('staff.page_title')}</h1>
                            <p className="mt-1 max-w-xl font-['Inter',sans-serif] text-sm text-[var(--glass-ink-muted)]">{t('staff.page_desc')}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <Button as="a" href={route('staff.export')} variant="secondary" size="md" icon={ArrowDownTrayIcon}>{t('staff.export')}</Button>
                            {canManage && <Button as={Link} href={route('staff.create')} icon={PlusIcon} className="!bg-[var(--glass-active-bg)] hover:!bg-[var(--glass-active-hover)]">{t('staff.add_button')}</Button>}
                        </div>
                    </div>

                    <FlashMessages errorKeys={['reset', 'status']} />
                    <div data-testid="reset-result">
                        <CredentialsModal
                            credentials={credentials && hidden !== credentials.password ? credentials : null}
                            tone="notice"
                            onClose={() => setHidden(credentials.password)}
                        />
                    </div>

                    <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-4 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md sm:p-6">
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t('staff.search')}
                            className="w-full rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-soft)] px-4 py-3 font-['Inter',sans-serif] text-base text-[var(--glass-ink)] placeholder:text-[var(--glass-ink-faint)] focus:border-[var(--glass-brass)] focus:outline-none focus:ring-1 focus:ring-[var(--glass-brass)]"
                        />
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            {PILLS.map((p) => (
                                <button
                                    key={p.key}
                                    type="button"
                                    onClick={() => setFilter({ roleGroup: p.key })}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-['Inter',sans-serif] text-sm font-medium transition-colors ${
                                        roleGroup === p.key ? 'bg-[var(--glass-active-bg)] text-white' : 'bg-[var(--glass-surface-soft)] text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]'
                                    }`}
                                >
                                    {p.label} <span className="tabular-nums opacity-80">({roleCounts[p.key] ?? 0})</span>
                                </button>
                            ))}
                            {branches.length > 0 && (
                                <select
                                    value={branchId ?? ''}
                                    onChange={(e) => setFilter({ branchId: e.target.value ? Number(e.target.value) : null })}
                                    className="rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface-soft)] py-1.5 pl-3 pr-8 font-['Inter',sans-serif] text-sm font-medium text-[var(--glass-ink-body)] focus:border-[var(--glass-brass)] focus:outline-none focus:ring-1 focus:ring-[var(--glass-brass)]"
                                >
                                    <option value="">{t('staff.all_branches')}</option>
                                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                                </select>
                            )}
                        </div>
                    </div>

                    {staff.length === 0 ? (
                        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-6 backdrop-blur-md">
                            <EmptyState title={staffMeta.total === 0 ? t('staff.empty_title') : t('staff.no_match')}>{staffMeta.total === 0 ? t('staff.empty_body') : undefined}</EmptyState>
                        </div>
                    ) : (
                        <>
                            <div className="overflow-hidden overflow-x-auto rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] backdrop-blur-md" data-testid="staff-list">
                                <table className="w-full min-w-[820px] text-left">
                                    <thead>
                                        <tr className="font-['Inter',sans-serif] text-xs font-semibold uppercase tracking-wide text-[var(--glass-ink-faint)]">
                                            <th className="py-3 pl-4 pr-3 sm:pl-6">{t('staff.col_staff_member')}</th>
                                            <th className="px-3 py-3">{t('staff.col_system_role')}</th>
                                            <th className="px-3 py-3">{t('staff.col_job_branch')}</th>
                                            <th className="px-3 py-3">{t('staff.col_status_activity')}</th>
                                            <th className="py-3 pl-3 pr-4 text-right sm:pr-6"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {staff.map((s) => (
                                            <GlassStaffRow
                                                key={s.id}
                                                s={s}
                                                me={me}
                                                canManage={canManage}
                                                canView={canView}
                                                onView={() => setViewing(s)}
                                                onEdit={() => setEditing(s)}
                                                onResetPassword={() => resetPassword(s)}
                                                onUnlock={() => unlock(s)}
                                                onDisable={() => disable(s)}
                                                onReactivate={() => reactivate(s)}
                                                onReactivateWithReset={() => reactivateWithReset(s)}
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <GlassPagination meta={staffMeta} onPageChange={goToPage} />
                        </>
                    )}
                </div>
            </div>
            {modals}
        </AuthenticatedLayout>
    );
}
