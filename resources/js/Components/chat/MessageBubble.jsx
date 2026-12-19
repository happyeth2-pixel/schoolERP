import { ArrowDownTrayIcon, DocumentIcon, NoSymbolIcon, PauseIcon, PlayIcon } from '@heroicons/react/24/solid';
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

function FileRow({ file, progress }) {
    return (
        <a href={file.download} className="flex max-w-[16rem] items-center gap-3 py-1" download>
            <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                {progress != null ? <span className="text-xs font-semibold">{progress}%</span> : <ArrowDownTrayIcon className="h-6 w-6" />}
            </span>
            <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{file.name}</span>
                <span className="block text-xs opacity-70">{formatSize(file.size)}</span>
            </span>
        </a>
    );
}

/**
 * One message. Mine on the right (main colour), others on the left (white). Long-press (phones) or right-click
 * (computers) opens the actions; the small time and ticks sit inside the bubble, like the chat apps people know.
 */
export default function MessageBubble({ m, mine, showName, read, onMenu, onOpenImage, onJumpTo, highlight }) {
    const { t, i18n } = useTranslation();
    const time = timeOf(m.at, i18n.language);
    const media = !m.deleted && (m.kind === 'image' || m.kind === 'video') && m.file;
    const longPress = useRef(null);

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
                onContextMenu={(e) => { e.preventDefault(); onMenu?.(m, e.currentTarget); }}
                onPointerDown={startPress}
                onPointerUp={endPress}
                onPointerLeave={endPress}
                onPointerMove={endPress}
                className={`relative max-w-[85%] select-text rounded-2xl text-[15px] leading-snug shadow-sm sm:max-w-[70%] ${media ? 'overflow-hidden p-1' : 'px-3 py-1.5'} ${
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

                {m.deleted ? (
                    <p className="flex items-center gap-1.5 italic opacity-70">
                        <NoSymbolIcon className="h-4 w-4" aria-hidden="true" />
                        {t('chat.deleted_message')}
                        {meta}
                    </p>
                ) : (
                    <>
                        {m.kind === 'image' && m.file && (
                            <button type="button" onClick={() => onOpenImage?.(m)} className="block">
                                <img src={m.file.url} alt={m.file.name || t('chat.kind_photo')} loading="lazy"
                                    className="max-h-80 min-h-[120px] min-w-[160px] max-w-full rounded-xl bg-stone-200 object-cover dark:bg-stone-700" />
                            </button>
                        )}
                        {m.kind === 'video' && m.file && (
                            <video src={m.file.url} controls preload="metadata" playsInline className="max-h-80 w-full max-w-sm rounded-xl bg-black" />
                        )}
                        {m.kind === 'audio' && m.file && <VoicePlayer src={m.file.url} duration={m.file.duration} mine={mine} />}
                        {m.kind === 'file' && m.file && <FileRow file={m.file} progress={m.progress} />}
                        {m.pending && m.progress != null && m.kind !== 'file' && (
                            <div className="mx-1 mt-1 h-1.5 overflow-hidden rounded-full bg-black/10"><div className="h-full bg-brand-600 transition-all" style={{ width: `${m.progress}%` }} /></div>
                        )}
                        {m.body ? (
                            <p className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${media ? 'px-2 pb-1 pt-1' : ''}`}>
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
