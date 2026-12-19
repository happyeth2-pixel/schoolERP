import { ArrowDownTrayIcon, DocumentIcon, EllipsisVerticalIcon, FilmIcon, NoSymbolIcon, PauseIcon, PhotoIcon, PlayIcon, XMarkIcon } from '@heroicons/react/24/solid';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NAME_COLOURS, Ticks, colourFor, formatDuration, formatSize, preview, timeOf } from './util';

/** A voice note: big play button, a bar you can tap to jump, and the time. */
export function VoicePlayer({ src, duration, mine }) {
    const ref = useRef(null);
    const [playing, setPlaying] = useState(false);
    const [pos, setPos] = useState(0);
    const [len, setLen] = useState(duration || 0);

    useEffect(() => {
        const a = ref.current;
        if (!a) return undefined;
        const onTime = () => setPos(a.currentTime);
        const onMeta = () => { if (Number.isFinite(a.duration) && a.duration > 0) setLen(a.duration); };
        const onEnd = () => { setPlaying(false); setPos(0); };
        a.addEventListener('timeupdate', onTime);
        a.addEventListener('loadedmetadata', onMeta);
        a.addEventListener('durationchange', onMeta);
        a.addEventListener('ended', onEnd);
        a.addEventListener('pause', () => setPlaying(false));
        a.addEventListener('play', () => setPlaying(true));
        return () => {
            a.removeEventListener('timeupdate', onTime);
            a.removeEventListener('loadedmetadata', onMeta);
            a.removeEventListener('durationchange', onMeta);
            a.removeEventListener('ended', onEnd);
        };
    }, []);

    const toggle = () => {
        const a = ref.current;
        if (!a) return;
        if (a.paused) {
            // only one voice note plays at a time, like a phone
            document.querySelectorAll('audio[data-chat-voice]').forEach((o) => { if (o !== a) o.pause(); });
            a.play().catch(() => {});
        } else {
            a.pause();
        }
    };
    const seek = (e) => {
        const a = ref.current;
        if (!a || !len) return;
        const r = e.currentTarget.getBoundingClientRect();
        a.currentTime = Math.min(len, Math.max(0, ((e.clientX - r.left) / r.width) * len));
        setPos(a.currentTime);
    };
    const pct = len ? Math.min(100, (pos / len) * 100) : 0;

    return (
        <div className="flex w-60 max-w-full items-center gap-3 py-1">
            <audio ref={ref} src={src} preload="metadata" data-chat-voice />
            <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${mine ? 'bg-brand-600 text-white dark:bg-white dark:text-brand-700' : 'bg-brand-600 text-white'}`}>
                {playing ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="ms-0.5 h-6 w-6" />}
            </button>
            <div className="min-w-0 flex-1">
                <div role="slider" aria-valuemin={0} aria-valuemax={Math.round(len)} aria-valuenow={Math.round(pos)} tabIndex={0} onClick={seek}
                    className="relative h-6 cursor-pointer">
                    <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-current opacity-20" />
                    <div className="absolute start-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-brand-600 dark:bg-current" style={{ width: `${pct}%` }} />
                    <div className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-600 dark:bg-current" style={{ left: `${pct}%` }} />
                </div>
                <p className="text-xs opacity-70">{formatDuration(playing || pos ? pos : len)}</p>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------- photos, videos and files: load on tap

// Like Telegram, a photo, video or file someone else sent is not loaded until the person taps the download
// button (saves mobile data); what was loaded once is remembered on this device. My own are shown at once.
const loadedHere = new Map(); // message id -> object URL of the file in this tab
const SEEN_KEY = 'chat:downloaded';
const seen = () => {
    try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch { return new Set(); }
};
function markSeen(id) {
    try {
        const list = [...seen()].filter((x) => x !== id);
        list.push(id);
        localStorage.setItem(SEEN_KEY, JSON.stringify(list.slice(-1000)));
    } catch { /* private mode: just not remembered */ }
}
/** The file I just sent is already on this device: show it from memory instead of downloading it again. */
export function rememberLocal(id, url) {
    loadedHere.set(id, url);
    markSeen(id);
}

function useDownload(m, auto) {
    const ready = loadedHere.get(m.id) ?? (auto || seen().has(m.id) ? m.file?.url : null);
    const [src, setSrc] = useState(ready);
    const [progress, setProgress] = useState(null); // 0-100 while downloading
    const [got, setGot] = useState(0);
    const ctrl = useRef(null);

    useEffect(() => { if (ready && ready !== src) setSrc(ready); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

    const start = (e) => {
        e?.stopPropagation();
        if (progress != null || !m.file) return;
        ctrl.current = new AbortController();
        setProgress(0);
        setGot(0);
        window.axios.get(m.file.url, {
            responseType: 'blob',
            signal: ctrl.current.signal,
            onDownloadProgress: (p) => {
                setGot(p.loaded);
                setProgress(Math.min(100, Math.round((p.loaded / (p.total || m.file.size || p.loaded || 1)) * 100)));
            },
        }).then((r) => {
            const url = URL.createObjectURL(r.data);
            rememberLocal(m.id, url);
            setSrc(url);
        }).catch(() => {}).finally(() => setProgress(null));
    };
    const cancel = (e) => { e?.stopPropagation(); ctrl.current?.abort(); };

    return { src, progress, got, start, cancel };
}

/** Telegram's round progress: a spinning ring that fills up, with a cross to stop. */
function ProgressRing({ value, onCancel, label, size = 56, dark = true }) {
    const r = 21;
    const c = 2 * Math.PI * r;
    return (
        <button type="button" onClick={onCancel} aria-label={label} title={label} data-testid="chat-progress"
            className={`relative flex shrink-0 items-center justify-center rounded-full ${dark ? 'bg-black/50 text-white' : 'bg-brand-600 text-white'}`}
            style={{ width: size, height: size }}>
            <span className="absolute inset-0 animate-[spin_1.6s_linear_infinite]">
                <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90" aria-hidden="true">
                    <circle cx="24" cy="24" r={r} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                    <circle cx="24" cy="24" r={r} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"
                        strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(4, value ?? 0) / 100)} className="transition-[stroke-dashoffset] duration-200" />
                </svg>
            </span>
            <XMarkIcon className="relative h-6 w-6" />
        </button>
    );
}

const sizeChip = (done, total) => (done != null ? `${formatSize(done)} / ${formatSize(total)}` : formatSize(total));

/** A photo or video: a placeholder with a big download button until loaded; progress while sending or loading. */
function Media({ m, mine, onOpen, onCancelUpload }) {
    const { t } = useTranslation();
    const dl = useDownload(m, mine);
    const uploading = m.pending && m.progress != null;
    const busy = uploading || dl.progress != null;
    const done = uploading ? m.sent ?? Math.round(((m.progress ?? 0) / 100) * (m.file.size || 0)) : dl.progress != null ? dl.got : null;
    const isVideo = m.kind === 'video';

    if (!dl.src && !uploading) {
        const Icon = isVideo ? FilmIcon : PhotoIcon;
        return (
            <div className="relative flex h-48 w-64 max-w-full items-center justify-center rounded-xl bg-gradient-to-br from-stone-300 to-stone-400 dark:from-stone-700 dark:to-stone-600" data-testid="chat-media-placeholder">
                <Icon className="absolute h-24 w-24 text-white/25" aria-hidden="true" />
                <span className="absolute start-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-xs font-medium text-white">{sizeChip(done, m.file.size)}</span>
                {dl.progress != null ? (
                    <ProgressRing value={dl.progress} onCancel={dl.cancel} label={t('common.cancel')} />
                ) : (
                    <button type="button" onClick={dl.start} aria-label={t('chat.tap_to_download')} title={t('chat.tap_to_download')} data-testid="chat-download"
                        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/60">
                        <ArrowDownTrayIcon className="h-7 w-7" />
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="relative">
            {isVideo ? (
                <video src={dl.src} controls={!busy} preload="metadata" playsInline className="max-h-80 w-full max-w-sm rounded-xl bg-black" />
            ) : (
                <button type="button" onClick={() => !busy && onOpen?.(m, dl.src)} className="block">
                    <img src={dl.src} alt={m.file.name || t('chat.kind_photo')} loading="lazy"
                        className={`max-h-80 min-h-[120px] min-w-[160px] max-w-full rounded-xl bg-stone-200 object-cover dark:bg-stone-700 ${busy ? 'brightness-75' : ''}`} />
                </button>
            )}
            {busy && (
                <>
                    <span className="absolute start-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-xs font-medium text-white">{sizeChip(done, m.file.size)}</span>
                    <span className="absolute inset-0 flex items-center justify-center">
                        <ProgressRing value={uploading ? m.progress : dl.progress} onCancel={uploading ? () => onCancelUpload?.(m) : dl.cancel} label={t('common.cancel')} />
                    </span>
                </>
            )}
        </div>
    );
}

/** A document: round button on the left -- download, then progress, then the file icon (tap to save it). */
function FileRow({ m, mine, onCancelUpload }) {
    const { t } = useTranslation();
    const dl = useDownload(m, mine);
    const uploading = m.pending && m.progress != null;
    const file = m.file;
    const save = () => {
        const a = document.createElement('a');
        a.href = dl.src?.startsWith('blob:') ? dl.src : file.download;
        a.download = file.name || 'file';
        document.body.appendChild(a);
        a.click();
        a.remove();
    };
    const done = uploading ? m.sent ?? Math.round(((m.progress ?? 0) / 100) * (file.size || 0)) : dl.progress != null ? dl.got : null;

    let button;
    if (uploading) button = <ProgressRing value={m.progress} onCancel={() => onCancelUpload?.(m)} label={t('common.cancel')} size={48} dark={false} />;
    else if (dl.progress != null) button = <ProgressRing value={dl.progress} onCancel={dl.cancel} label={t('common.cancel')} size={48} dark={false} />;
    else if (dl.src) {
        button = (
            <button type="button" onClick={save} aria-label={t('chat.download')} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                <DocumentIcon className="h-6 w-6" />
            </button>
        );
    } else {
        button = (
            <button type="button" onClick={dl.start} aria-label={t('chat.tap_to_download')} data-testid="chat-download" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white hover:bg-brand-700">
                <ArrowDownTrayIcon className="h-6 w-6" />
            </button>
        );
    }

    return (
        <div className="flex max-w-[16rem] items-center gap-3 py-1 pe-6">
            {button}
            <button type="button" onClick={dl.src && !uploading ? save : dl.start} className="min-w-0 text-start">
                <span className="block truncate text-[15px] font-semibold">{file.name}</span>
                <span className="block text-xs opacity-70">{sizeChip(done, file.size)}</span>
            </button>
        </div>
    );
}

/**
 * One message. Mine on the right (main colour), others on the left (white). Long-press (phones) or right-click
 * (computers) opens the actions; the small time and ticks sit inside the bubble, like the chat apps people know.
 */
export default function MessageBubble({ m, mine, deletedByMe, showName, read, onMenu, onOpenImage, onJumpTo, onCancelUpload, highlight }) {
    const { t, i18n } = useTranslation();
    const time = timeOf(m.at, i18n.language);
    const media = !m.deleted && (m.kind === 'image' || m.kind === 'video') && m.file;
    const longPress = useRef(null);
    const bubble = useRef(null);
    const hasFile = !m.deleted && m.file && m.kind !== 'audio';

    const startPress = (e) => {
        if (e.pointerType === 'mouse') return;
        longPress.current = setTimeout(() => onMenu?.(m, e.currentTarget), 480);
    };
    const endPress = () => clearTimeout(longPress.current);

    const meta = (
        <span className={`float-end ms-2 mt-1.5 inline-flex translate-y-1 items-center gap-1 whitespace-nowrap text-[11px] leading-none ${media && !m.body ? 'rounded-full bg-black/45 px-1.5 py-1 text-white' : mine ? 'text-brand-700/70 dark:text-white/70' : 'text-stone-500 dark:text-stone-400'}`}>
            {m.edited && !m.deleted && <span>{t('chat.edited')}</span>}
            {time}
            {mine && <Ticks read={read} pending={m.pending} failed={m.failed} />}
        </span>
    );

    return (
        <div className={`flex ${mine ? 'justify-end' : 'justify-start'} px-2 sm:px-4`} data-message-id={m.id}>
            <div
                ref={bubble}
                onContextMenu={(e) => { e.preventDefault(); onMenu?.(m, e.currentTarget); }}
                onPointerDown={startPress}
                onPointerUp={endPress}
                onPointerLeave={endPress}
                onPointerMove={endPress}
                className={`group relative max-w-[85%] select-text rounded-2xl text-[15px] leading-snug shadow-sm sm:max-w-[70%] ${media ? 'overflow-hidden p-1' : 'px-3 py-1.5'} ${
                    mine
                        ? 'rounded-ee-md bg-brand-100 text-stone-900 dark:bg-brand-700 dark:text-white'
                        : 'rounded-es-md bg-white text-stone-900 dark:bg-stone-800 dark:text-stone-100'
                } ${highlight ? 'ring-4 ring-gold-400/70' : ''}`}
            >
                {showName && !mine && m.sender && (
                    <p className={`mb-0.5 text-sm font-semibold ${media ? 'px-2 pt-1' : ''} ${colourFor(m.sender.id, NAME_COLOURS)}`}>{m.sender.name}</p>
                )}

                {m.reply && !m.deleted && (
                    <button type="button" onClick={() => onJumpTo?.(m.reply.id)}
                        className={`mb-1 block w-full rounded-lg border-s-[3px] border-brand-600 bg-brand-600/10 px-2 py-1 text-start dark:border-white/80 dark:bg-white/10 ${media ? 'mx-1 w-[calc(100%-0.5rem)]' : ''}`}>
                        <span className="block truncate text-sm font-semibold text-brand-700 dark:text-white">{m.reply.sender}</span>
                        <span className="block truncate text-sm opacity-80">{preview({ ...m.reply, deleted: !m.reply.body && !m.reply.file_name && m.reply.kind === 'text' }, t)}</span>
                    </button>
                )}

                {/* the three dots: Save / Reply / Delete -- always on photos and files, on hover for text */}
                {!m.deleted && !m.pending && onMenu && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onMenu(m, bubble.current); }} aria-label={t('chat.more_actions')} title={t('chat.more_actions')} data-testid="chat-more"
                        className={`absolute end-1 top-1 z-10 flex h-8 w-8 items-center justify-center rounded-full ${media ? 'bg-black/45 text-white' : 'text-stone-500 hover:bg-black/5 dark:text-stone-300'} ${hasFile ? '' : 'opacity-0 focus:opacity-100 group-hover:opacity-100'}`}>
                        <EllipsisVerticalIcon className="h-5 w-5" />
                    </button>
                )}

                {m.deleted ? (
                    <p className="flex items-center gap-1.5 italic opacity-70" data-testid="chat-deleted">
                        <NoSymbolIcon className="h-4 w-4" aria-hidden="true" />
                        {deletedByMe ? t('chat.you_deleted') : t('chat.deleted_message')}
                        {meta}
                    </p>
                ) : (
                    <>
                        {media && <Media m={m} mine={mine} onOpen={onOpenImage} onCancelUpload={onCancelUpload} />}
                        {m.kind === 'audio' && m.file && <VoicePlayer src={m.file.url} duration={m.file.duration} mine={mine} />}
                        {m.kind === 'file' && m.file && <FileRow m={m} mine={mine} onCancelUpload={onCancelUpload} />}
                        {m.pending && m.progress != null && m.kind === 'audio' && (
                            <div className="mx-1 mt-1 h-1.5 overflow-hidden rounded-full bg-black/10"><div className="h-full bg-brand-600 transition-all" style={{ width: `${m.progress}%` }} /></div>
                        )}
                        {m.body ? (
                            <p className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${media ? 'px-2 pb-1 pt-1' : 'pe-5'}`}>
                                {m.body}
                                {meta}
                            </p>
                        ) : (
                            <div className={media ? 'absolute bottom-2 end-2' : 'clear-both -mt-1 flow-root'}>{meta}</div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
