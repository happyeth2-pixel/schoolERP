import { useTranslation } from 'react-i18next';

// Turns a raw audit action code ("student.promoted") into a plain-language sentence, the same rule
// Pages/AuditLog/Index.jsx already used (moved here, unchanged, so Components/owner/CampusActivityFeed.jsx
// can share it instead of re-inventing its own English-only "verb + noun" concatenation -- which doesn't
// hold up across languages, e.g. English's "a" vs "an").
export const humanise = (s) => String(s).replaceAll('_', ' ').replaceAll('.', ' ');

export default function useAuditWords() {
    const { t, i18n } = useTranslation();
    const has = (key) => i18n.exists(key);

    const noun = (model) => {
        const key = `audit.noun_${String(model).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()}`;
        return has(key) ? t(key) : humanise(String(model).replace(/([a-z])([A-Z])/g, '$1 $2')).toLowerCase();
    };

    /** "student.promoted" -> "A student was promoted"; unknown codes fall back to "Changed: student", never to nothing. */
    const action = (code) => {
        const named = `audit.action_${code.replaceAll('.', '_')}`;
        if (has(named)) return t(named);
        const [model, ...rest] = code.split('.');
        const verb = rest.join('_');
        const generic = `audit.generic_${verb}`;
        if (has(generic)) return t(generic, { noun: noun(model) });
        return t('audit.generic_other', { noun: noun(model), what: humanise(verb) });
    };

    const value = (v) => {
        if (v === null || v === undefined || v === '') return t('audit.empty');
        if (v === true) return t('audit.yes');
        if (v === false) return t('audit.no');
        return typeof v === 'object' ? JSON.stringify(v) : String(v);
    };

    return { t, action, noun, value };
}
