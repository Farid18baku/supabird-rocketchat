// Live check of the app's request code against the real SupaBird API with the test key (read from a file, never printed).
// Runs the real command handler with an HTTP adapter built on fetch. Schedules one post 9 days out, then unschedules it.
import fs from 'fs';
import { run, UserConfig } from '../src/handler';

const keyFile = process.env.SUPABIRD_KEY_FILE || '';
const KEY = (process.env.SUPABIRD_TEST_API_KEY || fs.readFileSync(keyFile, 'utf8')).trim();

const http: any = {};
for (const [name, method] of [['get', 'GET'], ['post', 'POST'], ['del', 'DELETE']] as const) {
    http[name] = async (url: string, opts: any = {}) => {
        const u = new URL(url);
        for (const [k, v] of Object.entries(opts.params || {})) { u.searchParams.set(k, String(v)); }
        const r = await fetch(u, { method, headers: opts.headers, body: opts.content });
        const text = await r.text();
        let data: any; try { data = JSON.parse(text); } catch { data = undefined; }
        const headers: any = {}; r.headers.forEach((v, k) => { headers[k] = v; });
        return { statusCode: r.status, data, content: text, headers, url, method };
    };
}
let store: UserConfig = {};
const mk = (key = KEY) => ({
    http, workspaceKey: key, workspaceSet: '',
    load: async () => ({ ...store }), save: async (c: UserConfig) => { store = c; },
    sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)),
});
const say = async (label: string, args: string[], key?: string) => { const o = await run(args, mk(key) as any); console.log(`> ${label}\n${o.replace(KEY, '<key>')}\n`); return o; };

(async () => {
    await say('status', ['status']);
    await say('sets', ['sets']);
    await say('bad key', ['status'], 'sb_live_not_a_real_key');
    await say('scheduled (before)', ['scheduled']);
    const when = new Date(Date.now() + 9 * 86400e3); when.setUTCHours(10, 11, 0, 0);
    const out = await say('schedule at +9 days', ['schedule', 'SupaBird Rocket.Chat live check, do not publish.', 'at', when.toISOString()]);
    const id = (out.match(/id `([^`]+)`/) || [])[1];
    if (!id) { throw new Error('no id'); }
    try {
        if (!out.includes(when.toISOString().slice(0, 10))) { throw new Error('scheduled time is not the requested one: ' + out); }
        const list = await say('scheduled (after)', ['scheduled']);
        console.log('id visible in list:', list.includes(id));
    } finally {
        await say('unschedule', ['unschedule', id]);
    }
    const after = await say('scheduled (final)', ['scheduled']);
    console.log('id gone from list:', !after.includes(id));
    await say('unschedule again', ['unschedule', id]);
    await say('schedule in the past', ['schedule', 'x', 'at', '2020-01-01T00:00Z']);
    if (process.argv.includes('--ideas')) {
        await say('ideas', ['ideas', 'remote work habits']);
    }
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
