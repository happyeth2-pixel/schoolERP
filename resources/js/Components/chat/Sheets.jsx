import { ArrowLeftIcon, CheckIcon, MagnifyingGlassIcon, UserGroupIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { router } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '@/Components/ui';
import { ChatAvatar } from './util';

/** Full screen on a phone, a centred panel on a computer. */
export function Sheet({ open, onClose, title, onBack, children, footer, testid }) {
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-stone-900/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title} data-testid={testid}>
            <button type="button" className="absolute inset-0 hidden cursor-default sm:block" aria-hidden="true" tabIndex={-1} onClick={onClose} />
            <div className="relative flex h-full w-full flex-col bg-white dark:bg-stone-900 sm:h-auto sm:max-h-[85vh] sm:max-w-md sm:rounded-2xl sm:shadow-2xl">
                <div className="flex min-h-[60px] items-center gap-2 border-b border-stone-200 px-2 dark:border-stone-700">
                    <button type="button" onClick={onBack ?? onClose} className="flex h-12 w-12 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label={onBack ? 'Back' : 'Close'}>
                        {onBack ? <ArrowLeftIcon className="h-6 w-6" /> : <XMarkIcon className="h-6 w-6" />}
                    </button>
                    <h2 className="flex-1 truncate text-lg font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
                {footer && <div className="border-t border-stone-200 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-stone-700">{footer}</div>}
            </div>
        </div>
    );
}

function useContacts(open, q, withSections) {
    const [state, setState] = useState({ loading: true, contacts: [], sections: [] });
    useEffect(() => {
        if (!open) return undefined;
        const ctrl = new AbortController();
        setState((s) => ({ ...s, loading: true }));
        const h = setTimeout(() => {
            window.axios.get(route('chat.contacts'), { params: { q, with_sections: withSections ? 1 : 0 }, signal: ctrl.signal })
                .then((r) => setState({ loading: false, contacts: r.data.contacts, sections: r.data.sections ?? [] }))
                .catch((e) => { if (e?.name !== 'CanceledError') setState((s) => ({ ...s, loading: false })); });
        }, q ? 250 : 0);
        return () => { clearTimeout(h); ctrl.abort(); };
    }, [open, q, withSections]);
    return state;
}

function SearchBox({ value, onChange }) {
    const { t } = useTranslation();
    return (
        <div className="sticky top-0 z-10 bg-white p-3 dark:bg-stone-900">
            <label className="flex items-center gap-2 rounded-full bg-stone-100 px-4 dark:bg-stone-800">
                <MagnifyingGlassIcon className="h-5 w-5 text-stone-500" aria-hidden="true" />
                <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t('chat.search_people')} aria-label={t('chat.search_people')}
                    className="min-h-[46px] flex-1 border-0 bg-transparent px-0 text-base focus:ring-0 dark:text-stone-100" data-testid="chat-people-search" />
            </label>
        </div>
    );
}

const GROUP_ORDER = ['teachers', 'staff', 'parents'];

function PeopleList({ contacts, loading, selected, onPick, exclude = [] }) {
    const { t } = useTranslation();
    const groups = useMemo(() => {
        const out = {};
        contacts.filter((c) => !exclude.includes(c.id)).forEach((c) => { (out[c.group] ??= []).push(c); });
        return GROUP_ORDER.filter((g) => out[g]?.length).map((g) => [g, out[g]]);
    }, [contacts, exclude]);

    if (loading && !contacts.length) return <p className="px-5 py-8 text-center text-stone-500">{t('chat.loading')}</p>;
    if (!groups.length) return <p className="px-5 py-8 text-center text-base text-stone-600 dark:text-stone-300" data-testid="chat-no-people">{t('chat.no_people')}</p>;

    return groups.map(([g, people]) => (
        <div key={g}>
            <p className="bg-stone-50 px-5 py-2 text-sm font-semibold text-brand-700 dark:bg-stone-800/60 dark:text-brand-300">{t(`chat.group_${g}`)}</p>
            <ul>
                {people.map((p) => {
                    const on = selected?.includes(p.id);
                    return (
                        <li key={p.id}>
                            <button type="button" onClick={() => onPick(p)} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-2 text-start hover:bg-stone-100 dark:hover:bg-stone-800" data-testid={`chat-person-${p.id}`} aria-pressed={selected ? on : undefined}>
                                <span className="relative">
                                    <ChatAvatar id={p.id} name={p.name} photo={p.photo} size={46} />
                                    {on && <span className="absolute -bottom-0.5 -end-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white ring-2 ring-white dark:ring-stone-900"><CheckIcon className="h-3.5 w-3.5" /></span>}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-base font-semibold text-stone-900 dark:text-stone-100">{p.name}</span>
                                    <span className="block truncate text-sm text-stone-500 dark:text-stone-400">{p.subtitle}</span>
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </div>
    ));
}

/** Choose who to talk to. Staff can also make a group (and add every parent of a class in one tap). */
export function NewChatSheet({ open, onClose, canCreateGroups }) {
    const { t } = useTranslation();
    const [q, setQ] = useState('');
    const [step, setStep] = useState('pick'); // pick | group
    const [picked, setPicked] = useState([]);
    const [sectionIds, setSectionIds] = useState([]);
    const [title, setTitle] = useState('');
    const [notice, setNotice] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const { loading, contacts, sections } = useContacts(open, q, step === 'group');

    useEffect(() => { if (!open) { setQ(''); setStep('pick'); setPicked([]); setSectionIds([]); setTitle(''); setNotice(false); setError(null); } }, [open]);

    const startDirect = (p) => {
        setBusy(true);
        router.post(route('chat.direct'), { user_id: p.id }, { onFinish: () => { setBusy(false); onClose(); } });
    };
    const toggle = (p) => setPicked((v) => (v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id]));
    const toggleSection = (id) => setSectionIds((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
    const createGroup = () => {
        if (!title.trim()) { setError(t('chat.group_name_needed')); return; }
        if (!picked.length && !sectionIds.length) { setError(t('chat.choose_people')); return; }
        setBusy(true);
        router.post(route('chat.groups.store'), { title: title.trim(), user_ids: picked, section_ids: sectionIds, only_admins_post: notice }, {
            onError: (e) => setError(Object.values(e)[0]),
            onSuccess: () => onClose(),
            onFinish: () => setBusy(false),
        });
    };

    if (step === 'group') {
        return (
            <Sheet open={open} onClose={onClose} onBack={() => setStep('pick')} title={t('chat.new_group')} testid="chat-new-group"
                footer={(
                    <button type="button" onClick={createGroup} disabled={busy} className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-brand-600 text-base font-semibold text-white hover:bg-brand-700 disabled:opacity-60" data-testid="chat-create-group">
                        {t('chat.create_group')}{picked.length ? ` (${picked.length})` : ''}
                    </button>
                )}>
                <div className="space-y-3 p-4">
                    <label className="block">
                        <span className="text-base font-semibold text-stone-900 dark:text-stone-100">{t('chat.group_name')}</span>
                        <input value={title} onChange={(e) => { setTitle(e.target.value); setError(null); }} maxLength={120} placeholder={t('chat.group_name_example')}
                            className="mt-1 min-h-[48px] w-full rounded-lg border-2 border-stone-300 px-3 text-base dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100" data-testid="chat-group-name" />
                    </label>
                    <label className="flex min-h-[48px] items-center gap-3">
                        <input type="checkbox" checked={notice} onChange={(e) => setNotice(e.target.checked)} className="h-6 w-6 rounded border-stone-400 text-brand-600" />
                        <span>
                            <span className="block text-base font-medium text-stone-900 dark:text-stone-100">{t('chat.only_admins_post')}</span>
                            <span className="block text-sm text-stone-500 dark:text-stone-400">{t('chat.only_admins_post_hint')}</span>
                        </span>
                    </label>
                    {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800 dark:bg-red-900/30 dark:text-red-200">{error}</p>}
                    {sections.length > 0 && (
                        <div>
                            <p className="mb-2 text-base font-semibold text-stone-900 dark:text-stone-100">{t('chat.add_class_parents')}</p>
                            <div className="flex flex-wrap gap-2">
                                {sections.map((s) => (
                                    <button key={s.id} type="button" onClick={() => toggleSection(s.id)} aria-pressed={sectionIds.includes(s.id)}
                                        className={`min-h-[44px] rounded-full border-2 px-4 text-sm font-semibold ${sectionIds.includes(s.id) ? 'border-brand-600 bg-brand-600 text-white' : 'border-stone-300 text-stone-700 dark:border-stone-600 dark:text-stone-200'}`}>
                                        {s.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    <p className="pt-2 text-base font-semibold text-stone-900 dark:text-stone-100">{t('chat.add_people')}</p>
                </div>
                <SearchBox value={q} onChange={setQ} />
                <PeopleList contacts={contacts} loading={loading} selected={picked} onPick={toggle} />
            </Sheet>
        );
    }

    return (
        <Sheet open={open} onClose={onClose} title={t('chat.new_chat')} testid="chat-new-chat">
            {canCreateGroups && (
                <button type="button" onClick={() => setStep('group')} className="flex min-h-[64px] w-full items-center gap-3 px-4 text-start hover:bg-stone-100 dark:hover:bg-stone-800" data-testid="chat-new-group-button">
                    <span className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-brand-600 text-white"><UserGroupIcon className="h-6 w-6" /></span>
                    <span className="text-base font-semibold text-brand-700 dark:text-brand-300">{t('chat.new_group')}</span>
                </button>
            )}
            <SearchBox value={q} onChange={setQ} />
            <div className={busy ? 'pointer-events-none opacity-60' : ''}>
                <PeopleList contacts={contacts} loading={loading} onPick={startDirect} />
            </div>
        </Sheet>
    );
}

/** Who is in a group; its admins can rename it, add and remove people. Anyone can leave. */
export function GroupInfoSheet({ open, onClose, conversation, me }) {
    const { t } = useTranslation();
    const [adding, setAdding] = useState(false);
    const [q, setQ] = useState('');
    const [picked, setPicked] = useState([]);
    const [sectionIds, setSectionIds] = useState([]);
    const [title, setTitle] = useState(conversation?.name ?? '');
    const [notice, setNotice] = useState(!!conversation?.only_admins_post);
    const { loading, contacts, sections } = useContacts(open && adding, q, true);
    const [ask, confirmDialog] = useConfirm();

    useEffect(() => { setTitle(conversation?.name ?? ''); setNotice(!!conversation?.only_admins_post); }, [conversation?.id, conversation?.name, conversation?.only_admins_post]);
    useEffect(() => { if (!open) { setAdding(false); setPicked([]); setSectionIds([]); setQ(''); } }, [open]);
    if (!conversation) return null;
    const admin = conversation.is_admin;
    const automatic = !!conversation.system; // a school group: its members follow the school's records
    const opts = { preserveScroll: true, preserveState: true, only: ['active', 'conversations', 'flash'] };

    if (adding) {
        return (
            <Sheet open={open} onClose={onClose} onBack={() => setAdding(false)} title={t('chat.add_people')} testid="chat-add-members"
                footer={(
                    <button type="button" disabled={!picked.length && !sectionIds.length}
                        onClick={() => router.post(route('chat.members.store', conversation.id), { user_ids: picked, section_ids: sectionIds }, { ...opts, onSuccess: () => setAdding(false) })}
                        className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-brand-600 text-base font-semibold text-white disabled:opacity-50">
                        {t('chat.add')}{picked.length ? ` (${picked.length})` : ''}
                    </button>
                )}>
                {sections.length > 0 && (
                    <div className="flex flex-wrap gap-2 p-4">
                        {sections.map((s) => (
                            <button key={s.id} type="button" onClick={() => setSectionIds((v) => (v.includes(s.id) ? v.filter((x) => x !== s.id) : [...v, s.id]))} aria-pressed={sectionIds.includes(s.id)}
                                className={`min-h-[44px] rounded-full border-2 px-4 text-sm font-semibold ${sectionIds.includes(s.id) ? 'border-brand-600 bg-brand-600 text-white' : 'border-stone-300 text-stone-700 dark:border-stone-600 dark:text-stone-200'}`}>
                                {t('chat.parents_of_class', { name: s.name })}
                            </button>
                        ))}
                    </div>
                )}
                <SearchBox value={q} onChange={setQ} />
                <PeopleList contacts={contacts} loading={loading} selected={picked} exclude={conversation.members.map((m) => m.id)}
                    onPick={(p) => setPicked((v) => (v.includes(p.id) ? v.filter((x) => x !== p.id) : [...v, p.id]))} />
            </Sheet>
        );
    }

    return (
        <Sheet open={open} onClose={onClose} title={t('chat.group_info')} testid="chat-group-info">
            <div className="flex flex-col items-center gap-2 px-4 py-6">
                <ChatAvatar group system={conversation.system} size={84} />
                {admin && !automatic ? (
                    <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== conversation.name && router.patch(route('chat.groups.update', conversation.id), { title: title.trim(), only_admins_post: notice }, opts)}
                        aria-label={t('chat.group_name')} className="w-full max-w-xs rounded-lg border-2 border-transparent text-center text-xl font-semibold hover:border-stone-200 focus:border-brand-500 dark:bg-transparent dark:text-stone-100" />
                ) : (
                    <p className="text-xl font-semibold text-stone-900 dark:text-stone-100">{conversation.name}</p>
                )}
                <p className="text-sm text-stone-500 dark:text-stone-400">{conversation.subtitle}</p>
                {automatic && <p className="max-w-sm text-center text-sm text-stone-600 dark:text-stone-300" data-testid="chat-automatic-note">{t(`chat.system_about_${conversation.system}`)}</p>}
            </div>
            {admin && (
                <label className="flex min-h-[56px] items-center gap-3 border-y border-stone-100 px-4 dark:border-stone-800">
                    <input type="checkbox" checked={notice} onChange={(e) => { setNotice(e.target.checked); router.patch(route('chat.groups.update', conversation.id), automatic ? { only_admins_post: e.target.checked } : { title: title.trim() || conversation.name, only_admins_post: e.target.checked }, opts); }} className="h-6 w-6 rounded border-stone-400 text-brand-600" data-testid="chat-only-admins" />
                    <span className="text-base text-stone-800 dark:text-stone-100">{t('chat.only_admins_post')}</span>
                </label>
            )}
            {admin && !automatic && (
                <button type="button" onClick={() => setAdding(true)} className="flex min-h-[60px] w-full items-center gap-3 px-4 text-start text-base font-semibold text-brand-700 hover:bg-stone-100 dark:text-brand-300 dark:hover:bg-stone-800" data-testid="chat-add-members-button">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-600/10 text-2xl">+</span>
                    {t('chat.add_people')}
                </button>
            )}
            <ul className="pb-2">
                {conversation.members.map((m) => (
                    <li key={m.id} className="flex min-h-[60px] items-center gap-3 px-4">
                        <ChatAvatar id={m.id} name={m.name} photo={m.photo} size={42} />
                        <span className="min-w-0 flex-1 truncate text-base text-stone-900 dark:text-stone-100">{m.name}{m.id === me ? ` (${t('chat.you')})` : ''}</span>
                        {m.is_admin && <span className="rounded-full bg-brand-600/10 px-2 py-0.5 text-xs font-semibold text-brand-700 dark:text-brand-300">{t('chat.admin')}</span>}
                        {m.can_message && (
                            <button type="button" onClick={() => router.post(route('chat.direct'), { user_id: m.id })}
                                className="min-h-[40px] rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-900/30" data-testid={`chat-member-message-${m.id}`}>{t('chat.message_button')}</button>
                        )}
                        {admin && !automatic && m.id !== me && (
                            <button type="button" onClick={async () => (await ask({ tone: 'danger', title: t('chat.remove_confirm', { name: m.name }), confirmLabel: t('chat.remove') })) && router.delete(route('chat.members.destroy', [conversation.id, m.id]), opts)}
                                className="min-h-[40px] rounded-lg px-3 text-sm font-semibold text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30">{t('chat.remove')}</button>
                        )}
                    </li>
                ))}
            </ul>
            {!automatic && <div className="border-t border-stone-100 p-4 dark:border-stone-800">
                <button type="button" onClick={async () => (await ask({ tone: 'danger', title: t('chat.leave_confirm'), confirmLabel: t('chat.leave_group') })) && router.delete(route('chat.members.destroy', [conversation.id, me]))}
                    className="flex min-h-[48px] w-full items-center justify-center rounded-xl border-2 border-red-200 text-base font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-900/20" data-testid="chat-leave-group">
                    {t('chat.leave_group')}
                </button>
            </div>}
            {confirmDialog}
        </Sheet>
    );
}
