import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import useMediaQuery from '@/useMediaQuery';
import Avatar from '@/Components/Avatar';
import { CredentialsModal } from '@/Components/CredentialsPanel';
import Pagination from '@/Components/Pagination';
import { GlassBackLink, GlassPagination } from '@/Components/glass';
import { Alert, BackLink, Button, Card, EmptyState, FlashMessages, Input, Page, StatusBadge, SuccessPanel } from '@/Components/ui';
import { ArrowDownTrayIcon, BanknotesIcon, IdentificationIcon, MagnifyingGlassIcon, UserPlusIcon, UsersIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

// "Find Student": one big search box that answers as you type, with quick-filter pills and a grade filter
// narrowing the same server-paginated query. Nobody has to know the exact name: it matches any words of
// the name in any order, the student number, the class, a parent's name, the mother's name, and a parent's
// or emergency phone number in any way of writing it. With nothing typed it shows the most recently enrolled
// students. The search itself is resolved by the database (StudentController@index), paginated, rather than
// loaded whole into the browser and filtered here. The phone numbers SHOWN on a result are fetched only for
// the few results on screen (StudentController@contacts), same as before.
// Keyboard: "/" focuses the box, Enter opens the first result, the arrow keys walk the results, Escape clears.
// `?task=payment|card` (from the home page) only adds a banner and one extra button: it grants nothing.
//
// Two renders share every hook/behaviour above: the plain stacked-card list (parent/teacher, unchanged from
// before this page's "warm glass" redesign) and the glass data table (every other role). See
// Components/glass/* and AuthenticatedLayout's own noSidebar for why that split exists.

function ResultCard({ s, contact, task, canManage }) {
    const { t } = useTranslation();
    const guardians = contact ?? null;
    const phones = guardians ? guardians.filter((g) => g.phone) : [];

    return (
        <Card className="!p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between" data-testid="student-result" data-student-id={s.id}>
            <div className="flex min-w-0 items-start gap-3">
                <Avatar src={s.photo_url} name={s.name} size={48} shape="rounded" fallback="icon" />
                <div className="min-w-0 space-y-1">
                    <p className="text-xl font-semibold text-stone-900 dark:text-stone-100" data-testid="result-name">{s.name}</p>
                    <p className="text-base text-stone-800 dark:text-stone-200" data-testid="result-class">
                        {s.grade ? t('find.class_line', { grade: s.grade, section: s.section_name }) : t('find.no_class')} · {t('find.id_number', { id: s.student_id_number })}
                    </p>
                    <p className={`text-base ${s.guardians.length ? 'text-stone-700 dark:text-stone-300' : 'font-medium text-amber-700 dark:text-amber-400'}`} data-testid="result-parent">
                        {s.guardians.length ? t('find.parents', { names: s.guardians.join(', ') }) : t('find.no_parent')}
                    </p>
                    {canManage && phones.length > 0 && (
                        <p className="text-base text-stone-700 dark:text-stone-300" data-testid="result-phone">{t('find.phone_line', { phones: phones.map((g) => g.phone).join(' · ') })}</p>
                    )}
                    {canManage && guardians && s.guardians.length > 0 && phones.length === 0 && (
                        <p className="text-base text-stone-600 dark:text-stone-400" data-testid="result-phone">{t('find.no_phone')}</p>
                    )}
                    <p><StatusBadge status={s.status} /></p>
                </div>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
                <Button as={Link} href={route('students.desk', s.id)} variant="primary" data-testid="open-student" data-result-link>{t('find.open_student')}</Button>
                {task === 'payment' && <Button as={Link} href={`${route('students.desk', s.id)}#desk-fees`} variant="secondary" icon={BanknotesIcon} data-testid="task-payment" data-result-link>{t('find.task_payment_button')}</Button>}
                {task === 'card' && <Button as={Link} href={route('id-card.show', s.id)} variant="secondary" icon={IdentificationIcon} data-testid="task-card" data-result-link>{t('find.print_id_card')}</Button>}
            </div>
        </Card>
    );
}

function monogram(name) {
    const parts = name.trim().split(/\s+/);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
}

function GlassResultRow({ s, contact, task, canManage }) {
    const { t } = useTranslation();
    const guardians = contact ?? null;
    const phones = guardians ? guardians.filter((g) => g.phone) : [];

    return (
        <tr data-testid="student-result" data-student-id={s.id} className="group border-t border-[var(--glass-divider)] transition-colors hover:bg-[var(--glass-surface-hover)] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--glass-brass)]">
            <td className="py-3 pl-4 pr-3 sm:pl-6">
                <div className="flex items-center gap-3">
                    {s.photo_url ? (
                        <Avatar src={s.photo_url} name={s.name} size={40} shape="rounded" fallback="icon" />
                    ) : (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--glass-ink-tint)] text-sm font-bold text-[var(--glass-ink)]">
                            {monogram(s.name)}
                        </span>
                    )}
                    <div className="min-w-0">
                        <p className="truncate font-bold capitalize text-[var(--glass-ink)]" data-testid="result-name">{s.name}</p>
                        <p className="text-xs tabular-nums text-[var(--glass-ink-faint)]">{s.student_id_number}</p>
                    </div>
                </div>
            </td>
            <td className="px-3 py-3">
                {s.grade ? (
                    <span className="inline-flex rounded-full bg-[var(--glass-hover)] px-2.5 py-1 text-xs font-medium text-[var(--glass-ink)]" data-testid="result-class">
                        {t('find.class_line', { grade: s.grade, section: s.section_name })}
                    </span>
                ) : (
                    <span className="text-xs italic text-[var(--glass-brass)]" data-testid="result-class">{t('find.no_class')}</span>
                )}
            </td>
            <td className="px-3 py-3">
                <p className={`text-sm ${s.guardians.length ? 'text-[var(--glass-ink-body)]' : 'italic text-[var(--glass-brass)]'}`} data-testid="result-parent">
                    {s.guardians.length ? s.guardians.join(', ') : t('find.no_parent')}
                </p>
                {canManage && phones.length > 0 && (
                    <p className="text-xs tabular-nums text-[var(--glass-ink-muted)]" data-testid="result-phone">{phones.map((g) => g.phone).join(' · ')}</p>
                )}
                {canManage && guardians && s.guardians.length > 0 && phones.length === 0 && (
                    <p className="text-xs text-[var(--glass-ink-faint)]" data-testid="result-phone">{t('find.no_phone')}</p>
                )}
            </td>
            <td className="px-3 py-3">
                <StatusBadge status={s.status} />
            </td>
            <td className="py-3 pl-3 pr-4 text-right sm:pr-6">
                <div className="flex flex-col items-end gap-2 sm:flex-row sm:justify-end">
                    <Link
                        href={route('students.desk', s.id)}
                        data-testid="open-student"
                        data-result-link
                        className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-lg bg-[var(--glass-active-bg)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--glass-active-hover)]"
                    >
                        {t('find.open_student')} →
                    </Link>
                    {task === 'payment' && (
                        <Link href={`${route('students.desk', s.id)}#desk-fees`} data-testid="task-payment" data-result-link className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-brass-soft)] px-3 py-1.5 text-sm font-medium text-[var(--glass-brass-text)] hover:bg-[var(--glass-brass-hover)]">
                            <BanknotesIcon className="h-4 w-4" />{t('find.task_payment_button')}
                        </Link>
                    )}
                    {task === 'card' && (
                        <Link href={route('id-card.show', s.id)} data-testid="task-card" data-result-link className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-brass-soft)] px-3 py-1.5 text-sm font-medium text-[var(--glass-brass-text)] hover:bg-[var(--glass-brass-hover)]">
                            <IdentificationIcon className="h-4 w-4" />{t('find.print_id_card')}
                        </Link>
                    )}
                </div>
            </td>
        </tr>
    );
}

export default function Index({ students, studentsMeta, q: initialQ, status: initialStatus, gradeId: initialGradeId, statusCounts, grades, justRegistered, canManage }) {
    const { t } = useTranslation();
    const { auth, flash } = usePage().props;
    const plain = auth.role === 'parent' || auth.role === 'teacher';
    const wide = useMediaQuery('(min-width: 768px)');
    const credentials = flash?.credentials;
    const [hiddenPassword, setHiddenPassword] = useState(null);
    const [q, setQ] = useState(initialQ ?? '');
    const [contacts, setContacts] = useState({});   // student id -> [{ name, relationship, phone }], only for results that were on screen
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const typed = q.trim();
    const task = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('task') : null;
    const activeTask = ['payment', 'card'].includes(task) ? task : null;
    const status = initialStatus ?? 'all';
    const gradeId = initialGradeId ?? null;

    const goToPage = (page) => router.get(route('students.index'), { q: typed || undefined, status: status !== 'all' ? status : undefined, grade_id: gradeId ?? undefined, task: activeTask ?? undefined, page }, { preserveState: true, preserveScroll: true, replace: true });
    const setFilter = (next) => router.get(route('students.index'), { q: typed || undefined, status: next.status ?? (status !== 'all' ? status : undefined), grade_id: 'gradeId' in next ? (next.gradeId ?? undefined) : (gradeId ?? undefined), task: activeTask ?? undefined, page: 1 }, { preserveState: true, preserveScroll: true, replace: true });

    // typing is debounced so each keystroke doesn't fire its own request; the server (StudentController@index)
    // does the actual matching -- by name, id number, class, mother's name, guardian name or phone -- and returns
    // one real page of results, never the whole roster
    const searchParams = () => ({ q: typed || undefined, status: status !== 'all' ? status : undefined, grade_id: gradeId ?? undefined, task: activeTask ?? undefined, page: 1 });
    const searchTimer = useRef(null);
    useEffect(() => {
        searchTimer.current = setTimeout(() => {
            if (typed !== (initialQ ?? '')) {
                router.get(route('students.index'), searchParams(), { preserveState: true, preserveScroll: true, replace: true });
            }
        }, 300);
        return () => clearTimeout(searchTimer.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [typed]);

    // Leaving this page (opening a student, a menu link...) cancels a search still waiting to run: otherwise it
    // fires a moment later and Inertia cancels the person's own click in favour of it.
    useEffect(() => router.on('before', (event) => {
        if (event.detail.visit.url.pathname !== new URL(route('students.index'), window.location.origin).pathname) clearTimeout(searchTimer.current);
    }), []);

    const clear = () => { setQ(''); inputRef.current?.focus(); };

    // the phone numbers of the results currently on screen, and nobody else's -- and only once the person has
    // actually searched: the default "newest students" list never pulls parents' phone numbers
    const wanted = canManage && typed ? students.filter((s) => !(s.id in contacts)).map((s) => s.id) : [];
    const wantedKey = wanted.join(',');
    useEffect(() => {
        if (!wantedKey) return undefined;
        let cancelled = false;
        const handle = setTimeout(() => {
            fetch(route('students.contacts', { ids: wantedKey }), { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
                .then((r) => (r.ok ? r.json() : null))
                .then((json) => {
                    if (cancelled || !json) return;
                    setContacts((c) => ({ ...c, ...Object.fromEntries(wantedKey.split(',').map((id) => [Number(id), json.contacts[id] ?? []])) }));
                })
                .catch(() => {});
        }, 120);
        return () => { cancelled = true; clearTimeout(handle); };
    }, [wantedKey]);

    // keyboard: "/" jumps to the search box from anywhere on the page
    useEffect(() => {
        const onKey = (e) => {
            const el = document.activeElement;
            const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
            if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); inputRef.current?.focus(); inputRef.current?.select(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const links = () => Array.from(listRef.current?.querySelectorAll('[data-testid=open-student]') ?? []);
    const onInputKey = (e) => {
        if (e.key === 'Escape' && q) { e.preventDefault(); clear(); }
        if (e.key === 'ArrowDown') { const first = links()[0]; if (first) { e.preventDefault(); first.focus(); } }
        if (e.key === 'Enter') {
            e.preventDefault();
            const openFirst = (list) => { if (list?.length > 0) router.visit(route('students.desk', list[0].id)); };
            // Typed and pressed Enter before the 300ms search ran: the list on screen is for the OLD words.
            // Cancel the pending search (it would otherwise fire after this and cancel the visit), run it now,
            // and open the first result of the NEW list -- never a stale one.
            clearTimeout(searchTimer.current);
            if (typed !== (initialQ ?? '')) {
                router.get(route('students.index'), searchParams(), { preserveState: true, preserveScroll: true, replace: true, onSuccess: (page) => openFirst(page.props.students) });
            } else {
                openFirst(students);
            }
        }
    };
    const onListKey = (e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const all = links();
        const card = e.target.closest('[data-testid=student-result]');
        const idx = all.findIndex((a) => card?.contains(a));
        if (idx < 0) return;
        e.preventDefault();
        if (e.key === 'ArrowDown') all[Math.min(all.length - 1, idx + 1)]?.focus();
        else if (idx === 0) inputRef.current?.focus();
        else all[idx - 1]?.focus();
    };

    const PageC = plain ? Page : undefined; // the glass branch builds its own header below, not via <Page>
    const BackLinkC = plain ? BackLink : GlassBackLink;

    const body = (
        <>
            {/* the panel below says it better; a warning (e.g. a phone number already used) still shows */}
            <FlashMessages skip={justRegistered ? ['success'] : []} />

            <div data-testid="guardian-credentials">
                <CredentialsModal
                    credentials={credentials && hiddenPassword !== credentials.password ? credentials : null}
                    onClose={() => setHiddenPassword(credentials.password)}
                />
            </div>

            {justRegistered && (
                <SuccessPanel
                    title={t('find.registered_title', { name: justRegistered.name })}
                    actions={
                        <>
                            <Button as={Link} href={route('id-card.show', justRegistered.id)} icon={IdentificationIcon}>{t('find.print_id_card')}</Button>
                            <Button as={Link} href={route('students.desk', justRegistered.id)} variant="secondary">{t('find.open_student')}</Button>
                            {canManage && <Button as={Link} href={route('students.create')} variant="secondary" icon={UserPlusIcon}>{t('find.register_another')}</Button>}
                        </>
                    }
                >
                    {t('find.registered_body', {
                        id: justRegistered.student_id_number,
                        section: justRegistered.section ?? t('find.no_class'),
                        parents: justRegistered.guardians.length ? justRegistered.guardians.join(', ') : t('find.no_parent_short'),
                    })}
                </SuccessPanel>
            )}

            {activeTask && <div data-testid="task-banner"><Alert tone="info">{t(`find.task_${activeTask}`)}</Alert></div>}
        </>
    );

    if (plain) {
        return (
            <AuthenticatedLayout header={<h2 className="truncate text-lg font-semibold text-stone-800 dark:text-stone-200">{t('find.title')}</h2>}>
                <Page
                    title={t('find.title')}
                    width="wide"
                    back={<BackLinkC big={auth.role === 'teacher'} href={route('dashboard')}>{t('common.back')}</BackLinkC>}
                    actions={canManage && <Button as={Link} href={route('students.create')} icon={UserPlusIcon}>{t('find.register')}</Button>}
                >
                    {body}

                    <div className="rounded-2xl border-2 border-brand-300 bg-brand-50 p-4 sm:p-6 dark:border-brand-700 dark:bg-brand-900/20" data-testid="quick-find">
                        <label htmlFor="student-search" className="mb-3 block text-2xl font-bold text-stone-900 dark:text-stone-100">{t('find.label')}</label>
                        <div className="relative">
                            <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-7 w-7 -translate-y-1/2 text-stone-500" aria-hidden="true" />
                            <Input
                                id="student-search"
                                ref={inputRef}
                                type="search"
                                inputMode="search"
                                enterKeyHint="search"
                                autoComplete="off"
                                autoFocus={!justRegistered}
                                placeholder={t('find.placeholder')}
                                value={q}
                                onChange={(e) => setQ(e.target.value)}
                                onKeyDown={onInputKey}
                                className="min-h-[68px] pl-14 pr-14 text-xl"
                            />
                            {q && (
                                <button type="button" onClick={clear} aria-label={t('find.clear')} title={t('find.clear')} className="absolute right-1 top-1/2 flex h-14 w-14 -translate-y-1/2 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100 hover:text-stone-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:text-stone-300 dark:hover:bg-stone-700">
                                    <XMarkIcon className="h-7 w-7" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                        <p className="mt-3 text-base text-stone-700 dark:text-stone-300">{t('find.hint')}</p>
                        <p className="mt-1 hidden text-sm text-stone-600 sm:block dark:text-stone-400" data-testid="keyboard-hint">{t('find.keyboard_hint')}</p>
                    </div>

                    {studentsMeta.total === 0 && !typed ? (
                        <Card>
                            <EmptyState title={t('find.none_yet_title')} action={canManage && <Button as={Link} href={route('students.create')} icon={UserPlusIcon}>{t('find.register')}</Button>}>
                                {t('find.none_yet_body')}
                            </EmptyState>
                        </Card>
                    ) : (
                        <section aria-live="polite">
                            <h2 className="mb-3 text-lg font-semibold text-stone-900 dark:text-stone-100" data-testid="results-heading">
                                {typed ? t('find.found_count', { count: studentsMeta.total }) : t('find.recent', { total: studentsMeta.total })}
                            </h2>

                            {students.length === 0 ? (
                                <Card data-testid="no-results">
                                    <EmptyState
                                        icon={MagnifyingGlassIcon}
                                        title={t('find.nothing_title', { q: typed })}
                                        action={
                                            <div className="flex flex-col gap-3 sm:flex-row">
                                                <Button variant="secondary" onClick={clear}>{t('find.clear')}</Button>
                                                {canManage && <Button as={Link} href={route('students.create')} icon={UserPlusIcon}>{t('find.register')}</Button>}
                                                <Button as={Link} href={route('parents.index')} variant="secondary" icon={UsersIcon}>{t('find.try_parents')}</Button>
                                            </div>
                                        }
                                    >
                                        {t('find.nothing_body')}
                                    </EmptyState>
                                </Card>
                            ) : (
                                <div className="space-y-3">
                                    <div className="space-y-2" ref={listRef} onKeyDown={onListKey}>
                                        {students.map((s) => <ResultCard key={s.id} s={s} contact={contacts[s.id]} task={activeTask} canManage={canManage} />)}
                                    </div>
                                    <Pagination meta={studentsMeta} onPageChange={goToPage} />
                                </div>
                            )}
                        </section>
                    )}

                    <div>
                        <Button as="a" href={route('students.export')} variant="quiet" size="md" icon={ArrowDownTrayIcon}>{t('find.export')}</Button>
                    </div>
                </Page>
            </AuthenticatedLayout>
        );
    }

    const PILLS = [
        { key: 'all', label: t('find.filter_all', 'All'), count: statusCounts.all },
        { key: 'active', label: t('find.filter_active', 'Active'), count: statusCounts.active },
        { key: 'withdrawn', label: t('find.filter_withdrawn', 'Withdrawn'), count: statusCounts.withdrawn },
    ];

    return (
        <AuthenticatedLayout header={<h2 className="truncate text-lg font-semibold text-stone-800 dark:text-stone-200">{t('find.title')}</h2>}>
            <div className="py-6 sm:py-8">
                <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 lg:px-8">
                    {/* Top header bar */}
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <GlassBackLink href={route('dashboard')}>{t('common.back')}</GlassBackLink>
                            <div className="mt-1 flex flex-wrap items-center gap-3">
                                <h1 className="font-display text-2xl font-bold text-[var(--glass-ink)] sm:text-3xl">{t('find.title')}</h1>
                                <span className="inline-flex items-center rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--glass-ink)] backdrop-blur-md">
                                    {t('find.enrolled_count', '{{count}} Enrolled', { count: statusCounts.all })}
                                </span>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <Button as="a" href={route('students.export')} variant="secondary" size="md" icon={ArrowDownTrayIcon}>{t('find.export')}</Button>
                            {canManage && (
                                <Button as={Link} href={route('students.create')} icon={UserPlusIcon} className="!bg-[var(--glass-active-bg)] hover:!bg-[var(--glass-active-hover)]">{t('find.register')}</Button>
                            )}
                        </div>
                    </div>

                    {body}

                    {/* Hero command search card */}
                    <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-4 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md sm:p-6" data-testid="quick-find">
                        <div className="relative">
                            <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2 text-[var(--glass-ink-faint)]" aria-hidden="true" />
                            <input
                                id="student-search"
                                ref={inputRef}
                                type="search"
                                inputMode="search"
                                enterKeyHint="search"
                                autoComplete="off"
                                autoFocus={!justRegistered}
                                placeholder={t('find.placeholder')}
                                value={q}
                                onChange={(e) => setQ(e.target.value)}
                                onKeyDown={onInputKey}
                                className="min-h-[64px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-soft)] pl-14 pr-24 text-lg text-[var(--glass-ink)] placeholder:text-[var(--glass-ink-faint)] focus:border-[var(--glass-brass)] focus:outline-none focus:ring-1 focus:ring-[var(--glass-brass)]"
                            />
                            {q ? (
                                <button type="button" onClick={clear} aria-label={t('find.clear')} title={t('find.clear')} className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--glass-ink-faint)] hover:bg-[var(--glass-hover)] hover:text-[var(--glass-ink)]">
                                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                                </button>
                            ) : (
                                <kbd className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface-soft)] px-2 py-1 text-xs font-semibold text-[var(--glass-brass-text)] sm:block">/</kbd>
                            )}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            {PILLS.map((p) => (
                                <button
                                    key={p.key}
                                    type="button"
                                    onClick={() => setFilter({ status: p.key === 'all' ? undefined : p.key })}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                                        status === p.key ? 'bg-[var(--glass-active-bg)] text-white' : 'bg-[var(--glass-surface-soft)] text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]'
                                    }`}
                                >
                                    {p.label} <span className="tabular-nums opacity-80">({p.count})</span>
                                </button>
                            ))}
                            {grades.length > 0 && (
                                <select
                                    value={gradeId ?? ''}
                                    onChange={(e) => setFilter({ gradeId: e.target.value ? Number(e.target.value) : null })}
                                    className="rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface-soft)] py-1.5 pl-3 pr-8 text-sm font-medium text-[var(--glass-ink-body)] focus:border-[var(--glass-brass)] focus:outline-none focus:ring-1 focus:ring-[var(--glass-brass)]"
                                >
                                    <option value="">{t('find.filter_grade', 'Grade')}</option>
                                    {grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                                </select>
                            )}
                        </div>

                        <p className="mt-3 text-sm text-[var(--glass-ink-muted)]">{t('find.hint')}</p>
                        <p className="mt-1 hidden text-xs text-[var(--glass-ink-faint)] sm:block" data-testid="keyboard-hint">{t('find.keyboard_hint')}</p>
                    </div>

                    {studentsMeta.total === 0 && !typed ? (
                        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-6 backdrop-blur-md">
                            <EmptyState title={t('find.none_yet_title')} action={canManage && <Button as={Link} href={route('students.create')} icon={UserPlusIcon}>{t('find.register')}</Button>}>
                                {t('find.none_yet_body')}
                            </EmptyState>
                        </div>
                    ) : students.length === 0 ? (
                        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-6 backdrop-blur-md" data-testid="no-results">
                            <EmptyState
                                icon={MagnifyingGlassIcon}
                                title={t('find.nothing_title', { q: typed })}
                                action={
                                    <div className="flex flex-col gap-3 sm:flex-row">
                                        <Button variant="secondary" onClick={clear}>{t('find.clear')}</Button>
                                        {canManage && <Button as={Link} href={route('students.create')} icon={UserPlusIcon}>{t('find.register')}</Button>}
                                        <Button as={Link} href={route('parents.index')} variant="secondary" icon={UsersIcon}>{t('find.try_parents')}</Button>
                                    </div>
                                }
                            >
                                {t('find.nothing_body')}
                            </EmptyState>
                        </div>
                    ) : (
                        <>
                            {!wide ? (
                                // A phone gets the big stacked cards instead of a five-column table that has to be
                                // swiped sideways to reach the "Open" button.
                                <div className="space-y-2" ref={listRef} onKeyDown={onListKey} aria-live="polite">
                                    {students.map((s) => <ResultCard key={s.id} s={s} contact={contacts[s.id]} task={activeTask} canManage={canManage} />)}
                                </div>
                            ) : (
                            <div className="overflow-hidden overflow-x-auto rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] backdrop-blur-md" aria-live="polite">
                                <table className="w-full min-w-[720px] text-left">
                                    <thead>
                                        <tr className="text-xs font-semibold uppercase tracking-wide text-[var(--glass-ink-faint)]">
                                            <th className="py-3 pl-4 pr-3 sm:pl-6">{t('find.col_student', 'Student')}</th>
                                            <th className="px-3 py-3">{t('find.col_placement', 'Placement')}</th>
                                            <th className="px-3 py-3">{t('find.col_guardian', 'Guardian & Contact')}</th>
                                            <th className="px-3 py-3">{t('find.col_status', 'Status')}</th>
                                            <th className="py-3 pl-3 pr-4 text-right sm:pr-6"></th>
                                        </tr>
                                    </thead>
                                    <tbody ref={listRef} onKeyDown={onListKey}>
                                        {students.map((s) => <GlassResultRow key={s.id} s={s} contact={contacts[s.id]} task={activeTask} canManage={canManage} />)}
                                    </tbody>
                                </table>
                            </div>
                            )}
                            <GlassPagination meta={studentsMeta} onPageChange={goToPage} />
                        </>
                    )}
                </div>
            </div>
        </AuthenticatedLayout>
    );
}
