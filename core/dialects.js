/**
 * dialects.js - The formats the faculties speak.
 *
 * Two shapes reach nearly every model server: Ollama's /api/chat, and the
 * OpenAI-style /chat/completions that llama.cpp's server, LM Studio, vLLM,
 * hosted routers and most providers speak. Each dialect does three things:
 * says the ring's want in the server's words (request), reads the server's
 * answer into one report (response), and asks a server what it has (ask).
 *
 * WHAT THE RING ASKS FOR GOES OUT AS ASKED. Ollama gets every setting the
 * ring sets, as before: a model's own file can set any default, so a value
 * left out is a value someone else chose. An OpenAI-style server gets what
 * its schema has a field for; what the ring wanted and the server has no
 * field for is reported as not applied, never dropped in silence.
 *
 * THE SERVER TEACHES ITS OWN LIMITS. An endpoint that refuses a field says
 * so in its error: top_p beside temperature, temperature itself, max_tokens
 * where it wants max_completion_tokens. The faculties ask again without it,
 * once for each field refused (OpenAI's reasoning models name one per answer),
 * and remember, for that service and model, what was refused.
 *
 * THE SERVER SAYS ITS PACE (Dec 10). Where an answer says how long the model
 * took to read the prompt and to write its words, the report keeps it as
 * `timing`: Ollama's durations, and the `timings` llama.cpp's server adds to
 * an OpenAI-style answer. The faculties learn each entry's pace from it
 * (THE MACHINE'S PACE, faculties.js). An answer that doesn't say has none.
 *
 * THE SERVER GIVES THE ODDS (Dec 14, working-25). A firing asks both shapes for
 * the odds of the first token's likeliest spellings, and the report keeps them
 * as `odds`. An answer that gives none has none, and the firing reads the
 * number the model wrote as sure (A MODEL THAT GIVES NO ODDS, mind.js).
 */
'use strict';

const http = require('http');
const https = require('https');

const trimSlash = u => String(u || '').trim().replace(/\/+$/, '');

// An address as the operator gave it. Ollama's root is the address with any
// trailing /v1 taken off (the .env has always carried one). An OpenAI-style
// address is used as given; a bare host gets /v1, where these servers answer.
function ollamaRoot(address) { return trimSlash(address).replace(/\/v1$/, ''); }
function openaiBase(address) {
    const a = trimSlash(address);
    let p = '';
    try { p = new URL(a).pathname; } catch (_) { return a; }
    return p && p !== '/' ? a : a + '/v1';
}

function headersFor(service, json = true) {
    const h = json ? { 'Content-Type': 'application/json' } : {};
    if (service.key) h.Authorization = `Bearer ${service.key}`;
    if (service.headers && typeof service.headers === 'object' && !Array.isArray(service.headers)) {
        for (const [k, v] of Object.entries(service.headers)) if (typeof v === 'string') h[k] = v;
    }
    return h;
}

// THINKING KEPT APART. A thinking model's thoughts are not its words: a
// server that hands them back inside the text has them taken out, and the
// report keeps how much there was.
function apart(words, thinking) {
    let w = typeof words === 'string' ? words : '';
    let t = typeof thinking === 'string' ? thinking : '';
    const m = w.match(/^\s*<think>([\s\S]*?)(?:<\/think>|$)/);
    if (m) { t = (t ? t + '\n' : '') + m[1]; w = w.slice(m[0].length).replace(/^\s+/, ''); }
    return { words: w, thinking: t };
}

// An error as the server said it.
function errorText(json, status) {
    const e = json && json.error;
    if (typeof e === 'string' && e) return e;
    if (e && typeof e.message === 'string' && e.message) return e.message;
    if (json && typeof json.message === 'string' && json.message && status >= 400) return json.message;
    if (json && typeof json.detail === 'string' && json.detail) return json.detail;
    return `HTTP ${status}`;
}

// A GET with its own short limit, for asking.
async function getJson(url, headers, ms) {
    const res = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(Math.max(50, ms)) });
    let json = null;
    try { json = await res.json(); } catch (_) { json = null; }
    return { ok: res.ok, status: res.status, json };
}
async function postJson(url, headers, body, ms) {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(Math.max(50, ms)) });
    let json = null;
    try { json = await res.json(); } catch (_) { json = null; }
    return { ok: res.ok, status: res.status, json };
}

// --- A CALL THAT TAKES MORE THAN FIVE MINUTES (Dec 10) ---
// A model call is posted on Node's own http, not fetch. Node's fetch waits
// at most five minutes for the first byte of an answer, whatever time the
// call itself is given, and a server that writes its whole answer before it
// sends a byte sends nothing until then. On this machine's CPU the 8B needs
// about four minutes for a reply of 500 tokens, and the faculties give a call
// what its machine's pace needs, up to ten (THE MACHINE'S PACE,
// faculties.js): past five, fetch would have ended it. Here the call ends at
// its own time and no sooner, with the error fetch's timeout has.
function postLong(url, headers, body, ms) {
    return new Promise((resolve, reject) => {
        let u;
        try { u = new URL(url); } catch (e) { reject(e); return; }
        const data = Buffer.from(JSON.stringify(body));
        const lib = u.protocol === 'https:' ? https : http;
        let timer = null;
        const req = lib.request(u, { method: 'POST', headers: Object.assign({}, headers, { 'Content-Length': data.length }) }, res => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                clearTimeout(timer);
                let json = {};
                try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_) { json = {}; }
                resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, json });
            });
            res.on('error', e => { clearTimeout(timer); reject(e); });
        });
        timer = setTimeout(() => {
            const e = new Error('The operation was aborted due to timeout');
            e.name = 'TimeoutError';
            req.destroy(e);
        }, Math.max(1, ms));
        req.on('error', e => { clearTimeout(timer); reject(e); });
        req.end(data);
    });
}

// --- OLLAMA ---
// The first token's likeliest spellings and their odds, as Ollama gives them:
// `logprobs` beside the message, an entry to each token, and in each its
// `top_logprobs` (Ollama's API documentation, /api/chat).
const ollamaOddsOf = json => {
    const first = json && Array.isArray(json.logprobs) ? json.logprobs[0] : null;
    const top = first && Array.isArray(first.top_logprobs) ? first.top_logprobs : null;
    return top && top.length ? top.filter(x => x && typeof x.token === 'string' && Number.isFinite(x.logprob)).map(x => ({ token: x.token, p: Math.exp(x.logprob) })) : null;
};
const ollama = {
    name: 'ollama',
    endpoint(service) { return `${ollamaRoot(service.address)}/api/chat`; },

    request(service, entry, want, quirks = {}, caps = {}) {
        const user = { role: 'user', content: want.text };
        if (Array.isArray(want.images) && want.images.length) user.images = want.images;
        const messages = typeof want.system === 'string' ? [{ role: 'system', content: want.system }, user] : [user];
        const set = {
            num_predict: want.maxTokens, temperature: want.temperature,
            repeat_penalty: want.repeatPenalty, top_p: want.topP, num_ctx: want.window
        };
        const drop = new Set(quirks.drop || []);
        const options = {};
        const notApplied = [];
        for (const [k, v] of Object.entries(set)) {
            if (v === undefined || v === null) continue;
            if (drop.has(k)) { notApplied.push(k); continue; }
            options[k] = v;
        }
        const body = { model: entry.model, messages, stream: false };
        if (Object.keys(options).length) body.options = options;
        // Asked not to think, where the model can (Paul, Nov 24): the ring's
        // own calls do its thinking, and a model's thoughts spend the reply's cap.
        // Where it says it thinks, or once it has spent a whole cap thinking
        // (Dec 9). A model that can't stop is given its lowest level by Ollama.
        if ((caps.thinking === true || quirks.nothink) && !drop.has('think')) body.think = false;
        // --- THE ODDS OF AN ANSWER, FROM OLLAMA (Dec 14, working-25) ---
        // A firing reads the odds of the first token's likeliest spellings (A
        // FIRING, in mind.js). Until working-25 only the OpenAI-style dialect
        // asked for them, so through Ollama every number the model wrote was
        // read as sure: the firing's 0.7 never applied, two that split the odds
        // could not both come, and an unsure telling was filed with what it
        // named. The floors ran on llama.cpp's server, which gives the odds, and
        // none of them could show it. Ollama has given them on /api/chat since
        // 0.12.11, asked for as the OpenAI-style dialect asks. Found reading
        // Gemini Neon's review of the 4.0 docs (Dec 14), which asked what a
        // server with no odds does. A server that refuses them is not asked
        // again (quirkFrom), and the call's record says they were left out.
        if (want.odds) { if (drop.has('logprobs')) notApplied.push('logprobs'); else { body.logprobs = true; body.top_logprobs = 20; } }
        return { url: this.endpoint(service), headers: headersFor(service), body, notApplied };
    },

    response(json) {
        const msg = (json && json.message) || {};
        const { words, thinking } = apart(msg.content, msg.thinking);
        const cut = (json && json.done_reason === 'length') || (json && json.done === false);
        // Durations come in nanoseconds.
        const ms = k => (json && Number.isFinite(json[k]) ? json[k] / 1e6 : null);
        const timing = Number.isFinite(json && json.prompt_eval_count) && Number.isFinite(json && json.eval_count) && ms('prompt_eval_duration') !== null && ms('eval_duration') !== null
            ? { inN: json.prompt_eval_count, inMs: ms('prompt_eval_duration'), outN: json.eval_count, outMs: ms('eval_duration') } : null;
        return {
            words, thinking, cut: !!cut,
            model: (json && json.model) || null,
            tokens: { in: Number.isFinite(json && json.prompt_eval_count) ? json.prompt_eval_count : null,
                      out: Number.isFinite(json && json.eval_count) ? json.eval_count : null },
            timing,
            odds: ollamaOddsOf(json)
        };
    },

    // A 400 that names a field we sent: try once without it.
    quirkFrom(status, why, body) {
        if (status !== 400) return null;
        const w = String(why || '').toLowerCase();
        if (body && body.think !== undefined && /think/.test(w)) return { drop: ['think'] };
        if (body && body.logprobs !== undefined && /logprob/.test(w)) return { drop: ['logprobs', 'top_logprobs'] };
        return null;
    },

    // Is this Ollama? It answers /api/version with its version.
    async is(service, ms) {
        const r = await getJson(`${ollamaRoot(service.address)}/api/version`, headersFor(service, false), ms);
        return !!(r.ok && r.json && typeof r.json.version === 'string');
    },

    // What it has: the models installed, and for the ones asked about, what
    // each can do and how much it can hold.
    async ask(service, models = [], ms = 3000) {
        const root = ollamaRoot(service.address);
        const h = headersFor(service, false);
        const tags = await getJson(`${root}/api/tags`, h, ms);
        if (!tags.ok || !tags.json || !Array.isArray(tags.json.models)) return { alive: tags.status > 0, models: null, caps: {} };
        const have = new Map();
        for (const m of tags.json.models) {
            const name = m && (m.name || m.model);
            if (typeof name === 'string') have.set(name, m.digest || null);
        }
        const caps = {};
        for (const model of models) {
            const name = fullName(model, have);
            if (!name) continue;
            try {
                const show = await postJson(`${root}/api/show`, headersFor(service), { model: name }, ms);
                if (!show.ok || !show.json) continue;
                const c = Array.isArray(show.json.capabilities) ? show.json.capabilities : null;
                const info = show.json.model_info || {};
                const arch = info['general.architecture'];
                const ctx = arch && Number.isFinite(info[`${arch}.context_length`]) ? info[`${arch}.context_length`] : null;
                caps[model] = {
                    digest: have.get(name) || null,
                    vision: c ? c.includes('vision') : null,
                    thinking: c ? c.includes('thinking') : null,
                    context: ctx
                };
            } catch (_) { /* unknown is not can't */ }
        }
        return { alive: true, models: [...have.keys()], caps };
    },

    // Is the model there? Ollama names an untagged model ":latest".
    has(models, model) { return !!fullName(model, new Map(models.map(m => [m, null]))); },

    // Load a model ahead of its first call: an empty request loads it.
    async preload(service, model, ms = 120000) {
        try { await postJson(`${ollamaRoot(service.address)}/api/chat`, headersFor(service), { model, messages: [] }, ms); }
        catch (_) { /* a preload that fails changes nothing */ }
    }
};

function fullName(model, have) {
    const m = String(model || '');
    if (have.has(m)) return m;
    if (!m.includes(':') && have.has(`${m}:latest`)) return `${m}:latest`;
    return null;
}

// --- OPENAI-STYLE ---
// The first token's likeliest spellings and their odds, when the server gave them.
const oddsOf = choice => {
    const first = choice && choice.logprobs && Array.isArray(choice.logprobs.content) ? choice.logprobs.content[0] : null;
    const top = first && Array.isArray(first.top_logprobs) ? first.top_logprobs : null;
    return top && top.length ? top.filter(x => x && typeof x.token === 'string' && Number.isFinite(x.logprob)).map(x => ({ token: x.token, p: Math.exp(x.logprob) })) : null;
};
const openai = {
    name: 'openai',
    endpoint(service) { return `${openaiBase(service.address)}/chat/completions`; },

    request(service, entry, want, quirks = {}) {
        let content = want.text;
        if (Array.isArray(want.images) && want.images.length) {
            content = [{ type: 'text', text: want.text },
                ...want.images.map(i => ({ type: 'image_url', image_url: { url: /^data:/.test(i) ? i : `data:image/jpeg;base64,${i}` } }))];
        }
        const messages = typeof want.system === 'string'
            ? [{ role: 'system', content: want.system }, { role: 'user', content }]
            : [{ role: 'user', content }];
        const body = { model: entry.model, messages, stream: false };
        const drop = new Set(quirks.drop || []);
        const rename = quirks.rename || {};
        const notApplied = [];
        const put = (k, v) => {
            if (v === undefined || v === null) return;
            if (drop.has(k)) { notApplied.push(k); return; }
            body[rename[k] || k] = v;
        };
        put('max_tokens', want.maxTokens);
        put('temperature', want.temperature);
        put('top_p', want.topP);
        // --- THE ODDS OF AN ANSWER (Dec 12) ---
        // A firing reads how strongly the model leans to its answer: the log
        // probabilities of the first token's most likely spellings (A FIRING,
        // in mind.js). A server that refuses them is not asked again.
        if (want.odds) { put('logprobs', true); put('top_logprobs', 20); }
        // --- A FRESH FIRING (Dec 14, working-21) ---
        // Each call is a fresh firing that knows only what it is given (A
        // FIRING, in mind.js), and a server that keeps what it was asked before
        // is asked not to reuse it. llama.cpp's server reuses the prompt it
        // last read where a new one starts the same, and on the floor's 8B the
        // odds then moved with the call before: Dana's morning question gave
        // the key 0.775 every time read fresh, and 0.627 and 0.556 after two
        // other calls (runs-w21/probes.md). A server that refuses the field is
        // not asked again (quirkFrom).
        put('cache_prompt', false);
        // A model that spent a whole cap thinking is asked at the lowest effort
        // its server takes, from then on (Dec 9). There is no switch for this in
        // the schema every server shares, so the server says which it takes.
        if (quirks.effort && !drop.has('reasoning_effort')) body.reasoning_effort = quirks.effort;
        // No field in the schema for these: the ring's own budget holds the
        // window, and a penalty other than none is reported as not applied.
        if (Number.isFinite(want.repeatPenalty) && want.repeatPenalty !== 1) notApplied.push('repeat_penalty');
        return { url: this.endpoint(service), headers: headersFor(service), body, notApplied };
    },

    response(json) {
        const choice = json && Array.isArray(json.choices) ? json.choices[0] || {} : {};
        const msg = choice.message || {};
        let text = msg.content;
        if (Array.isArray(text)) text = text.map(p => (p && typeof p.text === 'string' ? p.text : '')).join('');
        const { words, thinking } = apart(text, msg.reasoning_content || msg.reasoning || '');
        const u = (json && json.usage) || {};
        // llama.cpp's server says its pace beside the answer.
        const t = json && json.timings && typeof json.timings === 'object' ? json.timings : null;
        const timing = t && [t.prompt_n, t.prompt_ms, t.predicted_n, t.predicted_ms].every(Number.isFinite)
            ? { inN: t.prompt_n, inMs: t.prompt_ms, outN: t.predicted_n, outMs: t.predicted_ms } : null;
        return {
            words, thinking, cut: choice.finish_reason === 'length',
            model: (json && json.model) || null,
            tokens: { in: Number.isFinite(u.prompt_tokens) ? u.prompt_tokens : null,
                      out: Number.isFinite(u.completion_tokens) ? u.completion_tokens : null },
            timing,
            odds: oddsOf(choice)
        };
    },

    // A 400 that names a field we sent: try once without it, or by the name
    // the server asks for. top_p goes before temperature: the ring's 1.0 asks
    // for nothing a server would not do, and the temperature is the ring's.
    quirkFrom(status, why, body) {
        if (status !== 400 && status !== 422) return null;
        const w = String(why || '');
        // An effort refused: the next one up, and past the last, none sent.
        if (body && body.reasoning_effort !== undefined && /reasoning/i.test(w)) {
            const next = { none: 'minimal', minimal: 'low' }[body.reasoning_effort];
            return next ? { effort: next } : { drop: ['reasoning_effort'] };
        }
        if (body && body.max_tokens !== undefined && /max_completion_tokens/.test(w)) return { rename: { max_tokens: 'max_completion_tokens' } };
        if (body && body.logprobs !== undefined && /logprob/i.test(w)) return { drop: ['logprobs', 'top_logprobs'] };
        if (body && body.cache_prompt !== undefined && /cache_prompt/.test(w)) return { drop: ['cache_prompt'] };
        if (body && body.top_p !== undefined && /top_p/.test(w)) return { drop: ['top_p'] };
        if (body && body.temperature !== undefined && /temperature/.test(w)) return { drop: ['temperature'] };
        return null;
    },

    async is(service, ms) {
        const r = await getJson(`${openaiBase(service.address)}/models`, headersFor(service, false), ms);
        return !!(r.ok && r.json && (Array.isArray(r.json.data) || r.json.object === 'list'));
    },

    async ask(service, models = [], ms = 3000) {
        const r = await getJson(`${openaiBase(service.address)}/models`, headersFor(service, false), ms);
        if (!r.ok || !r.json || !Array.isArray(r.json.data)) return { alive: r.status > 0, models: null, caps: {} };
        const ids = r.json.data.map(m => m && m.id).filter(id => typeof id === 'string');
        const caps = {};
        for (const model of models) {
            const m = r.json.data.find(x => x && x.id === model);
            const ctx = m && (Number.isFinite(m.context_length) ? m.context_length : Number.isFinite(m.max_model_len) ? m.max_model_len : null);
            if (m) caps[model] = { vision: null, thinking: null, context: ctx };
        }
        return { alive: true, models: ids, caps };
    },

    has(models, model) { return models.includes(model); },

    async preload() { /* nothing to load: the server holds its own */ }
};

// A server that refuses both askings for want of a key (401 or 403) is there,
// and asks for one: a hosted OpenAI-style server lists its models only to a
// caller with a key.
async function wantsKey(service, ms = 3000) {
    const ask = async url => { try { return (await getJson(url, headersFor(service, false), ms)).status; } catch (_) { return 0; } };
    const codes = [await ask(`${openaiBase(service.address)}/models`), await ask(`${ollamaRoot(service.address)}/api/version`)];
    return codes.some(c => c === 401 || c === 403);
}

// Which one is this? Ask Ollama's question first: Ollama answers the
// OpenAI-style one too. A server that answers neither is not decided here.
// `until` is when the asking has to be done by: the call's own time.
async function detect(service, until) {
    const left = () => Math.max(50, Math.min(3000, until - Date.now()));
    try { if (await ollama.is(service, left())) return 'ollama'; } catch (_) { /* not answered */ }
    if (Date.now() >= until) return null;
    try { if (await openai.is(service, left())) return 'openai'; } catch (_) { /* not answered */ }
    return null;
}

module.exports = { ollama, openai, detect, wantsKey, errorText, apart, ollamaRoot, openaiBase, trimSlash, headersFor, postLong };
