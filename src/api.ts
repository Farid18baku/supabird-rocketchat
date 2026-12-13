import { IHttp, IHttpResponse } from '@rocket.chat/apps-engine/definition/accessors';

export const API_BASE = 'https://api.supabird.io';
export const KEY_PREFIX = 'sb_live_';

export class ApiError extends Error {
    constructor(public status: number, public code: string, message: string, public retryAfter?: number, public extra?: any) {
        super(message);
    }
}

export function friendly(e: ApiError): string {
    switch (e.code) {
        case 'plan_required':
            return 'SupaBird Pro or trial needed. Start a free trial at https://supabird.io, then try again.';
        case 'credits_exhausted':
            return 'Your SupaBird credits have run out. Top up in SupaBird (Profile, then Account) and try again.';
        case 'missing_credentials':
        case 'invalid_api_key':
        case 'invalid_token':
            return 'SupaBird did not accept the API key. Make a new one in SupaBird (Profile, then API & apps) and run `/supabird connect <key>`.';
        case 'rate_limited':
            return `SupaBird is limiting requests. Try again in ${e.retryAfter || 60} seconds.`;
        case 'no_free_slot':
            return 'There is no free posting slot in the next 8 days. Pick a time with `at 2026-12-24T10:00Z`, or add slots in SupaBird.';
    }
    if (e.status === 429) {
        return `SupaBird is limiting requests. Try again in ${e.retryAfter || 60} seconds.`;
    }
    return e.message || `SupaBird answered ${e.status}.`;
}

export class Client {
    constructor(private http: IHttp, private key: string, private base: string = API_BASE) {}

    private async call(method: 'get' | 'post' | 'del', path: string, query?: { [k: string]: string }, body?: object): Promise<any> {
        const headers: { [k: string]: string } = {
            Authorization: `Bearer ${this.key}`,
            Accept: 'application/json',
        };
        const opts: any = { headers, timeout: 25000 };
        if (query) {
            opts.params = query;
        }
        if (body) {
            headers['Content-Type'] = 'application/json';
            opts.content = JSON.stringify(body);
        }
        const res: IHttpResponse = await this.http[method](this.base + path, opts);
        const data = parse(res);
        if (res.statusCode >= 200 && res.statusCode < 300) {
            return { status: res.statusCode, data };
        }
        const ra = res.headers && (res.headers['retry-after'] || res.headers['Retry-After']);
        throw new ApiError(
            res.statusCode,
            (data && data.error) || `http_${res.statusCode}`,
            (data && data.message) || `SupaBird answered ${res.statusCode}.`,
            ra ? parseInt(ra, 10) || undefined : undefined,
            data,
        );
    }

    async me(): Promise<any> {
        return (await this.call('get', '/v1/me')).data;
    }

    async socialSets(): Promise<any[]> {
        const d = (await this.call('get', '/v1/social-sets')).data;
        return Array.isArray(d) ? d : d.data || d.social_sets || [];
    }

    async schedule(text: string, socialSet: string | undefined, scheduledAt?: string): Promise<{ status: number; data: any }> {
        const body: any = { text };
        if (scheduledAt) {
            body.scheduled_at = scheduledAt;
        } else {
            body.next_slot = true;
        }
        if (socialSet) {
            body.social_set = socialSet;
        }
        return this.call('post', '/v1/posts', undefined, body);
    }

    async listScheduled(socialSet: string | undefined, limit = 10): Promise<any[]> {
        const q: { [k: string]: string } = { limit: String(limit) };
        if (socialSet) {
            q.social_set = socialSet;
        }
        const d = (await this.call('get', '/v1/posts/scheduled', q)).data;
        return (d && d.data) || [];
    }

    async unschedule(id: string): Promise<any> {
        return (await this.call('del', `/v1/posts/${encodeURIComponent(id)}`)).data;
    }

    async startIdeas(topic: string, socialSet: string | undefined, count = 5): Promise<string> {
        const body: any = { writing_style: 'myStyle', idea_source: 'user', number_of_posts: count, instructions: `Ideas about: ${topic}` };
        if (socialSet) {
            body.social_set = socialSet;
        }
        const r = await this.call('post', '/v1/ideas', undefined, body);
        return r.data.job_id;
    }

    async job(id: string): Promise<any> {
        return (await this.call('get', `/v1/jobs/${encodeURIComponent(id)}`)).data;
    }
}

function parse(res: IHttpResponse): any {
    if (res.data !== undefined && res.data !== null && typeof res.data === 'object') {
        return res.data;
    }
    try {
        return JSON.parse(res.content || '');
    } catch (e) {
        return undefined;
    }
}
