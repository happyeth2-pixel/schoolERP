import Composer from '@/Components/chat/Composer';
import MessageBubble, { rememberLocal } from '@/Components/chat/MessageBubble';
import { GroupInfoSheet, NewChatSheet } from '@/Components/chat/Sheets';
import { ChatAvatar, Ticks, dayLabel, isSameDay, listTime, preview } from '@/Components/chat/util';
import { useConfirm } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import {
    ArrowDownTrayIcon,
    ArrowLeftIcon,
    ArrowUturnLeftIcon,
    ChatBubbleOvalLeftEllipsisIcon,
    ChevronDownIcon,
    ClipboardDocumentIcon,
    MagnifyingGlassIcon,
    MegaphoneIcon,
    PencilIcon,
    PencilSquareIcon,
    TrashIcon,
    XMarkIcon,
} from '@heroicons/react/24/outline';
import { Head, router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const POLL_OPEN_MS = 4000;
const POLL_LIST_MS = 10000;
const visitOpts = { preserveState: true, preserveScroll: true, only: ['active', 'messages', 'conversations'] };

/** Fill the screen below the app's own top bar, so only the messages scroll (like a phone chat app). */
function useFillHeight() {
    const ref = useRef(null);
    const [h, setH] = useState(null);
    useLayoutEffect(() => {
        const fit = () => {
            const el = ref.current;
            if (!el) return;
            const top = el.getBoundingClientRect().top + window.scrollY;
            setH(Math.max(360, (window.visualViewport?.height ?? window.innerHeight) - top));
        };
        fit();
        window.addEventListener('resize', fit);
        window.visualViewport?.addEventListener('resize', fit);
        return () => { window.removeEventListener('resize', fit); window.visualViewport?.removeEventListener('resize', fit); };
    }, []);
    return [ref, h];
}

function errorText(e, t) {
    const d = e?.response?.data;
    if (d?.errors) return Object.values(d.errors).flat()[0];
    if (d?.message && e.response.status !== 500) return d.message;
    if (e?.response?.status === 413) return t('chat.too_big_for_server');
    if (!e?.response) return t('chat.no_connection');
    return t('chat.send_failed');
}

// ---------------------------------------------------------------- the list of chats

function ChatList({ conversations, activeId, onOpen, onNew }) {
    const { t, i18n } = useTranslation();
    const [q, setQ] = useState('');
    const shown = q.trim() ? conversations.filter((c) => c.name?.toLowerCase().includes(q.trim().toLowerCase())) : conversations;

    return (
        <div className="relative flex h-full flex-col bg-white dark:bg-stone-900" data-testid="chat-list">
            <div className="p-3">
                <label className="flex items-center gap-2 rounded-full bg-stone-100 px-4 dark:bg-stone-800">
                    <MagnifyingGlassIcon className="h-5 w-5 text-stone-500" aria-hidden="true" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('chat.search')} aria-label={t('chat.search')}
                        className="min-h-[44px] flex-1 border-0 bg-transparent px-0 text-base focus:ring-0 dark:text-stone-100" />
                </label>
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto pb-24">
                {shown.map((c) => {
                    const active = c.id === activeId;
                    return (
                        <li key={c.id}>
                            <button type="button" onClick={() => onOpen(c.id)} data-testid={`chat-row-${c.id}`}
                                className={`flex min-h-[72px] w-full items-center gap-3 px-3 py-2 text-start ${active ? 'bg-brand-600 text-white' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`}>
                                <ChatAvatar id={c.user_id ?? c.id} name={c.name} photo={c.photo} group={c.type === 'group'} system={c.system} size={52} />
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-baseline gap-2">
                                        <span className={`flex min-w-0 flex-1 items-center gap-1 text-base font-semibold ${active ? '' : 'text-stone-900 dark:text-stone-100'}`}>{c.channel && <MegaphoneIcon className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />}<span className="truncate">{c.name}</span></span>
                                        <span className={`flex shrink-0 items-center gap-1 text-xs ${active ? 'text-white/80' : 'text-stone-500 dark:text-stone-400'}`}>
                                            {c.last?.mine && <Ticks read={c.last.read} className={active ? '!text-white' : 'text-brand-600 dark:text-brand-300'} />}
                                            {listTime(c.last?.at ?? c.sort, i18n.language)}
                                        </span>
                                    </span>
                                    <span className="mt-0.5 flex items-center gap-2">
                                        <span className={`min-w-0 flex-1 truncate text-sm ${active ? 'text-white/85' : 'text-stone-500 dark:text-stone-400'}`}>
                                            {c.last ? (
                                                <>
                                                    {(c.last.mine || c.type === 'group') && <span className={active ? 'text-white' : 'text-brand-700 dark:text-brand-300'}>{c.last.mine ? t('chat.you') : c.last.sender?.split(' ')[0]}: </span>}
                                                    {preview(c.last, t)}
                                                </>
                                            ) : (c.subtitle || t('chat.no_messages_yet'))}
                                        </span>
                                        {c.unread > 0 && (
                                            <span className={`flex h-6 min-w-[1.5rem] shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold ${active ? 'bg-white text-brand-700' : 'bg-brand-600 text-white'}`} data-testid="chat-unread-badge">
                                                {c.unread > 999 ? '999+' : c.unread}
                                            </span>
                                        )}
                                    </span>
                                </span>
                            </button>
                        </li>
                    );
                })}
                {!conversations.length && (
                    <li className="px-6 py-10 text-center" data-testid="chat-empty">
                        <ChatBubbleOvalLeftEllipsisIcon className="mx-auto h-14 w-14 text-brand-600/60" aria-hidden="true" />
                        <p className="mt-3 text-lg font-semibold text-stone-900 dark:text-stone-100">{t('chat.empty_title')}</p>
                        <p className="mt-1 text-base text-stone-600 dark:text-stone-300">{t('chat.empty_hint')}</p>
                        <button type="button" onClick={onNew} className="mt-5 inline-flex min-h-[52px] items-center gap-2 rounded-xl bg-brand-600 px-6 text-base font-semibold text-white hover:bg-brand-700">
                            <PencilSquareIcon className="h-6 w-6" />{t('chat.start_chat')}
                        </button>
                    </li>
                )}
            </ul>
            <button type="button" onClick={onNew} aria-label={t('chat.new_chat')} title={t('chat.new_chat')} data-testid="chat-new"
                className="absolute bottom-5 end-5 flex h-16 w-16 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg shadow-brand-900/30 hover:bg-brand-700">
                <PencilIcon className="h-7 w-7" />
            </button>
        </div>
    );
}

// ---------------------------------------------------------------- one open chat

function MessageMenu({ menu, onClose, onReply, onEdit, onDelete, canEdit, canDelete }) {
    const { t } = useTranslation();
    if (!menu) return null;
    const { m, rect, mine } = menu;
    const top = Math.min(Math.max(rect.bottom + 6, 70), window.innerHeight - 260);
    const style = mine ? { top, right: Math.max(8, window.innerWidth - rect.right) } : { top, left: Math.max(8, rect.left) };
    const item = 'flex min-h-[48px] w-full items-center gap-3 px-4 text-start text-base text-stone-800 hover:bg-stone-100 dark:text-stone-100 dark:hover:bg-stone-700';

    return (
        <>
            <button type="button" className="fixed inset-0 z-40 cursor-default bg-black/10" aria-hidden="true" tabIndex={-1} onClick={onClose} />
            <div className="fixed z-50 w-56 overflow-hidden rounded-2xl border border-stone-200 bg-white py-1 shadow-2xl dark:border-stone-700 dark:bg-stone-800" style={style} role="menu" data-testid="chat-message-menu">
                {!m.deleted && !m.pending && <button type="button" role="menuitem" className={item} onClick={() => { onReply(m); onClose(); }}><ArrowUturnLeftIcon className="h-5 w-5" />{t('chat.reply')}</button>}
                {!m.deleted && m.body && (
                    <button type="button" role="menuitem" className={item} onClick={() => { navigator.clipboard?.writeText(m.body); onClose(); }}><ClipboardDocumentIcon className="h-5 w-5" />{t('chat.copy')}</button>
                )}
                {!m.deleted && m.file && !m.pending && (
                    <a role="menuitem" className={item} href={m.file.download} download onClick={onClose}><ArrowDownTrayIcon className="h-5 w-5" />{t('chat.download')}</a>
                )}
                {canEdit(m) && <button type="button" role="menuitem" className={item} onClick={() => { onEdit(m); onClose(); }}><PencilIcon className="h-5 w-5" />{t('chat.edit')}</button>}
                {canDelete(m) && <button type="button" role="menuitem" className={`${item} !text-red-700 dark:!text-red-400`} onClick={() => { onDelete(m); onClose(); }} data-testid="chat-delete"><TrashIcon className="h-5 w-5" />{t('chat.delete')}</button>}
            </div>
        </>
    );
}

function ImageViewer({ view, onClose }) {
    const { t } = useTranslation();
    if (!view) return null;
    const { m, src } = view;
    return (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/95" role="dialog" aria-modal="true" aria-label={t('chat.kind_photo')} onClick={onClose}>
            <div className="flex items-center justify-between p-2 text-white" onClick={(e) => e.stopPropagation()}>
                <button type="button" onClick={onClose} className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-white/10" aria-label={t('common.close')}><XMarkIcon className="h-7 w-7" /></button>
                <span className="truncate px-2 text-sm">{m.sender?.name}</span>
                <a href={m.file.download} download className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-white/10" aria-label={t('chat.download')}><ArrowDownTrayIcon className="h-7 w-7" /></a>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center p-2">
                <img src={src || m.file.url} alt="" className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
            </div>
        </div>
    );
}

let tmpSeq = 0;
const kindOf = (file) => (file.type.startsWith('image/') && !file.type.includes('svg') ? 'image' : file.type.startsWith('video/') ? 'video' : 'file');

function Conversation({ active, initial, me, maxUploadMb, onBack, onListRefresh, onRead }) {
    const { t, i18n } = useTranslation();
    const [messages, setMessages] = useState(initial);
    const [othersRead, setOthersRead] = useState(active.others_read_up_to);
    const [hasMore, setHasMore] = useState(initial.length >= 50);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [replyTo, setReplyTo] = useState(null);
    const [editing, setEditing] = useState(null);
    const [menu, setMenu] = useState(null);
    const [viewer, setViewer] = useState(null);
    const [toast, setToast] = useState(null);
    const [newBelow, setNewBelow] = useState(0);
    const [atBottom, setAtBottom] = useState(true);
    const [highlight, setHighlight] = useState(null);
    const [infoOpen, setInfoOpen] = useState(false);
    const [ask, confirmDialog] = useConfirm();
    const scroller = useRef(null);
    const sync = useRef(new Date().toISOString());
    const readSent = useRef(active.last_read);
    const uploads = useRef({});
    const firstUnread = useRef(initial.find((m) => m.id > active.last_read && m.sender?.id !== me)?.id ?? null);
    const isGroup = active.type === 'group';

    const realIds = messages.filter((m) => typeof m.id === 'number').map((m) => m.id);
    const lastId = realIds.length ? Math.max(...realIds) : 0;
    const firstId = realIds.length ? Math.min(...realIds) : 0;

    const upsert = useCallback((incoming, replaceId = null) => {
        setMessages((list) => {
            let next = list;
            if (replaceId != null) next = next.filter((m) => m.id !== replaceId);
            const i = next.findIndex((m) => m.id === incoming.id);
            if (i >= 0) {
                next = next.slice();
                next[i] = { ...incoming };
                return next;
            }
            return [...next, incoming].sort((a, b) => (typeof a.id === 'number' ? a.id : Infinity) - (typeof b.id === 'number' ? b.id : Infinity));
        });
    }, []);

    const nearBottom = () => {
        const el = scroller.current;
        return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    };
    const toBottom = (smooth = false) => {
        const el = scroller.current;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
        setNewBelow(0);
    };

    // open at the first unread message (with a marker), otherwise at the newest
    useLayoutEffect(() => {
        const el = scroller.current;
        if (!el) return;
        const target = firstUnread.current && el.querySelector('[data-unread-marker]');
        if (target) target.scrollIntoView({ block: 'start' });
        else el.scrollTop = el.scrollHeight;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // photos and videos get their height only once loaded: while the person is at the newest message, stay there
    const content = useRef(null);
    const stick = useRef(!firstUnread.current);
    useEffect(() => {
        if (!content.current || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(() => { if (stick.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; });
        ro.observe(content.current);
        return () => ro.disconnect();
    }, []);

    // keep the view at the bottom when new messages arrive while reading the newest
    const prevLast = useRef(lastId);
    useLayoutEffect(() => {
        if (lastId > prevLast.current) {
            const newest = messages[messages.length - 1];
            if (atBottom || newest?.sender?.id === me) toBottom(true);
            else setNewBelow((n) => n + 1);
        }
        prevLast.current = lastId;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lastId]);

    // mark as read (what is visible at the bottom), and tell the header's counter
    useEffect(() => {
        if (document.visibilityState !== 'visible' || !atBottom) return;
        const theirs = messages.filter((m) => typeof m.id === 'number' && m.sender?.id !== me).map((m) => m.id);
        const upTo = theirs.length ? Math.max(...theirs) : 0;
        if (upTo > readSent.current) {
            readSent.current = upTo;
            window.axios.post(route('chat.read', active.id), { up_to: upTo }).then(() => {
                onRead(active.id);
                window.dispatchEvent(new Event('chat:unread-changed'));
            }).catch(() => {});
        }
    }, [messages, atBottom, active.id, me, onRead]);

    // new messages: the live channel if there is one, and a light check every few seconds either way
    const poll = useCallback(() => {
        if (document.hidden) return;
        const since = sync.current;
        window.axios.get(route('chat.messages', active.id), { params: { after: lastIdRef.current || undefined, since } }).then((r) => {
            sync.current = r.data.server_time;
            r.data.messages.forEach((m) => upsert(m));
            r.data.changed.forEach((m) => upsert(m));
            setOthersRead((v) => Math.max(v, r.data.others_read_up_to));
        }).catch(() => {});
    }, [active.id, upsert]);
    const lastIdRef = useRef(lastId);
    lastIdRef.current = lastId;

    useEffect(() => {
        const timer = setInterval(poll, POLL_OPEN_MS);
        const onVis = () => !document.hidden && poll();
        document.addEventListener('visibilitychange', onVis);
        let channel;
        const onMessage = (e) => { if (e.conversation_id === active.id) upsert(e.message); onListRefresh(); };
        const onReadEvt = (e) => { if (e.conversation_id === active.id && e.user_id !== me) setOthersRead((v) => Math.max(v, e.up_to)); };
        if (window.Echo && me) {
            channel = window.Echo.private(`App.Models.User.${me}`);
            channel.listen('.chat.message', onMessage);
            channel.listen('.chat.read', onReadEvt);
        }
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVis);
            channel?.stopListening('.chat.message', onMessage);
            channel?.stopListening('.chat.read', onReadEvt);
        };
    }, [poll, active.id, me, upsert, onListRefresh]);

    const onScroll = () => {
        const el = scroller.current;
        if (!el) return;
        const bottom = nearBottom();
        stick.current = bottom;
        setAtBottom(bottom);
        if (bottom) setNewBelow(0);
        if (el.scrollTop < 120 && hasMore && !loadingOlder && firstId) {
            setLoadingOlder(true);
            const before = el.scrollHeight;
            window.axios.get(route('chat.messages', active.id), { params: { before: firstId } }).then((r) => {
                const older = r.data.messages;
                setHasMore(older.length >= 50);
                setMessages((list) => [...older.filter((o) => !list.some((m) => m.id === o.id)), ...list]);
                requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop += scroller.current.scrollHeight - before; });
            }).finally(() => setLoadingOlder(false));
        }
    };

    const showError = (text) => {
        setToast(text);
        setTimeout(() => setToast((v) => (v === text ? null : v)), 6000);
    };

    // ---- sending
    const mine = (extra) => ({ id: `tmp-${++tmpSeq}`, pending: true, at: new Date().toISOString(), sender: { id: me }, edited: false, deleted: false, reply: replyTo ? { id: replyTo.id, sender: replyTo.sender?.name, kind: replyTo.kind, body: replyTo.body, file_name: replyTo.file?.name } : null, ...extra });

    const sendText = (body) => {
        if (editing) {
            const target = editing;
            setEditing(null);
            upsert({ ...target, body, edited: true });
            window.axios.patch(route('chat.messages.update', target.id), { body }).then((r) => upsert(r.data.message)).catch((e) => { upsert(target); showError(errorText(e, t)); });
            return;
        }
        const tmp = mine({ kind: 'text', body, file: null });
        const reply = replyTo;
        setReplyTo(null);
        upsert(tmp);
        requestAnimationFrame(() => toBottom());
        window.axios.post(route('chat.send', active.id), { body, reply_to_id: reply?.id ?? null })
            .then((r) => { upsert(r.data.message, tmp.id); onListRefresh(); })
            .catch((e) => { upsert({ ...tmp, pending: false, failed: true }); showError(errorText(e, t)); });
    };

    const upload = (file, extra = {}) => {
        const kind = extra.voice ? 'audio' : kindOf(file);
        const url = URL.createObjectURL(file);
        const tmp = mine({ kind, body: null, progress: 0, file: { url, download: url, name: file.name, size: file.size, duration: extra.duration ?? null } });
        const reply = replyTo;
        setReplyTo(null);
        upsert(tmp);
        requestAnimationFrame(() => toBottom());
        const form = new FormData();
        form.append('file', file);
        if (extra.voice) { form.append('voice', '1'); form.append('duration', String(extra.duration ?? 0)); }
        if (reply) form.append('reply_to_id', reply.id);
        const ctrl = new AbortController();
        uploads.current[tmp.id] = ctrl;
        window.axios.post(route('chat.send', active.id), form, {
            signal: ctrl.signal,
            onUploadProgress: (p) => p.total && setMessages((list) => list.map((m) => (m.id === tmp.id ? { ...m, progress: Math.min(99, Math.round((p.loaded / p.total) * 100)), sent: Math.min(file.size, p.loaded) } : m))),
        }).then((r) => { rememberLocal(r.data.message.id, url); upsert(r.data.message, tmp.id); onListRefresh(); })
            .catch((e) => {
                if (e?.name === 'CanceledError') { setMessages((list) => list.filter((m) => m.id !== tmp.id)); return; }
                upsert({ ...tmp, pending: false, failed: true, progress: null });
                showError(errorText(e, t));
            })
            .finally(() => { delete uploads.current[tmp.id]; });
    };

    const remove = async (m) => {
        if (typeof m.id !== 'number') {
            uploads.current[m.id]?.abort();
            setMessages((list) => list.filter((x) => x.id !== m.id));
            return;
        }
        const ok = await ask({ tone: 'danger', title: t('chat.delete_confirm'), body: t('chat.delete_confirm_hint'), confirmLabel: t('chat.delete') });
        if (!ok) return;
        window.axios.delete(route('chat.messages.destroy', m.id)).then((r) => { upsert(r.data.message); onListRefresh(); }).catch((e) => showError(errorText(e, t)));
    };

    const canEdit = (m) => m.sender?.id === me && m.kind === 'text' && !m.deleted && typeof m.id === 'number' && Date.now() - new Date(m.at) < 2 * 86400000;
    // my own messages anywhere; in a private chat any message (either person can remove it); in a group, admins
    const canDelete = (m) => !m.deleted && (m.sender?.id === me || !isGroup || active.is_admin);

    const jumpTo = (id) => {
        const el = scroller.current?.querySelector(`[data-message-id="${id}"]`);
        if (!el) return;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setHighlight(id);
        setTimeout(() => setHighlight(null), 1600);
    };

    const rows = [];
    messages.forEach((m, i) => {
        const prev = messages[i - 1];
        if (!prev || !isSameDay(prev.at, m.at)) {
            rows.push(<div key={`d-${m.id}`} className="flex justify-center py-2"><span className="rounded-full bg-black/25 px-3 py-1 text-xs font-semibold text-white backdrop-blur dark:bg-white/15">{dayLabel(m.at, i18n.language, t)}</span></div>);
        }
        if (m.id === firstUnread.current) {
            rows.push(<div key="unread" data-unread-marker className="my-2 bg-white/70 py-1 text-center text-sm font-semibold text-brand-700 dark:bg-stone-900/60 dark:text-brand-300">{t('chat.unread_messages')}</div>);
        }
        const isMine = m.sender?.id === me;
        const showName = isGroup && !isMine && (!prev || prev.sender?.id !== m.sender?.id || !isSameDay(prev.at, m.at));
        rows.push(
            <div key={m.id} className={prev && prev.sender?.id === m.sender?.id && isSameDay(prev.at, m.at) ? 'mt-0.5' : 'mt-2'}>
                <MessageBubble m={m} mine={isMine} deletedByMe={m.deleted_by === me} showName={showName} read={typeof m.id === 'number' && othersRead >= m.id} highlight={highlight === m.id}
                    onMenu={(msg, el) => setMenu({ m: msg, rect: el.getBoundingClientRect(), mine: isMine })}
                    onOpenImage={(msg, src) => setViewer({ m: msg, src })} onJumpTo={jumpTo} onCancelUpload={remove} />
            </div>,
        );
    });

    const readonly = !active.can_post ? (active.only_admins_post ? t('chat.only_admins_can_post') : t('chat.cannot_post_here')) : null;

    return (
        <div className="flex h-full min-w-0 flex-1 flex-col" data-testid="chat-conversation">
            <div className="flex min-h-[60px] items-center gap-2 border-b border-stone-200 bg-white px-1 dark:border-stone-700 dark:bg-stone-900">
                <button type="button" onClick={onBack} className="flex h-12 w-12 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800 md:hidden" aria-label={t('chat.back_to_chats')} data-testid="chat-back">
                    <ArrowLeftIcon className="h-6 w-6" />
                </button>
                <button type="button" onClick={() => isGroup && setInfoOpen(true)} className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1 text-start ${isGroup ? 'hover:bg-stone-100 dark:hover:bg-stone-800' : 'cursor-default'}`} data-testid="chat-header">
                    <ChatAvatar id={active.user_id ?? active.id} name={active.name} photo={active.photo} group={isGroup} system={active.system} size={42} />
                    <span className="min-w-0">
                        <span className="block truncate text-base font-semibold text-stone-900 dark:text-stone-100">{active.name}</span>
                        <span className="block truncate text-sm text-stone-500 dark:text-stone-400">{isGroup ? `${active.subtitle} · ${t('chat.tap_for_info')}` : active.subtitle}</span>
                    </span>
                </button>
            </div>

            <div className="relative min-h-0 flex-1">
                <div ref={scroller} onScroll={onScroll} className="chat-wallpaper absolute inset-0 overflow-y-auto overscroll-contain pb-3 pt-1" data-testid="chat-messages">
                    {loadingOlder && <p className="py-2 text-center text-sm text-stone-500">{t('chat.loading')}</p>}
                    {!messages.length && (
                        <div className="flex h-full items-center justify-center p-6">
                            <p className="max-w-xs rounded-2xl bg-white/80 px-5 py-4 text-center text-base text-stone-700 shadow-sm dark:bg-stone-800/80 dark:text-stone-200">{t('chat.say_hello')}</p>
                        </div>
                    )}
                    <div ref={content}>{rows}</div>
                </div>
                {(!atBottom || newBelow > 0) && (
                    <button type="button" onClick={() => toBottom(true)} className="absolute bottom-4 end-4 flex h-12 w-12 items-center justify-center rounded-full bg-white text-stone-700 shadow-lg dark:bg-stone-800 dark:text-stone-200" aria-label={t('chat.to_newest')}>
                        <ChevronDownIcon className="h-6 w-6" />
                        {newBelow > 0 && <span className="absolute -top-2 flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-brand-600 px-1 text-xs font-bold text-white">{newBelow}</span>}
                    </button>
                )}
                {toast && (
                    <div role="alert" className="absolute inset-x-3 bottom-3 mx-auto max-w-md rounded-xl bg-stone-900/95 px-4 py-3 text-sm font-medium text-white shadow-xl dark:bg-stone-100 dark:text-stone-900" data-testid="chat-toast">
                        {toast}
                    </div>
                )}
            </div>

            <Composer
                disabledReason={readonly}
                disabledAction={readonly && active.ask ? { label: t('chat.write_to', { name: active.ask.name }), onClick: () => router.post(route('chat.direct'), { user_id: active.ask.id }) } : null}
                maxUploadMb={maxUploadMb}
                replyTo={replyTo}
                editing={editing}
                onCancelReply={() => setReplyTo(null)}
                onCancelEdit={() => setEditing(null)}
                onSendText={sendText}
                onSendFiles={(files) => files.forEach((f) => upload(f))}
                onSendVoice={(file, duration) => upload(file, { voice: true, duration })}
                onError={showError}
            />

            <MessageMenu menu={menu} onClose={() => setMenu(null)} onReply={(m) => { setEditing(null); setReplyTo(m); }} onEdit={(m) => { setReplyTo(null); setEditing(m); }} onDelete={remove} canEdit={canEdit} canDelete={canDelete} />
            <ImageViewer view={viewer} onClose={() => setViewer(null)} />
            {isGroup && <GroupInfoSheet open={infoOpen} onClose={() => setInfoOpen(false)} conversation={active} me={me} />}
            {confirmDialog}
        </div>
    );
}

// ---------------------------------------------------------------- the page

export default function ChatIndex({ conversations: initialList, active, messages, maxUploadMb, canCreateGroups }) {
    const { t } = useTranslation();
    const { auth } = usePage().props;
    const me = auth.user.id;
    const [list, setList] = useState(initialList);
    const [newOpen, setNewOpen] = useState(false);
    const [boxRef, height] = useFillHeight();
    const openedFromList = useRef(false);
    useEffect(() => { if (!active) openedFromList.current = false; }, [active]);

    useEffect(() => setList(initialList), [initialList]);

    const refreshList = useMemo(() => {
        let h;
        return () => {
            clearTimeout(h);
            h = setTimeout(() => window.axios.get(route('chat.list')).then((r) => setList(r.data.conversations)).catch(() => {}), 300);
        };
    }, []);

    useEffect(() => {
        const timer = setInterval(() => !document.hidden && refreshList(), POLL_LIST_MS);
        let channel;
        const onAny = () => refreshList();
        if (window.Echo) {
            channel = window.Echo.private(`App.Models.User.${me}`);
            channel.listen('.chat.conversation', onAny);
            if (!active) channel.listen('.chat.message', onAny);
        }
        return () => {
            clearInterval(timer);
            channel?.stopListening('.chat.conversation', onAny);
            if (!active) channel?.stopListening('.chat.message', onAny);
        };
    }, [me, refreshList, active]);

    const onRead = useCallback((id) => setList((l) => l.map((c) => (c.id === id ? { ...c, unread: 0 } : c))), []);
    // Back must not pile up: list -> chat adds ONE history entry, the chat's own back arrow takes it off again
    // (instead of adding the list a second time), and switching chats on a wide screen swaps the entry. So from
    // any chat the phone's Back goes to the list, and from the list straight to where the person came from.
    const open = (id) => {
        if (!active) openedFromList.current = true;
        router.get(route('chat.show', id), {}, { ...visitOpts, replace: !!active });
    };
    const back = () => {
        if (openedFromList.current) {
            openedFromList.current = false;
            window.history.back();
        } else {
            router.get(route('chat.index'), {}, { ...visitOpts, replace: true });
        }
    };

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('chat.title')}</h2>}>
            <Head title={active ? `${active.name} · ${t('chat.title')}` : t('chat.title')} />
            <div ref={boxRef} style={height ? { height } : undefined} className="flex overflow-hidden border-t border-stone-200 dark:border-stone-700">
                <div className={`h-full w-full shrink-0 border-e border-stone-200 dark:border-stone-700 md:w-[340px] lg:w-[380px] ${active ? 'hidden md:block' : 'block'}`}>
                    <ChatList conversations={list} activeId={active?.id} onOpen={open} onNew={() => setNewOpen(true)} />
                </div>
                {active ? (
                    <Conversation key={active.id} active={active} initial={messages} me={me} maxUploadMb={maxUploadMb} onBack={back} onListRefresh={refreshList} onRead={onRead} />
                ) : (
                    <div className="chat-wallpaper hidden flex-1 items-center justify-center md:flex">
                        <span className="rounded-full bg-black/25 px-4 py-1.5 text-sm font-semibold text-white dark:bg-white/15">{t('chat.choose_chat')}</span>
                    </div>
                )}
            </div>
            <NewChatSheet open={newOpen} onClose={() => setNewOpen(false)} canCreateGroups={canCreateGroups} />
        </AuthenticatedLayout>
    );
}
