import { formatDate, isoToEthiopian, monthName } from '@/calendar';

// Axis and tooltip labels for the charts, in the school's own calendar (Ethiopian, Gregorian or both).

/** Short axis label for a day: its day number in the school's calendar. */
export function dayShort(iso, preference = 'both') {
    if (preference === 'ethiopian') {
        return String(isoToEthiopian(iso)?.day ?? iso.slice(8, 10));
    }
    return String(Number(iso.slice(8, 10)));
}

/** Full label for a day, the same text the rest of the app shows. */
export function dayLong(iso, preference = 'both', locale = 'en') {
    return formatDate(iso, preference, locale);
}

/** Labels for a 'YYYY-MM' month (Gregorian months, as the attendance month filter uses). */
export function monthLabels(ym, locale) {
    const d = new Date(`${ym}-01T00:00:00`);
    return {
        short: d.toLocaleDateString(locale ?? undefined, { month: 'short' }),
        long: d.toLocaleDateString(locale ?? undefined, { month: 'long', year: 'numeric' }),
    };
}

export { monthName };
