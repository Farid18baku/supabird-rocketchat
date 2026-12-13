import test from 'node:test';
import assert from 'node:assert/strict';
import { Env, run, UserConfig } from '../src/handler';
import { parseSchedule } from '../src/parse';

type Call = { method: string; url: string; opts: any };

function mock(routes: { [key: string]: any }) {
    const calls: Call[] = [];
    const respond = (method: string) => async (url: string, opts: any) => {
        calls.push({ method, url, opts });
        const path = url.replace('https://api.supabird.io', '');
        const r = routes[`${method} ${path}`] ?? routes[`${method} ${path.split('?')[0]}`];
        const x = typeof r === 'function' ? r(opts) : r;
        if (!x) {
            return { statusCode: 404, data: { error: 'not_found', message: 'nope' }, headers: {} };
        }
        return { statusCode: x.status, data: x.body, headers: x.headers || {}, url, method };
    };
    const http: any = { get: respond('get'), post: respond('post'), del: respond('del'), put: respond('put'), patch: respond('patch') };
    return { http, calls };
}

function env(http: any, over: Partial<Env> = {}, store: UserConfig = {}): Env & { store: UserConfig } {
    const e: any = {
        http,
        store,
        load: async () => ({ ...e.store }),
        save: async (c: UserConfig) => { e.store = c; },
        workspaceKey: 'sb_live_workspace',
        workspaceSet: '',
        sleep: async () => {},
        ...over,
    };
    return e;
}

test('parseSchedule: at with ISO time', () => {
    assert.deepEqual(parseSchedule('Hello world at 2026-12-24T10:00Z'), { text: 'Hello world', at: '2026-12-24T10:00:00.000Z' });
    assert.deepEqual(parseSchedule('Hello at 2026-12-24 10:30'), { text: 'Hello', at: '2026-12-24T10:30:00.000Z' });
    assert.deepEqual(parseSchedule('Hello at 2026-12-24'), { text: 'Hello', at: '2026-12-24T09:00:00.000Z' });
    assert.deepEqual(parseSchedule('Hello at 2026-12-24T10:00:00+02:00'), { text: 'Hello', at: '2026-12-24T08:00:00.000Z' });
});

test('parseSchedule: milliseconds', () => {
    assert.deepEqual(parseSchedule('Hi at 2026-12-22T10:11:00.000Z'), { text: 'Hi', at: '2026-12-22T10:11:00.000Z' });
});

test('parseSchedule: trailing "at" that is not a date stays in the text', () => {
    assert.deepEqual(parseSchedule('Meet me at noon'), { text: 'Meet me at noon', at: undefined });
    assert.ok('error' in parseSchedule('   '));
    assert.ok('error' in parseSchedule('x at 2026-13-45'));
});

test('schedule uses next_slot and the bearer key', async () => {
    const m = mock({ 'post /v1/posts': { status: 201, body: { id: 'p1', scheduled_at: '2026-12-20T09:00:00.000Z' } } });
    const out = await run(['schedule', 'Hello', 'world'], env(m.http));
    assert.match(out, /Scheduled for 2026-12-20 09:00 UTC/);
    assert.match(out, /unschedule p1/);
    const c = m.calls[0];
    assert.equal(c.opts.headers.Authorization, 'Bearer sb_live_workspace');
    assert.deepEqual(JSON.parse(c.opts.content), { text: 'Hello world', next_slot: true });
});

test('schedule at a time sends scheduled_at and the social set', async () => {
    const m = mock({ 'post /v1/posts': { status: 201, body: { id: 'p2', scheduled_at: '2026-12-24T10:00:00.000Z' } } });
    await run(['schedule', 'Hi', 'at', '2026-12-24T10:00Z'], env(m.http, { workspaceSet: 'main' }));
    assert.deepEqual(JSON.parse(m.calls[0].opts.content), { text: 'Hi', scheduled_at: '2026-12-24T10:00:00.000Z', social_set: 'main' });
});

test('user key wins over workspace key', async () => {
    const m = mock({ 'get /v1/me': { status: 200, body: { name: 'Mike', plan: 'pro', social_sets_count: 1 } } });
    const out = await run(['status'], env(m.http, {}, { key: 'sb_live_mine' }));
    assert.equal(m.calls[0].opts.headers.Authorization, 'Bearer sb_live_mine');
    assert.match(out, /Connected as Mike.*your own key/);
});

test('not connected', async () => {
    const out = await run(['scheduled'], env(mock({}).http, { workspaceKey: '' }));
    assert.match(out, /not connected/);
});

test('connect checks the key with /v1/me and saves it', async () => {
    const m = mock({ 'get /v1/me': { status: 200, body: { name: 'Mike' } } });
    const e = env(m.http);
    assert.match(await run(['connect', 'nope'], e), /starts with/);
    assert.match(await run(['connect', 'sb_live_abc'], e), /Connected as Mike/);
    assert.equal(e.store.key, 'sb_live_abc');
    const bad = mock({ 'get /v1/me': { status: 401, body: { error: 'invalid_api_key', message: 'This API key is not valid.' } } });
    const e2 = env(bad.http);
    assert.match(await run(['connect', 'sb_live_bad'], e2), /did not accept/);
    assert.equal(e2.store.key, undefined);
});

test('scheduled lists with ids', async () => {
    const m = mock({ 'get /v1/posts/scheduled': { status: 200, body: { data: [{ id: 'a1', text: 'First post', scheduled_at: '2026-12-20T09:00:00Z' }, { id: 'b2', text: 'Second', scheduled_at: '2026-12-21T09:00:00Z' }], has_more: false } } });
    const out = await run(['scheduled'], env(m.http));
    assert.match(out, /a1/);
    assert.match(out, /b2/);
    assert.equal(m.calls[0].opts.params.limit, '10');
});

test('unschedule calls DELETE', async () => {
    const m = mock({ 'del /v1/posts/a1': { status: 200, body: { status: 'draft' } } });
    assert.match(await run(['unschedule', 'a1'], env(m.http)), /Cancelled `a1`/);
    assert.equal(m.calls[0].method, 'del');
    assert.match(await run(['unschedule'], env(m.http)), /post id/);
});

test('402 plan_required', async () => {
    const m = mock({ 'post /v1/posts': { status: 402, body: { error: 'plan_required', message: 'x' } } });
    assert.match(await run(['schedule', 'Hi'], env(m.http)), /SupaBird Pro or trial needed/);
});

test('429 with Retry-After', async () => {
    const m = mock({ 'get /v1/posts/scheduled': { status: 429, body: { error: 'rate_limited', message: 'slow' }, headers: { 'retry-after': '17' } } });
    assert.match(await run(['scheduled'], env(m.http)), /Try again in 17 seconds/);
});

test('social_set_required points to sets and set picks one', async () => {
    const m = mock({
        'post /v1/posts': { status: 409, body: { error: 'social_set_required', message: 'x', social_sets: [{ id: 's1', name: 'Brand' }, { id: 's2', name: 'Personal' }] } },
        'get /v1/social-sets': { status: 200, body: [{ id: 's1', name: 'Brand', is_default: true }, { id: 's2', name: 'Personal' }] },
    });
    const e = env(m.http);
    assert.match(await run(['schedule', 'Hi'], e), /several social sets \(Brand, Personal\)/);
    assert.match(await run(['sets'], e), /Brand \(id `s1`\)/);
    assert.match(await run(['set', 'personal'], e), /Social set: Personal/);
    assert.equal(e.store.socialSet, 's2');
    assert.equal(JSON.parse((await (async () => { m.calls.length = 0; await run(['scheduled'], e); return { c: JSON.stringify(m.calls[0].opts.params) }; })()).c).social_set, 's2');
});

test('ideas: 202 then poll until completed', async () => {
    let n = 0;
    const m = mock({
        'post /v1/ideas': { status: 202, body: { job_id: 'j1' } },
        'get /v1/jobs/j1': () => (++n < 2 ? { status: 200, body: { status: 'running' } } : { status: 200, body: { status: 'completed', posts: [{ id: 'i1', content: 'Idea one' }, { id: 'i2', content: 'Idea two' }] } }),
    });
    const out = await run(['ideas', 'remote', 'work'], env(m.http));
    assert.match(out, /1\. Idea one/);
    assert.match(out, /2\. Idea two/);
    const body = JSON.parse(m.calls[0].opts.content);
    assert.equal(body.writing_style, 'myStyle');
    assert.match(body.instructions, /remote work/);
});

test('ideas: not ready yet keeps the job and a later call fetches it', async () => {
    let ready = false;
    const m = mock({
        'post /v1/ideas': { status: 202, body: { job_id: 'j9' } },
        'get /v1/jobs/j9': () => ({ status: 200, body: ready ? { status: 'completed', posts: [{ content: 'Done idea' }] } : { status: 'running' } }),
    });
    const e = env(m.http);
    assert.match(await run(['ideas', 'x'], e), /still working/);
    assert.equal(e.store.jobId, 'j9');
    ready = true;
    assert.match(await run(['ideas'], e), /Done idea/);
    assert.equal(e.store.jobId, undefined);
});

test('help and unknown', async () => {
    assert.match(await run([], env(mock({}).http)), /\/supabird schedule/);
    assert.match(await run(['nope'], env(mock({}).http)), /Unknown command/);
});

test('network failure is reported', async () => {
    const http: any = { get: async () => { throw new Error('ECONNRESET'); } };
    assert.match(await run(['status'], env(http)), /Could not reach SupaBird: ECONNRESET/);
});
