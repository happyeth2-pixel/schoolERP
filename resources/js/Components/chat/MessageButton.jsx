import { Button } from '@/Components/ui';
import { ChatBubbleOvalLeftEllipsisIcon } from '@heroicons/react/24/outline';
import { router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Can the signed-in person start a private chat with a parent? Same rule as ChatContacts::canContact. */
export function useCanMessageParents() {
    const { auth } = usePage().props;
    return (auth.permissions ?? []).includes('parent-messages');
}

/** "Message" -- opens (or creates) the private chat with this person. The server checks the rule again. */
export default function MessageButton({ userId, size = 'md', variant = 'secondary', className = '' }) {
    const { t } = useTranslation();
    const [busy, setBusy] = useState(false);

    return (
        <Button
            size={size}
            variant={variant}
            icon={ChatBubbleOvalLeftEllipsisIcon}
            className={className}
            disabled={busy}
            data-testid={`message-person-${userId}`}
            onClick={() => router.post(route('chat.direct'), { user_id: userId }, { onStart: () => setBusy(true), onFinish: () => setBusy(false) })}
        >
            {t('chat.message_button')}
        </Button>
    );
}
