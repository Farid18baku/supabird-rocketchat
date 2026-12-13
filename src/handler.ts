import { IHttp } from '@rocket.chat/apps-engine/definition/accessors';
import { ApiError, Client, friendly, KEY_PREFIX } from './api';
import { formatWhen, parseSchedule, shorten } from './parse';

export interface UserConfig {
    key?: string;
    socialSet?: string;
    jobId?: string;
    jobTopic?: string;
}

export interface Env {
    http: IHttp;
    /** this user's saved settings */
    load(): Promise<UserConfig>;
    save(cfg: UserConfig): Promise<void>;
    /** the workspace-wide key and social set from the app settings (shared workspace key, v1) */
    workspaceKey: string;
    workspaceSet: string;
    sleep(ms: number): Promise<void>;
    apiBase?: string;
}

export const HELP = [
    '**SupaBird** (https://supabird.io)',
    '`/supabird schedule <text>` schedules a post in your next free slot',
    '`/supabird schedule <text> at 2026-12-24T10:00Z` schedules it at that time (no offset means UTC)',
    '`/supabird scheduled` lists your next scheduled posts with their ids',
    '`/supabird unschedule <id>` cancels a scheduled post (it moves to Drafts in SupaBird)',
    '`/supabird ideas <topic>` asks SupaBird for post ideas (run `/supabird ideas` again to fetch them if they are not ready yet)',
    '`/supabird connect <sb_live_key>` saves your own SupaBird API key (Profile, then API & apps, in SupaBird); `/supabird disconnect` removes it',
    '`/supabird status` tests the connection; `/supabird sets` lists your social sets; `/supabird set <name or id>` picks one',
    'Only you see the answers. Nothing is posted right now: posts are always scheduled.',
].join('\n');

export async function run(args: string[], env: Env): Promise<string> {
    const sub = (args[0] || 'help').toLowerCase();
    const rest = args.slice(1).join(' ').trim();
    const cfg = await env.load();

    if (sub === 'help') {
        return HELP;
    }
    if (sub === 'connect') {
        if (!rest.startsWith(KEY_PREFIX)) {
            return `A SupaBird key starts with \`${KEY_PREFIX}\`. Make one in SupaBird: Profile, then API & apps.`;
        }
        try {
            const me = await new Client(env.http, rest, env.apiBase).me();
            await env.save({ ...cfg, key: rest });
            return `Connected as ${who(me)}. Your key is saved for you only.`;
        } catch (e) {
            return errText(e);
        }
    }
    if (sub === 'disconnect') {
        await env.save({ ...cfg, key: undefined });
        return env.workspaceKey ? 'Your own key is removed. The workspace key will be used.' : 'Your key is removed.';
    }

    const key = cfg.key || env.workspaceKey;
    if (!key) {
        return 'SupaBird is not connected. Run `/supabird connect <key>` with a key from SupaBird (Profile, then API & apps), or ask your admin to set the workspace key in the app settings.';
    }
    const client = new Client(env.http, key, env.apiBase);
    const set = cfg.socialSet || env.workspaceSet || undefined;

    try {
        switch (sub) {
            case 'status': {
                const me = await client.me();
                return `Connected as ${who(me)} (plan: ${me.plan || 'unknown'}, social sets: ${me.social_sets_count ?? '?'}). Using ${cfg.key ? 'your own key' : 'the workspace key'}.`;
            }
            case 'sets': {
                const sets = await client.socialSets();
                if (!sets.length) {
                    return 'No social sets found.';
                }
                return sets.map((s) => `- ${s.name || s.x_username} (id \`${s.id}\`)${s.is_default ? ' default' : ''}${s.can_post === false ? ' (cannot post)' : ''}`).join('\n') +
                    '\nPick one with `/supabird set <name or id>`.';
            }
            case 'set': {
                if (!rest) {
                    return `Current social set: ${cfg.socialSet || env.workspaceSet || 'none chosen'}. Use \`/supabird sets\` to see them.`;
                }
                const sets = await client.socialSets();
                const hit = sets.find((s) => [s.id, s.name, s.x_username].some((v) => v && String(v).toLowerCase() === rest.toLowerCase()));
                if (!hit) {
                    return `No social set "${rest}". Your sets: ${sets.map((s) => s.name || s.id).join(', ') || 'none'}.`;
                }
                await env.save({ ...cfg, socialSet: String(hit.id) });
                return `Social set: ${hit.name || hit.id}.`;
            }
            case 'schedule': {
                const parsed = parseSchedule(rest);
                if ('error' in parsed) {
                    return parsed.error;
                }
                const r = await client.schedule(parsed.text, set, parsed.at);
                if (r.status === 202) {
                    return `SupaBird is still working on it (job ${r.data.job_id}). Check \`/supabird scheduled\` in a minute.`;
                }
                const d = r.data;
                return `Scheduled for ${formatWhen(d.scheduled_at)}: "${shorten(parsed.text)}" (id \`${d.id}\`). Cancel with \`/supabird unschedule ${d.id}\`.`;
            }
            case 'scheduled': {
                const items = await client.listScheduled(set, 10);
                if (!items.length) {
                    return 'Nothing is scheduled.';
                }
                return 'Upcoming posts:\n' + items.map((p) => `- ${formatWhen(p.scheduled_at)}: ${shorten(p.text)} (id \`${p.id}\`)`).join('\n');
            }
            case 'unschedule': {
                if (!rest) {
                    return 'Give the post id: `/supabird unschedule <id>` (ids are in `/supabird scheduled`).';
                }
                await client.unschedule(rest);
                return `Cancelled \`${rest}\`. It is in your Drafts in SupaBird.`;
            }
            case 'ideas':
                return await ideas(rest, client, set, cfg, env);
            default:
                return `Unknown command "${sub}".\n${HELP}`;
        }
    } catch (e) {
        if (e instanceof ApiError && e.code === 'social_set_required') {
            const names = ((e.extra && e.extra.social_sets) || []).map((s: any) => (typeof s === 'string' ? s : s.name || s.id)).join(', ');
            return `You have several social sets${names ? ` (${names})` : ''}. Pick one with \`/supabird set <name or id>\`; \`/supabird sets\` lists them. Admins can also set it in the app settings.`;
        }
        return errText(e);
    }
}

async function ideas(topic: string, client: Client, set: string | undefined, cfg: UserConfig, env: Env): Promise<string> {
    let jobId = cfg.jobId;
    let label = cfg.jobTopic;
    if (topic) {
        jobId = await client.startIdeas(topic, set);
        label = topic;
        await env.save({ ...cfg, jobId, jobTopic: topic });
    } else if (!jobId) {
        return 'Give a topic: `/supabird ideas <topic>`.';
    }
    for (let i = 0; i < 4; i++) {
        await env.sleep(i === 0 && topic ? 3000 : 2000);
        const j = await client.job(jobId as string);
        if (j.status === 'completed') {
            await env.save({ ...cfg, jobId: undefined, jobTopic: undefined });
            const posts: any[] = j.posts || (j.result && j.result.posts) || [];
            if (!posts.length) {
                return 'SupaBird finished but returned no ideas.';
            }
            return `Ideas about "${label}":\n` + posts.map((p, n) => `${n + 1}. ${shorten(p.content || p.text || '', 280)}`).join('\n') + '\nThey are also saved in SupaBird under Plan, then Ideas.';
        }
        if (j.status === 'failed') {
            await env.save({ ...cfg, jobId: undefined, jobTopic: undefined });
            return `SupaBird could not make ideas: ${j.error || 'the job failed'}.`;
        }
    }
    return `SupaBird is still working on ideas about "${label}". Run \`/supabird ideas\` again in a minute to get them.`;
}

function who(me: any): string {
    return me.name || (me.x_username ? '@' + me.x_username : 'your SupaBird account');
}

function errText(e: any): string {
    if (e instanceof ApiError) {
        return friendly(e);
    }
    return `Could not reach SupaBird: ${(e && e.message) || e}`;
}
