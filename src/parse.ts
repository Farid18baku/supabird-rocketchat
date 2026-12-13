const ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;

export interface ScheduleInput {
    text: string;
    at?: string;
}

/**
 * "some text at 2026-12-24T10:00Z" -> text + ISO time. A trailing "at <something>" that is not an
 * ISO date/time stays part of the text. A time without an offset is read as UTC; a date alone as 09:00 UTC.
 */
export function parseSchedule(args: string): ScheduleInput | { error: string } {
    const m = args.match(/^([\s\S]*?)\s+at\s+(\S+(?:\s+\d{2}:\d{2}(?::\d{2})?)?)\s*$/i);
    let text = args.trim();
    let at: string | undefined;
    if (m) {
        const t = m[2].replace(/\s+/, 'T');
        if (ISO.test(t)) {
            text = m[1].trim();
            at = toIso(t);
            if (!at) {
                return { error: `I could not read "${m[2]}" as a date and time. Use for example \`at 2026-12-24T10:00Z\`.` };
            }
        }
    }
    if (!text) {
        return { error: 'Add the post text: `/supabird schedule <text>`.' };
    }
    return { text, at };
}

function toIso(t: string): string | undefined {
    let s = t;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        s += 'T09:00:00Z';
    } else if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
        s += 'Z';
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function formatWhen(iso?: string): string {
    if (!iso) {
        return 'a time SupaBird chose';
    }
    const d = new Date(iso);
    return isNaN(d.getTime()) ? iso : d.toISOString().replace('T', ' ').replace(/:\d{2}\.\d{3}Z$/, ' UTC');
}

export function shorten(text: string, n = 80): string {
    const one = (text || '').replace(/\s+/g, ' ').trim();
    return one.length > n ? one.slice(0, n - 1) + '…' : one;
}
