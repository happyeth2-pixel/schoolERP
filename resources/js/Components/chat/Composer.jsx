import { DocumentIcon, MicrophoneIcon, PaperAirplaneIcon, PaperClipIcon, PhotoIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { PencilIcon } from '@heroicons/react/24/solid';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDuration, preview } from './util';

const VOICE_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/aac'];
const MAX_VOICE_SECONDS = 15 * 60;

/**
 * The bottom bar: paper-clip (photo/video or any file), the text box, and on the right either Send (when
 * something is typed) or the microphone. Tap the microphone once to start recording, then Send or the bin.
 * Files over the school's limit are stopped here with a plain message, before any waiting for an upload.
 */
export default function Composer({ disabledReason, disabledAction, maxUploadMb, replyTo, editing, onCancelReply, onCancelEdit, onSendText, onSendFiles, onSendVoice, onError }) {
    const { t } = useTranslation();
    const [text, setText] = useState('');
    const [menu, setMenu] = useState(false);
    const [rec, setRec] = useState(null); // { started, seconds }
    const box = useRef(null);
    const mediaInput = useRef(null);
    const fileInput = useRef(null);
    const recorder = useRef(null);
    const chunks = useRef([]);
    const timer = useRef(null);
    const cancelled = useRef(false);
    const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

    useEffect(() => {
        if (editing) {
            setText(editing.body ?? '');
            setTimeout(() => box.current?.focus(), 0);
        }
    }, [editing]);
    useEffect(() => { if (replyTo) box.current?.focus(); }, [replyTo]);

    // grow with the text, up to about six lines
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    }, [text]);

    useEffect(() => () => { clearInterval(timer.current); recorder.current?.stream?.getTracks().forEach((tr) => tr.stop()); }, []);

    if (disabledReason) {
        return (
            <div className="border-t border-stone-200 bg-white px-4 py-4 text-center text-sm font-medium text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300" data-testid="chat-readonly">
                {disabledReason}
                {disabledAction && (
                    <button type="button" onClick={disabledAction.onClick} data-testid="chat-ask-admin"
                        className="mx-auto mt-3 flex min-h-[48px] w-full max-w-xs items-center justify-center rounded-xl bg-brand-600 px-4 text-base font-semibold text-white hover:bg-brand-700">
                        {disabledAction.label}
                    </button>
                )}
            </div>
        );
    }

    const send = () => {
        const body = text.trim();
        if (!body) return;
        onSendText(body);
        setText('');
        box.current?.focus();
    };

    const pickFiles = (list) => {
        setMenu(false);
        const files = Array.from(list || []);
        const limit = maxUploadMb * 1048576;
        const ok = [];
        files.forEach((f) => {
            if (f.size > limit) onError(t('chat.file_too_big_named', { name: f.name, size: Math.ceil(f.size / 1048576), mb: maxUploadMb }));
            else ok.push(f);
        });
        if (ok.length) onSendFiles(ok);
    };

    const startRecording = async () => {
        if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
            onError(t('chat.mic_unsupported'));
            return;
        }
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
            onError(t('chat.mic_denied'));
            return;
        }
        const type = VOICE_TYPES.find((ty) => window.MediaRecorder.isTypeSupported?.(ty)) || '';
        const r = new window.MediaRecorder(stream, type ? { mimeType: type } : undefined);
        chunks.current = [];
        cancelled.current = false;
        r.ondataavailable = (e) => { if (e.data?.size) chunks.current.push(e.data); };
        r.onstop = () => {
            stream.getTracks().forEach((tr) => tr.stop());
            clearInterval(timer.current);
            const seconds = Math.round((Date.now() - started) / 1000);
            setRec(null);
            if (cancelled.current || !chunks.current.length || seconds < 1) return;
            const mime = (r.mimeType || type || 'audio/webm').split(';')[0];
            const ext = mime.includes('mp4') || mime.includes('aac') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
            const blob = new Blob(chunks.current, { type: mime });
            if (blob.size > maxUploadMb * 1048576) {
                onError(t('chat.file_too_big', { mb: maxUploadMb }));
                return;
            }
            onSendVoice(new File([blob], `voice-${Date.now()}.${ext}`, { type: mime }), seconds);
        };
        const started = Date.now();
        recorder.current = r;
        r.start(1000);
        setRec({ seconds: 0 });
        timer.current = setInterval(() => {
            const s = Math.round((Date.now() - started) / 1000);
            setRec({ seconds: s });
            if (s >= MAX_VOICE_SECONDS) r.state !== 'inactive' && r.stop();
        }, 500);
    };

    const stopRecording = (keep) => {
        cancelled.current = !keep;
        if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
    };

    const onKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !coarse) {
            e.preventDefault();
            send();
        }
        if (e.key === 'Escape') {
            if (editing) { onCancelEdit(); setText(''); }
            else if (replyTo) onCancelReply();
        }
    };

    const banner = editing || replyTo;

    return (
        <div className="border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-stone-700 dark:bg-stone-900" data-testid="chat-composer">
            {banner && (
                <div className="flex items-center gap-3 border-b border-stone-100 px-3 py-2 dark:border-stone-800">
                    {editing ? <PencilIcon className="h-5 w-5 shrink-0 text-brand-600 dark:text-brand-300" aria-hidden="true" /> : <span className="h-9 w-1 shrink-0 rounded-full bg-brand-600" aria-hidden="true" />}
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-brand-700 dark:text-brand-300">{editing ? t('chat.editing') : t('chat.replying_to', { name: replyTo.sender?.name ?? '' })}</p>
                        <p className="truncate text-sm text-stone-600 dark:text-stone-300">{preview(editing ?? replyTo, t)}</p>
                    </div>
                    <button type="button" onClick={() => { if (editing) { onCancelEdit(); setText(''); } else onCancelReply(); }}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" aria-label={t('common.cancel')}>
                        <XMarkIcon className="h-6 w-6" />
                    </button>
                </div>
            )}

            {rec ? (
                <div className="flex items-center gap-2 px-2 py-2" data-testid="chat-recording">
                    <button type="button" onClick={() => stopRecording(false)} className="flex h-12 w-12 items-center justify-center rounded-full text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30" aria-label={t('chat.cancel_recording')}>
                        <TrashIcon className="h-7 w-7" />
                    </button>
                    <div className="flex flex-1 items-center gap-3 text-base font-semibold text-stone-800 dark:text-stone-100">
                        <span className="h-3 w-3 animate-pulse rounded-full bg-red-600" aria-hidden="true" />
                        {formatDuration(rec.seconds)}
                        <span className="truncate text-sm font-normal text-stone-500 dark:text-stone-400">{t('chat.recording')}</span>
                    </div>
                    <button type="button" onClick={() => stopRecording(true)} className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-600 text-white shadow hover:bg-brand-700" aria-label={t('chat.send_voice')} data-testid="chat-send-voice">
                        <PaperAirplaneIcon className="h-6 w-6" />
                    </button>
                </div>
            ) : (
                <div className="relative flex items-end gap-1 px-2 py-2">
                    {!editing && (
                        <div className="relative">
                            <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu}
                                className="flex h-12 w-12 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800" aria-label={t('chat.attach')} data-testid="chat-attach">
                                <PaperClipIcon className="h-7 w-7 -rotate-45" />
                            </button>
                            {menu && (
                                <>
                                    <button type="button" className="fixed inset-0 z-10 cursor-default" aria-hidden="true" tabIndex={-1} onClick={() => setMenu(false)} />
                                    <div className="absolute bottom-14 start-0 z-20 w-64 overflow-hidden rounded-2xl border border-stone-200 bg-white py-1 shadow-xl dark:border-stone-700 dark:bg-stone-800">
                                        <button type="button" onClick={() => mediaInput.current?.click()} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-start text-base font-medium text-stone-800 hover:bg-stone-100 dark:text-stone-100 dark:hover:bg-stone-700">
                                            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-white"><PhotoIcon className="h-5 w-5" /></span>
                                            {t('chat.photo_or_video')}
                                        </button>
                                        <button type="button" onClick={() => fileInput.current?.click()} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-start text-base font-medium text-stone-800 hover:bg-stone-100 dark:text-stone-100 dark:hover:bg-stone-700">
                                            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-600 text-white"><DocumentIcon className="h-5 w-5" /></span>
                                            {t('chat.file')}
                                        </button>
                                        <p className="px-4 pb-2 pt-1 text-xs text-stone-500 dark:text-stone-400">{t('chat.limit_note', { mb: maxUploadMb })}</p>
                                    </div>
                                </>
                            )}
                            <input ref={mediaInput} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; }} data-testid="chat-media-input" />
                            <input ref={fileInput} type="file" multiple className="hidden" onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; }} data-testid="chat-file-input" />
                        </div>
                    )}
                    <textarea
                        ref={box}
                        rows={1}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={onKeyDown}
                        placeholder={t('chat.type_message')}
                        aria-label={t('chat.type_message')}
                        maxLength={4000}
                        className="max-h-40 min-h-[48px] flex-1 resize-none rounded-3xl border-0 bg-stone-100 px-4 py-3 text-base text-stone-900 placeholder:text-stone-500 focus:ring-2 focus:ring-brand-500 dark:bg-stone-800 dark:text-stone-100 dark:placeholder:text-stone-400"
                        data-testid="chat-input"
                    />
                    {text.trim() || editing ? (
                        <button type="button" onClick={send} disabled={!text.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow hover:bg-brand-700 disabled:opacity-50" aria-label={editing ? t('chat.save_edit') : t('chat.send')} data-testid="chat-send">
                            <PaperAirplaneIcon className="h-6 w-6" />
                        </button>
                    ) : (
                        <button type="button" onClick={startRecording} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800" aria-label={t('chat.record_voice')} data-testid="chat-mic">
                            <MicrophoneIcon className="h-7 w-7" />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
