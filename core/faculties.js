/**
 * faculties.js - The faculties: the thalamus one scale in.
 *
 * sensoryBus.js holds the eyes' lines, and network.js other rings' (the
 * thalamus one scale up). The ring's own faculties are lines too, one scale
 * in: language, with its dream, and sight. A line lists entries, a service
 * and a model each, in the operator's order. A call walks its line, and the
 * first entry that answers is the voice for that call.
 *
 * Paul: "we want to be able to plug in to anything, convert teh signals and
 * relay them to the ring and back." "it should be hot swap-able. so each
 * endpoint should be swap able while the ring node is running." "services and
 * addresses need to be easily set, and heirarchies of requests, like what
 * model gets tried in what order."
 *
 * THE WALK. Services that answer, or haven't been heard from yet, first;
 * quiet ones after; an entry that can't do this call goes last, and is never
 * skipped when nothing else is left, so a line of one entry is always tried,
 * as before. Among equals, the heaviest first, and then the order written.
 * The whole walk lives inside the profile's time budget.
 *
 * THE WEIGHT is the one function. An answered call is one tick of its line's
 * clock: every entry on the line decays by it, and the entry that answered
 * also gains. So a voice that keeps answering levels off at held(), 100, and
 * doesn't grow without end. A heartbeat ticks nothing, and a call that fails
 * earns nothing. Under the floor the weight lapses and leaves whole; the entry
 * is the operator's and stays. After a short outage the first entry is still
 * the heaviest; after a long one the fallback is the habit: one that answers
 * every call passes a first entry at 100 after about 69 calls.
 *
 * ASK, DON'T GUESS. A call no one answers makes its service quiet at once, and
 * the heartbeat asks each service what it has. Unknown is not can't: a server
 * that doesn't answer the asking is still tried, and the call is the ask.
 * Can't is said by the server, or by what it said it has: the model isn't
 * there, it can't see, or its window can't hold the ring's.
 *
 * HEARING AND VOICE (Dec 9). Two more slots, beside language and sight:
 * hearing takes sound and gives words, the voice takes words and gives sound.
 * Each is a line like the others, walked in order, weighed by the one
 * function, and swapped while the node runs. An entry is one of the programs
 * the .env names, whisper.cpp and Piper, or a model on any server with the
 * OpenAI-style audio endpoints: /audio/transcriptions for hearing,
 * /audio/speech for the voice. A program to run comes only from the .env: the page and
 * faculties.json can put one on a line and order it, never name a new one.
 * With no line written for them, the .env's programs are the lines, as before.
 *
 * WHERE THE LINES COME FROM. The operator's lines are data/faculties.json,
 * written by the page or by hand and read while the node runs; a bad edit is
 * refused and the last good lines stay. The weights are the node's own, in
 * data/faculties.weights.json. With no file the .env is the line, read as
 * before, nothing is asked that needn't be, and nothing is written: a node no
 * one has touched runs as it did.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const config = require('../config');
const dialects = require('./dialects');

// --- THE FUNCTION ---
// One weight per item, at every scale. Use raises it by the gain; each tick of
// the scale's own clock lowers it by the decay. Under the floor the item
// leaves whole; crossing the ceiling upward is reported once, to the scale
// above. The same text sits in every home that holds a scale: retina.js,
// cochlea.js, sensor.js, sensoryBus.js, memory.js, milestones.js, network.js
// and this file. Change one and change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

// The kinds of call the ring makes, and the faculty each belongs to. A kind
// with a line of its own walks it; any other walks its faculty's. Naming what
// the eyes saw is a sense turn's gather, so it walks the gather line. Asleep,
// the knower's lines and the settling are the dream's (isDream): a dream line
// takes them before their own.
const KINDS = ['reply', 'gather', 'compare', 'judge', 'lines', 'settle', 'read', 'dream', 'audit', 'see'];
const facultyOf = kind => (kind === 'see' ? 'sight' : 'language');
const AUDIO_LINES = new Set(['hearing', 'voice']);
const LINE_NAMES = new Set(['language', 'sight', ...KINDS, ...AUDIO_LINES]);
const FORMATS = new Set(['ollama', 'openai']);
const TIERS_OK = new Set(['full', 'standard', 'minimal']);
const WHERES = new Set(['this machine', 'your network', 'hosted']);
const keyOf = e => `${e.service}·${e.model}`;
// An entry as a memory names it: a program's model by its file's name, so no
// path on this machine goes into a ring; a server's model as the server names it.
const labelOf = c => (c && c.s && c.s.program
    ? `${c.e.service}·${path.basename(String(c.model || '')).replace(/\.(bin|onnx)$/i, '')}` : (c ? keyOf(c.e || c) : null));

// --- THE PROGRAMS ON THIS MACHINE ---
// whisper.cpp and Piper, as the .env names them, each an entry on its line.
// Piper's voice for a ring is PIPER_VOICE_ and the ring's id, as before.
const PROGRAM_LINE = Object.assign(Object.create(null), { 'whisper.cpp': 'hearing', piper: 'voice' });
const PER_RING = 'per ring';
function programsOf() {
    const out = [];
    if (process.env.WHISPER_PATH && process.env.WHISPER_MODEL) out.push({ name: 'whisper.cpp', program: process.env.WHISPER_PATH, model: process.env.WHISPER_MODEL, line: 'hearing' });
    if (process.env.PIPER_PATH) out.push({ name: 'piper', program: process.env.PIPER_PATH, model: process.env.PIPER_VOICE || PER_RING, line: 'voice' });
    return out;
}
// The lines with the programs in: the .env's program is the service, its
// model the .env's, and a line no one wrote is the program alone.
function withPrograms(set) {
    const programs = programsOf();
    const byName = new Map(programs.map(p => [p.name, p]));
    const lines = Object.assign({}, set.lines);
    for (const [name, list] of Object.entries(lines)) {
        if (!AUDIO_LINES.has(name) || !Array.isArray(list)) continue;
        lines[name] = list.map(e => (byName.has(e.service) ? Object.assign({}, e, { model: byName.get(e.service).model }) : e));
    }
    for (const p of programs) if (!Array.isArray(lines[p.line])) lines[p.line] = [{ service: p.name, model: p.model }];
    return {
        services: [...set.services.filter(s => !(s.name in PROGRAM_LINE)),
                   ...programs.map(p => ({ name: p.name, program: p.program, model: p.model, format: p.name, where: 'this machine' }))],
        lines
    };
}

// Where a service lives, so a memory leaving the house is always in sight.
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?)$/i;
const PRIVATE = /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|[^.]+|.+\.(local|lan|home|internal))$/i;
function whereOf(s) {
    if (s && typeof s.where === 'string' && s.where) return s.where;
    let host = '';
    try { host = new URL(s.address).hostname; } catch (_) { return 'unknown'; }
    if (LOCAL.test(host)) return 'this machine';
    if (PRIVATE.test(host)) return 'your network';
    return 'hosted';
}

// --- THE MACHINE'S PACE (Dec 10) ---
// A call is given the time its machine needs. The profile's budget
// (budgets.modelCallMs) was all of it, and it was set for the floor's card.
// On this machine's CPU, two cores, the same 8B reads about 25 tokens a
// second and writes 2.3 to 2.6: a 500-token reply after a 1,100-token prompt
// needs about four minutes, and core gave every call three. Two replies in
// 65 ran out, and their turns were lost (Dec 9). So each answer teaches its
// entry its pace: how long a token takes to read and to write, from what the
// server says of its own (THE SERVER SAYS ITS PACE, dialects.js), and what the
// rest of the call took; or, from a server that doesn't say, one rate from
// its tokens and the time the call took, a token read counted as a tenth of
// one written (on this CPU, 39 ms and 388). A call is then given what that
// pace needs for its size, and half again, never less than the profile's
// budget and never more than `budgets.modelCallMaxMs`. An entry with no pace
// yet is given the profile's budget, as before, and when that runs out it is
// given twice as much the next time, up to the most, until an answer teaches
// its pace. A server that never answers still ends.
const PACE_MARGIN = 1.5;      // half again what the pace needs
const PACE_NEW = 0.3;         // how far one answer moves what is known
const READ_SHARE = 0.1;       // with no timings, a token read as a tenth of one written
const IMAGE_TOKENS = 768;     // an image as a model reads it: llava's 576, moondream's 729
const timeWords = ms => (ms < 1000 ? `${ms} ms` : ms < 120000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`);

// A call that got no answer, in the words the turn has always logged; past
// the profile's budget, the time its pace asked for (THE MACHINE'S PACE).
function saidOf(error, budget, profile) {
    return error && (error.name === 'TimeoutError' || error.name === 'AbortError')
        ? (profile && budget > profile ? `no answer within ${timeWords(budget)}, the time its pace asked for (the profile's budget is ${timeWords(profile)})`
            : `no answer within the profile's budget (${budget < 1000 ? `${budget} ms` : `${Math.round(budget / 1000)} s`})`)
        : String(error && error.message || error)
            + (error && error.cause && error.cause.code ? ` (${error.cause.code})` : '');
}

// The operator's file, as it must be to be taken. Null when it can be.
function validate(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return 'it is not an object';
    if (!Array.isArray(x.services) || !x.services.length) return 'it lists no services';
    const names = new Set();
    for (const s of x.services) {
        if (!s || typeof s !== 'object' || Array.isArray(s)) return 'a service is not an object';
        if (typeof s.name !== 'string' || !s.name.trim()) return 'a service has no name';
        if (s.name.trim() in PROGRAM_LINE || s.program !== undefined) return `${s.name} names a program; a program to run is set in the .env, not here`;
        if (names.has(s.name.trim())) return `two services are named ${s.name}`;
        names.add(s.name.trim());
        let u;
        try { u = new URL(String(s.address)); } catch (_) { return `${s.name}'s address isn't an address`; }
        if (!/^https?:$/.test(u.protocol)) return `${s.name}'s address isn't http or https`;
        if (s.format != null && !FORMATS.has(s.format)) return `${s.name}'s format is ${s.format}, not ollama or openai`;
        if (s.key != null && typeof s.key !== 'string') return `${s.name}'s key isn't text`;
        if (s.headers != null && (typeof s.headers !== 'object' || Array.isArray(s.headers))) return `${s.name}'s headers aren't an object`;
        if (s.where != null && !WHERES.has(s.where)) return `${s.name} is said to live ${s.where}; it lives on this machine, your network, or hosted`;
    }
    if (!x.lines || typeof x.lines !== 'object' || Array.isArray(x.lines)) return 'it has no lines';
    if (!Array.isArray(x.lines.language) || !x.lines.language.length) return 'it has no language line';
    for (const [name, list] of Object.entries(x.lines)) {
        if (!LINE_NAMES.has(name)) return `there is no line called ${name}`;
        if (!Array.isArray(list)) return `the ${name} line isn't a list`;
        for (const e of list) {
            if (!e || typeof e !== 'object' || Array.isArray(e)) return `an entry on the ${name} line isn't an object`;
            const svc = String(e.service || '').trim();
            const prog = PROGRAM_LINE[svc];
            if (!names.has(svc) && !prog) return `the ${name} line names ${e.service}, which isn't a service`;
            if (prog && prog !== name) return `${svc} is a ${prog} card; it can't go on the ${name} line`;
            if (typeof e.model !== 'string' || !e.model.trim()) return `an entry on the ${name} line has no model`;
            if (e.tier != null && !TIERS_OK.has(e.tier)) return `${e.service}·${e.model}'s tier is ${e.tier}`;
            if (e.voice != null && typeof e.voice !== 'string') return `${e.service}·${e.model}'s voice isn't text`;
            if (e.voices != null && (typeof e.voices !== 'object' || Array.isArray(e.voices) || Object.values(e.voices).some(v => typeof v !== 'string')))
                return `${e.service}·${e.model}'s voices aren't a ring and a voice each`;
            // An entry's `near` was the comparison's (Dec 10), which is gone
            // (Dec 12). A file that still says it loads, and it is let go.
            // --- EACH MODEL ITS OWN WINDOW (Dec 12) ---
            // Paul: "a models token budget therefore determines capability.
            // 2048 is the floor." An entry may say the window its model is
            // given, in tokens, 2,048 or more. One that says nothing takes the
            // profile's (budgets.window, in config.js).
            if (e.window != null && !(Number.isInteger(e.window) && e.window >= 2048)) return `${e.service}·${e.model}'s window is ${JSON.stringify(e.window)}, not a whole number of tokens from 2048 up`;
        }
    }
    return null;
}
function normalize(x) {
    return {
        services: x.services.map(s => {
            const out = { name: s.name.trim(), address: String(s.address).trim() };
            if (s.format) out.format = s.format;
            if (s.key) out.key = s.key;
            if (s.headers && Object.keys(s.headers).length) out.headers = s.headers;
            if (s.where) out.where = s.where;
            return out;
        }),
        lines: Object.fromEntries(Object.entries(x.lines).map(([n, l]) => [n, l.map(e => {
            const out = { service: String(e.service).trim(), model: e.model.trim() };
            if (e.tier) out.tier = e.tier;
            if (e.voice) out.voice = e.voice;
            if (e.voices && Object.keys(e.voices).length) out.voices = e.voices;
            if (Number.isInteger(e.window)) out.window = e.window;
            if (e.off) out.off = true;
            return out;
        })]))
    };
}

class Faculties {
    constructor() {
        this.adapter = null;        // the language door, read for the seed
        this.saved = null;          // the operator's lines, once written
        this.services = new Map();  // service key -> what the node knows of it
        this.weights = {};          // line -> entry -> weight
        this.quirks = new Map();    // service key | model -> what the server refused
        this.formats = new Map();   // address -> format, asked or guessed
        this.pace = new Map();      // entry -> its machine's pace (THE MACHINE'S PACE)
        this.timer = null;
        this.watching = false;
        this.saveTimer = null;
        this.lastText = null;
    }

    attach(adapter) { this.adapter = adapter; }
    get dir() { return config.paths.data; }
    get file() { return path.join(this.dir, 'faculties.json'); }
    get weightsFile() { return path.join(this.dir, 'faculties.weights.json'); }
    get p() { return config.scales.faculty; }
    mode() { return this.saved ? 'file' : 'seed'; }

    // --- THE SEED: the .env, read as before ---
    // Read at each call, so what moves the adapter moves the line.
    seed() {
        const a = this.adapter || {};
        const L = config.llm;
        const provider = a.provider !== undefined ? a.provider : L.provider;
        const format = provider ? (provider === 'ollama' ? 'ollama' : 'openai') : null;
        const llm = { name: 'llm', address: a.baseUrl || L.baseUrl, ...(format ? { format } : {}), ...(L.apiKey ? { key: L.apiKey } : {}) };
        const services = [llm];
        const lines = {
            language: [{ service: 'llm', model: L.model }],
            sight: [{ service: 'llm', model: process.env.VISION_MODEL || 'llava' }]
        };
        // Dreaming on a second machine: the dream's own line, as before with
        // no fallback. The operator can give it one.
        if (L.dreamUrl) {
            services.push({ name: 'dream', address: L.dreamUrl, ...(format ? { format } : {}), ...(L.apiKey ? { key: L.apiKey } : {}) });
            lines.dream = [{ service: 'dream', model: L.model }];
        }
        return { services, lines };
    }
    current() { return withPrograms(this.saved || this.seed()); }

    sKey(s) { return `${s.name}@${dialects.trimSlash(s.address || s.program)}`; }
    stateOf(sk) {
        let st = this.services.get(sk);
        if (!st) {
            st = { heard: 0, quiet: false, why: null, format: null, models: null, caps: {}, cant: new Map(), asked: 0 };
            this.services.set(sk, st);
        }
        return st;
    }
    heard(sk) { const st = this.stateOf(sk); st.heard = Date.now(); st.quiet = false; st.why = null; }
    quiet(sk, why) { const st = this.stateOf(sk); st.quiet = true; st.why = why; }
    isQuiet(st) {
        if (st.quiet) return true;
        // While the heartbeat asks, one that misses three reads as quiet.
        return !!(this.saved && st.heard && Date.now() - st.heard > this.p.quietAfter * this.p.heartbeatMs);
    }
    lightOf(st) { return this.isQuiet(st) ? 'quiet' : st.heard ? 'answering' : 'never heard'; }

    // --- START: read what the operator wrote, and keep reading it ---
    start({ watch = true } = {}) {
        this.load(true);
        if (watch && !this.watching) {
            this.watching = true;
            fs.watchFile(this.file, { interval: 2000 }, () => this.load(false));
        }
        return this;
    }
    stop() {
        if (this.watching) { fs.unwatchFile(this.file); this.watching = false; }
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; this.writeWeights(); }
    }

    load(first) {
        let text = null;
        try { text = fs.readFileSync(this.file, 'utf8'); } catch (_) { text = null; }
        if (text === null) {
            if (this.saved) console.log('🧠 FACULTIES: faculties.json is gone; the .env is the line again.');
            this.saved = null;
            this.lastText = null;
            this.beat();
            return;
        }
        if (text === this.lastText) return;
        let parsed = null, why = null;
        try { parsed = JSON.parse(text); why = validate(parsed); } catch (e) { why = `it isn't JSON (${e.message})`; }
        this.lastText = text;
        if (why) {
            console.log(`🧠 FACULTIES: refused the edit to faculties.json: ${why}. `
                + (this.saved ? 'The last good lines stay.' : 'The .env is the line.'));
            return;
        }
        const had = !!this.saved;
        // The lines as they ran, programs in, so an order is compared with
        // the one it replaces. At start there is none: the kept weights hold.
        const old = had || !first ? this.current() : null;
        this.saved = normalize(parsed);
        if (!had) this.loadWeights();
        this.prune(old);
        console.log(`🧠 FACULTIES: ${had ? 'the lines changed' : 'the lines are faculties.json\'s'}. ${this.describe().join(' · ')}`);
        if (first) this.envSays();
        this.beat(true);
    }

    // A saved file and an .env that disagree: the file holds, and says so.
    envSays() {
        const L = config.llm;
        const first = (this.saved.lines.language || [])[0];
        const s = first && this.saved.services.find(x => x.name === first.service);
        if (!s) return;
        const same = dialects.trimSlash(s.address) === dialects.trimSlash(L.baseUrl) && first.model === L.model;
        if (!same) console.log(`🧠 FACULTIES: the .env names ${L.model} at ${L.baseUrl}; faculties.json holds, `
            + `and its language line starts with ${keyOf(first)} at ${s.address}.`);
    }

    describe() {
        const set = this.current();
        return Object.entries(set.lines).map(([name, list]) =>
            `${name}: ${list.filter(e => !e.off).map(e => {
                const s = set.services.find(x => x.name === e.service);
                return `${keyOf(e)} (${s ? whereOf(s) : 'no service'})`;
            }).join(' → ') || 'nothing'}`);
    }

    // --- THE OPERATOR SETS THE LINES ---
    // A key left out keeps the one already set; null clears it. The page never
    // reads a key back, nor a header's value.
    save(next) {
        if (!next || typeof next !== 'object') return { ok: false, why: 'there was nothing to save' };
        const old = this.current();
        const merged = Object.assign({}, next, {
            // The .env's programs come back as the page showed them: not the file's.
            services: Array.isArray(next.services) ? next.services.filter(s => !(s && (s.fromEnv || (s.name in PROGRAM_LINE && s.program !== undefined)))).map(s => {
                if (!s || typeof s !== 'object') return s;
                // A key or headers left out keep what is set; the page never has them.
                // --- A KEY STAYS WITH ITS ADDRESS (Dec 22, working-26) ---
                // Only while the service is at the same address, a trailing
                // slash aside. Until working-26 they were kept by the
                // service's name alone, so a service saved under its old name
                // at a new address sent its old key there (5.6's read of the
                // repo, Dec 21). A new address starts with neither.
                const named = old.services.find(o => o.name === s.name);
                const here = o => dialects.trimSlash(String(o.address || o.program || ''));
                const was = named && here(named) === here(s) ? named : {};
                return Object.assign({}, s,
                    s.key === undefined ? { key: was.key || null } : {},
                    s.headers === undefined ? { headers: was.headers || null } : {});
            }) : next.services
        });
        const why = validate(merged);
        if (why) return { ok: false, why };
        const clean = normalize(merged);
        const text = JSON.stringify(clean, null, 2) + '\n';
        try {
            fs.mkdirSync(this.dir, { recursive: true });
            fs.writeFileSync(this.file, text);
        } catch (e) { return { ok: false, why: `faculties.json couldn't be written (${e.message})` }; }
        const had = !!this.saved;
        this.lastText = text;
        this.saved = clean;
        if (!had) this.loadWeights();
        this.prune(old);
        console.log(`🧠 FACULTIES: the operator set the lines. ${this.describe().join(' · ')}`);
        this.preloadSwaps(old, clean);
        this.beat(true);
        return { ok: true };
    }

    // A model the operator moved to the front is loaded ahead of its first
    // call. Only on the operator's swap: a fallback never churns the GPU.
    preloadSwaps(old, next) {
        for (const [name, list] of Object.entries(next.lines)) {
            if (AUDIO_LINES.has(name)) continue;
            const now = list.find(e => !e.off);
            const was = (old.lines[name] || []).find(e => !e.off);
            if (!now || (was && keyOf(was) === keyOf(now))) continue;
            const s = next.services.find(x => x.name === now.service);
            if (!s) continue;
            (async () => {
                const f = await this.formatOf(s, Date.now() + 3000).catch(() => null);
                if (f !== 'ollama') return;
                console.log(`🧠 FACULTIES: loading ${keyOf(now)} ahead of its first call on the ${name} line.`);
                await dialects.ollama.preload(s, now.model);
            })();
        }
    }

    // Weights for entries no longer on their line go with them. A line the
    // operator wrote, or put in a new order, starts from that order: its first
    // entry as if it had answered every call the line remembers, the rest with
    // nothing, in the order written. A short outage of the first and it is
    // first again; a long one and the fallback has become the habit. (Until
    // the rig's evening on Nov 24 every entry started with nothing, and one
    // answer from a fallback while the new first was out made the fallback
    // first for good: the operator's order held for no calls at all. Until
    // Dec 9 the first lines written over the .env's kept the .env's weights,
    // so the .env's entry stayed first over the operator's new first.)
    prune(old = null) {
        const set = this.current();
        for (const [line, all] of Object.entries(set.lines)) {
            const list = (all || []).filter(e => !e.off);
            const now = list.map(keyOf);
            const was = old ? (old.lines[line] || []).filter(e => !e.off).map(keyOf) : null;
            const W = this.weights[line];
            if (!W || (was && was.join('\n') !== now.join('\n'))) {
                if (W) console.log(`🧠 FACULTIES: the ${line} line is in a new order; its weights start again from it.`);
                this.startFrom(line, list);
                continue;
            }
            const keys = new Set(now);
            for (const k of Object.keys(W)) if (!keys.has(k)) delete W[k];
        }
        for (const line of Object.keys(this.weights)) if (!set.lines[line]) delete this.weights[line];
    }
    // The calls a line remembers: 1 / (1 - decay), a hundred at 0.99.
    held() {
        const d = Number(this.p.decay);
        return Math.round(1 / Math.max(1e-6, 1 - (Number.isFinite(d) ? d : 0.99)));
    }
    startFrom(line, list) {
        const first = (list || []).filter(e => e && !e.off)[0];
        this.weights[line] = first ? { [keyOf(first)]: this.held() } : {};
        this.saveWeightsSoon();
    }
    // The operator's lever: a line starts again from the order written, its
    // habit set aside (after a long outage, say, the fallback has become it).
    restart(line) {
        const set = this.current();
        if (!Array.isArray(set.lines[line])) return { ok: false, why: `there is no ${line} line` };
        this.startFrom(line, set.lines[line]);
        console.log(`🧠 FACULTIES: the ${line} line starts again from its order.`);
        return { ok: true };
    }

    loadWeights() {
        try {
            const w = JSON.parse(fs.readFileSync(this.weightsFile, 'utf8'));
            if (w && typeof w === 'object') {
                for (const [line, W] of Object.entries(w)) {
                    if (!W || typeof W !== 'object') continue;
                    this.weights[line] = {};
                    for (const [k, v] of Object.entries(W)) if (Number.isFinite(v)) this.weights[line][k] = v;
                }
            }
        } catch (_) { /* no weights yet: every entry starts unweighed */ }
    }
    saveWeightsSoon() {
        if (!this.saved || this.saveTimer) return;
        this.saveTimer = setTimeout(() => { this.saveTimer = null; this.writeWeights(); }, 5000);
        if (this.saveTimer.unref) this.saveTimer.unref();
    }
    writeWeights() {
        if (!this.saved) return;
        try { fs.writeFileSync(this.weightsFile, JSON.stringify(this.weights, null, 2) + '\n'); } catch (_) { /* kept in memory */ }
    }

    // --- THE HEARTBEAT ASKS; IT TICKS NOTHING ---
    beat(soon = false) {
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        if (!this.saved) return;      // the seed asks only when it needs to
        const run = async () => {
            this.timer = null;
            const set = this.current();
            const used = new Set(Object.values(set.lines).flat().map(e => e.service));
            for (const s of set.services) if (used.has(s.name)) await this.askService(s).catch(() => null);
            if (this.saved && !this.timer) {
                this.timer = setTimeout(run, this.p.heartbeatMs);
                if (this.timer.unref) this.timer.unref();
            }
        };
        this.timer = setTimeout(run, soon ? 0 : this.p.heartbeatMs);
        if (this.timer.unref) this.timer.unref();
    }

    modelsOn(name) {
        const set = this.current();
        return [...new Set(Object.values(set.lines).flat().filter(e => e.service === name).map(e => e.model))];
    }

    // Which format? Set by the operator or the .env, asked, or, when nobody
    // answers the asking, today's rule: a local address is Ollama. The box's
    // own port needs no asking.
    async formatOf(s, until) {
        if (s.format && FORMATS.has(s.format)) return s.format;
        const addr = dialects.trimSlash(s.address);
        const known = this.formats.get(addr);
        if (known && (known.asked || Date.now() < known.until)) return known.format;
        if (/:11434(\/|$)/.test(addr)) { this.formats.set(addr, { format: 'ollama', asked: true }); return 'ollama'; }
        const f = await dialects.detect(s, until).catch(() => null);
        if (f) {
            this.formats.set(addr, { format: f, asked: true });
            console.log(`🧠 FACULTIES: ${s.name} at ${addr} answers as ${f === 'ollama' ? 'Ollama' : 'an OpenAI-style server'}.`);
            return f;
        }
        const guess = /(^|\/\/)(localhost|127\.0\.0\.1|\[::1\])|:11434/.test(addr) ? 'ollama' : 'openai';
        this.formats.set(addr, { format: guess, asked: false, until: Date.now() + this.p.heartbeatMs });
        return guess;
    }

    // Ask a service what it has: alive or not, its models, what each can do.
    async askService(s, ms = 3000) {
        const sk = this.sKey(s);
        const st = this.stateOf(sk);
        if (s.program) {
            try { fs.accessSync(s.program, fs.constants.X_OK); this.heard(sk); return { ok: true, format: s.format }; }
            catch (_) { this.quiet(sk, `${s.program} can't be run`); return { ok: false, why: st.why, format: s.format }; }
        }
        const fmt = await this.formatOf(s, Date.now() + ms);
        st.format = fmt;
        let got;
        try { got = await dialects[fmt].ask(s, this.modelsOn(s.name), ms); }
        catch (e) { this.quiet(sk, saidOf(e, ms)); return { ok: false, why: st.why, format: fmt }; }
        if (got.alive) this.heard(sk);
        if (got.models) { st.models = got.models; st.caps = Object.assign({}, st.caps, got.caps); }
        st.asked = Date.now();
        for (const [m, c] of st.cant) if (c.until <= Date.now()) st.cant.delete(m);
        return { ok: true, format: fmt, models: got.models, caps: got.caps };
    }

    // An address the operator is about to add: what is there?
    // With the key the operator typed beside it, if any: it is used to ask,
    // and goes no further than the asking until the lines are saved.
    async askAddress(address, format = null, key = null) {
        const s = { name: 'new', address, ...(format ? { format } : {}), ...(key ? { key } : {}) };
        try { new URL(address); } catch (_) { return { ok: false, why: 'that isn\'t an address' }; }
        const fmt = format || await dialects.detect(s, Date.now() + 8000).catch(() => null);
        if (!fmt && await dialects.wantsKey(s).catch(() => false))
            return { ok: false, needsKey: true, why: key ? 'it refused the key' : 'it asks for a key', where: whereOf(s) };
        if (!fmt) return { ok: false, why: 'nothing there answered as Ollama or as an OpenAI-style server', where: whereOf(s) };
        let got = { models: null };
        try { got = await dialects[fmt].ask(s, [], 4000); } catch (e) { return { ok: false, why: saidOf(e, 4000), format: fmt, where: whereOf(s) }; }
        return { ok: true, format: fmt, models: got.models || [], where: whereOf(s) };
    }

    // What the node has learned an entry can't do, or null.
    cantOf(c, kind, want) {
        const st = this.stateOf(c.sk);
        const learned = st.cant.get(c.model);
        if (learned && learned.until > Date.now()) return learned.why;
        if (Array.isArray(st.models) && st.format && !dialects[st.format].has(st.models, c.model))
            return `${c.model} isn't on ${c.e.service}`;
        const cap = st.caps[c.model] || {};
        if (kind === 'see' && cap.vision === false) return `${c.model} can't see`;
        const w = c.e && Number.isInteger(c.e.window) ? c.e.window : want.window;
        if (kind !== 'see' && Number.isFinite(cap.context) && Number.isFinite(w) && cap.context < w)
            return `${c.model} holds ${cap.context} tokens, and the ring's window is ${w}`;
        return null;
    }

    lineFor(kind, isDream, set) {
        const L = set.lines;
        // Hearing and voice are their own lines: an empty one is off, and
        // never falls back to the language line.
        if (AUDIO_LINES.has(kind)) return kind;
        if (isDream && Array.isArray(L.dream) && L.dream.some(e => !e.off)) return 'dream';
        if (Array.isArray(L[kind]) && L[kind].some(e => !e.off)) return kind;
        return facultyOf(kind);
    }

    order(lineName, list, set, kind, want) {
        const W = this.weights[lineName] || {};
        const out = [];
        list.forEach((e, i) => {
            const s = set.services.find(x => x.name === e.service);
            if (!s) return;
            const sk = this.sKey(s);
            const st = this.stateOf(sk);
            const c = { e, i, s, sk, key: keyOf(e), model: e.model, tier: e.tier, w: Number.isFinite(W[keyOf(e)]) ? W[keyOf(e)] : 0 };
            c.cant = this.cantOf(c, kind, want);
            // Unknown is not can't: an entry not yet heard from is tried
            // as one that answers.
            c.rank = c.cant ? 3 : this.isQuiet(st) ? 2 : 0;
            out.push(c);
        });
        // A vote is one instrument: its samples go to the entry that answered the first.
        if (want.pin) return out.filter(c => c.key === want.pin);
        out.sort((a, b) => a.rank - b.rank || b.w - a.w || a.i - b.i);
        return out;
    }

    // The first entry a call of this kind would try now, for what is shown.
    labelOf(c) { return labelOf(c); }
    first(kind) {
        const set = this.current();
        const lineName = this.lineFor(kind, false, set);
        const list = (set.lines[lineName] || []).filter(e => !e.off);
        return this.order(lineName, list, set, kind, { window: this.adapter ? this.adapter.window : undefined })[0] || null;
    }

    // Every entry on the line ticks: each decays, and the entry that answered
    // also gains. The heaviest is the habit: when another becomes it, the
    // node says so, and how the operator sets it aside.
    tick(lineName, list, answered) {
        const p = this.p;
        const W = this.weights[lineName] || (this.weights[lineName] = {});
        const heaviest = () => list.map(keyOf).filter(k => Number.isFinite(W[k])).sort((a, b) => W[b] - W[a])[0] || null;
        const habit = heaviest();
        for (const e of list) {
            const k = keyOf(e);
            if (k === answered || !Number.isFinite(W[k])) continue;
            const o = weigh(W[k], 1, 0, p);
            if (o.below) {
                delete W[k];
                console.log(`🧠 FACULTIES: ${k}'s weight on the ${lineName} line lapsed; the entry stays.`);
            } else W[k] = o.w;
        }
        if (Number.isFinite(W[answered])) {
            // Tick the answering entry as well so steady-state weight plateaus at
            // gain / (1 - decay) (= held(), 100 at 0.99) instead of growing unbounded.
            const o = weigh(W[answered], 1, 1, p);
            W[answered] = o.w;
            if (o.crossed) console.log(`🧠 FACULTIES: ${answered} has answered enough on the ${lineName} line to be trusted.`);
        } else W[answered] = p.start;
        const now = heaviest();
        const written = list[0] ? keyOf(list[0]) : null;
        if (now && habit && now !== habit) console.log(`🧠 FACULTIES: ${now} is now the habit on the ${lineName} line${now !== written
            ? `, ahead of ${written}, first as written; "start again from this order" on the panel sets the habit aside` : ''}.`);
        this.saveWeightsSoon();
    }

    // --- ONE CALL: walk the line ---
    async call(kind, want) {
        const t0 = Date.now();
        const budget = config.budgets.modelCallMs;
        const most = Math.max(budget, config.budgets.modelCallMaxMs);
        let deadline = t0 + budget;
        const set = this.current();
        const lineName = this.lineFor(kind, want.isDream, set);
        const list = (set.lines[lineName] || []).filter(e => e && !e.off);
        const items = this.order(lineName, list, set, kind, want);
        const walk = [];
        let last = null;
        for (const c of items) {
            // What this entry's pace needs for this call, up to the most
            // (THE MACHINE'S PACE).
            const need = this.needOf(c, want);
            if (need && Date.now() + need > deadline) {
                deadline = Math.min(t0 + most, Date.now() + need);
                this.stretched(c, need, budget, most);
            }
            if (Date.now() >= deadline) {
                walk.push({ entry: c.key, outcome: 'no time left' });
                last = last || { status: 0, error: saidOf({ name: 'TimeoutError' }, deadline - t0, budget), endpoint: null, transport: null };
                break;
            }
            const r = await this.tryEntry(c, kind, want, deadline, deadline - t0, budget);
            walk.push(r.step);
            if (r.answered) {
                this.tick(lineName, list, c.key);
                if (walk.length > 1) console.log(`🧠 FACULTIES: ${walk.slice(0, -1).map(w => `${w.entry} ${w.outcome}${w.why ? ` (${w.why})` : ''}`).join('; ')}; ${c.key} answered.`);
                return this.report(true, r, c, walk, t0, lineName);
            }
            last = Object.assign({ c }, r);
        }
        if (!items.length) last = { status: 0, error: `the ${lineName} line has no entry to try`, endpoint: null, transport: null };
        return this.report(false, last, last && last.c, walk, t0, lineName);
    }

    // --- ONE ENTRY, ASKED BY NAME (Dec 22, working-26) ---
    // A call put to one entry of the line by its key, not walked down it:
    // recall asks this way how the card that answered writes its numbers
    // (THE PAGE FITS THE CARD, in mind.js). Nothing ticks: it is a
    // measurement, not a use of the line.
    async callOne(kind, key, want) {
        const t0 = Date.now();
        const set = this.current();
        const lineName = this.lineFor(kind, want.isDream, set);
        const list = (set.lines[lineName] || []).filter(e => e && !e.off);
        const c = this.order(lineName, list, set, kind, want).find(x => x.key === key);
        if (!c) return this.report(false, { status: 0, error: `no entry ${key} on the ${lineName} line`, endpoint: null, transport: null }, null, [], t0, lineName);
        const budget = config.budgets.modelCallMs;
        const r = await this.tryEntry(c, kind, want, t0 + budget, budget);
        return this.report(!!r.answered, r, c, [r.step], t0, lineName);
    }

    async tryEntry(c, kind, want, deadline, budget, profile = budget) {
        const st = this.stateOf(c.sk);
        const fmt = await this.formatOf(c.s, deadline).catch(() => 'ollama');
        st.format = fmt;
        const dialect = dialects[fmt];
        const qk = `${c.sk}|${c.model}`;
        let quirks = this.quirks.get(qk) || {};
        // What an Ollama model can do is asked once, on its first call, where no
        // heartbeat asks it (a node with no faculties.json): whether it thinks
        // decides whether it is told not to (Dec 9). Unknown is not can't: a
        // server that doesn't answer the asking is called as before.
        if (fmt === 'ollama' && !st.caps[c.model] && !(st.capsAsked || (st.capsAsked = new Set())).has(c.model)) {
            st.capsAsked.add(c.model);
            try {
                const got = await dialect.ask(c.s, [c.model], Math.max(50, Math.min(3000, deadline - Date.now())));
                if (got && got.caps) st.caps = Object.assign({}, st.caps, got.caps);
            } catch (_) { /* unknown is not can't */ }
        }
        const caps = st.caps[c.model] || {};
        // --- THE ENTRY'S DIALS (Dec 10) ---
        // A call's words can be written for the entry that takes it: sight's
        // by the entry's tier, and since Dec 12 the reply's by the entry's
        // window (EACH MODEL ITS OWN WINDOW, above). An entry that says
        // nothing takes the profile's. So a large model first on a line is
        // given what it can take, and the 8B behind it, when it takes the
        // call, is given what it can.
        const text = typeof want.text === 'function' ? want.text(c) : want.text;
        const system = typeof want.system === 'function' ? want.system(c) : want.system;
        const ask = Object.assign({}, want, { text, system }, c.e && Number.isInteger(c.e.window) ? { window: c.e.window } : {});
        // A refusal that names a field the call sent teaches: the field is left
        // out, or sent by the name asked, for that model from then on, and the
        // call is asked again. OpenAI's reasoning models name one field per
        // answer. A refusal that teaches nothing new is the model's can't.
        for (let attempt = 0; attempt < 5; attempt++) {
            const req = dialect.request(c.s, c.e, ask, quirks, caps);
            const left = deadline - Date.now();
            if (left <= 0) {
                const said = saidOf({ name: 'TimeoutError' }, budget, profile);
                return { step: { entry: c.key, outcome: 'no time left' }, status: 0, error: said, endpoint: null, transport: null, text };
            }
            const t = Date.now();
            let res, json = {};
            try {
                // On Node's own http: a call can take longer than fetch's five
                // minutes (A CALL THAT TAKES MORE THAN FIVE MINUTES, dialects.js).
                res = await dialects.postLong(req.url, req.headers, req.body, left);
                json = res.json || {};
            } catch (e) {
                const said = saidOf(e, budget, profile);
                if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) this.ranOut(c, Date.now() - t);
                this.quiet(c.sk, said);
                console.error(`🔴 LLM Error: ${said}`);
                return { step: { entry: c.key, outcome: 'no answer', why: said, ms: Date.now() - t }, status: 0, error: said, endpoint: null, transport: null, text };
            }
            this.heard(c.sk);
            if (res.ok) {
                const out = dialect.response(json || {});
                // THOUGHT PAST ITS CAP (Dec 9): no words, the cap reached, and
                // thoughts where the words should be. The model is asked again
                // not to think, and that is kept for it.
                if (!out.words && out.cut && out.thinking && !quirks.nothink) {
                    quirks = Object.assign({}, quirks, { nothink: true }, fmt === 'openai' && !quirks.effort ? { effort: 'none' } : {});
                    this.quirks.set(qk, quirks);
                    console.log(`🧠 FACULTIES: ${c.key} spent its whole cap thinking; asking again with thinking off, and keeping that for this model.`);
                    continue;
                }
                this.learnPace(c, out, Date.now() - t, ask);
                return { answered: true, out, status: res.status, endpoint: req.url, transport: fmt, notApplied: req.notApplied, text,
                         step: { entry: c.key, outcome: out.cut ? 'answered, cut off at its cap' : 'answered', ms: Date.now() - t } };
            }
            const why = dialects.errorText(json, res.status);
            const q = dialect.quirkFrom ? dialect.quirkFrom(res.status, why, req.body) : null;
            const teaches = q && ((q.drop || []).some(k => !(quirks.drop || []).includes(k))
                || Object.keys(q.rename || {}).some(k => !(quirks.rename || {})[k])
                || (q.effort && q.effort !== quirks.effort));
            if (teaches) {
                quirks = Object.assign({}, quirks, { drop: [...new Set([...(quirks.drop || []), ...(q.drop || [])])], rename: Object.assign({}, quirks.rename, q.rename) },
                                       q.effort ? { effort: q.effort } : {});
                this.quirks.set(qk, quirks);
                console.log(`🧠 FACULTIES: ${c.key} refused part of the call ("${why}"); asking again without it, and keeping that for this model.`);
                continue;
            }
            console.error(`[LLM] ${res.status} from ${req.url}: ${why}`);
            st.cant.set(c.model, { why, until: Date.now() + this.p.heartbeatMs });
            return { step: { entry: c.key, outcome: "can't", why, status: res.status, ms: Date.now() - t },
                     status: res.status, error: why, endpoint: req.url, transport: fmt, model: (json && json.model) || c.model, text };
        }
        return { step: { entry: c.key, outcome: "can't", why: 'refused each time it was asked' }, status: 400, error: 'refused each time it was asked', endpoint: null, transport: fmt, text };
    }

    // --- THE MACHINE'S PACE: learned from each answer, asked of each call ---
    learnPace(c, out, ms, ask) {
        const next = (old, x) => (Number.isFinite(old) ? old + PACE_NEW * (x - old) : x);
        const p = this.pace.get(c.key) || {};
        const knew = Number.isFinite(p.read) || Number.isFinite(p.one);
        const sent = String(ask.system || '').length + String(ask.text || '').length;
        const tok = out.tokens || {};
        // How many characters a token is, as this model counts them.
        if (Number.isFinite(tok.in) && tok.in > 0 && sent > 0) p.chars = next(p.chars, sent / tok.in);
        const t = out.timing;
        if (t) {
            // A prompt the server had mostly in its cache, or a short answer,
            // says too little of one rate to move it.
            if (t.inN >= 16 && t.inMs >= 0) p.read = next(p.read, t.inMs / t.inN);
            if (t.outN >= 4 && t.outMs >= 0) p.write = next(p.write, t.outMs / t.outN);
            p.rest = next(p.rest, Math.max(0, ms - (t.inMs || 0) - (t.outMs || 0)));
        } else if (Number.isFinite(tok.out) && tok.out >= 4) {
            p.one = next(p.one, ms / ((Number.isFinite(tok.in) ? tok.in : 0) * READ_SHARE + tok.out));
        }
        delete p.after;
        this.pace.set(c.key, p);
        if (!knew && Number.isFinite(p.read) && Number.isFinite(p.write))
            console.log(`🧠 FACULTIES: ${c.key} reads about ${Math.round(1000 / p.read)} tokens a second here, and writes about ${(1000 / p.write).toFixed(1)}.`);
    }
    // What a call needs at its entry's pace, in ms; 0 when no pace is known.
    needOf(c, want) {
        const p = this.pace.get(c.key);
        if (!p) return 0;
        const known = Number.isFinite(p.read) && Number.isFinite(p.write);
        if (!known && !Number.isFinite(p.one)) return Number.isFinite(p.after) ? p.after : 0;
        const system = typeof want.system === 'function' ? want.system(c) : want.system;
        const text = typeof want.text === 'function' ? want.text(c) : want.text;
        const read = (String(system || '').length + String(text || '').length) / (p.chars || 4) + (Array.isArray(want.images) ? want.images.length * IMAGE_TOKENS : 0);
        const write = Number.isFinite(want.maxTokens) ? want.maxTokens : 500;
        const ms = known ? read * p.read + write * p.write + (p.rest || 0) : p.one * (read * READ_SHARE + write);
        return Math.ceil(ms * PACE_MARGIN);
    }
    // A call to an entry with no pace yet ran out: the next is given twice
    // the time, up to the most.
    ranOut(c, given) {
        const p = this.pace.get(c.key) || {};
        if (Number.isFinite(p.read) || Number.isFinite(p.one)) return;
        const budget = config.budgets.modelCallMs, most = Math.max(budget, config.budgets.modelCallMaxMs);
        p.after = Math.min(most, Math.max(given, budget) * 2);
        this.pace.set(c.key, p);
        console.log(`🧠 FACULTIES: ${c.key} gave no answer in ${timeWords(given)}, and its pace isn't known yet; its next call is given ${timeWords(p.after)}.`);
    }
    // Said once for each entry, when its pace first asks for more than the profile's budget.
    stretched(c, need, budget, most) {
        const p = this.pace.get(c.key);
        if (!p || p.told) return;
        p.told = true;
        console.log(`🧠 FACULTIES: at ${c.key}'s pace a call can need ${timeWords(Math.min(need, most))}, past the profile's ${timeWords(budget)}; `
            + `each call is given what its size needs, up to ${timeWords(most)}.`);
    }

    // One report, whoever answered. The fields the turn has always read keep
    // their names; the rest say who answered, from where, and how it went.
    report(answered, r, c, walk, t0, lineName) {
        const out = (answered && r && r.out) || {};
        const report = {
            ok: answered,
            status: r ? r.status : 0,
            endpoint: r ? r.endpoint : null,
            transport: r ? r.transport : null,
            model: answered ? (out.model || c.model) : (r && r.model) || null,
            ms: Date.now() - t0,
            complete: answered ? !out.cut : false,
            empty: !out.words,
            ...(!answered ? { error: (r && r.error) || 'no answer' } : {}),
            service: c ? c.e.service : null,
            where: c ? whereOf(c.s) : null,
            entry: c ? c.key : null,
            line: lineName,
            cut: answered ? !!out.cut : false,
            tokens: out.tokens || null,
            ...(answered && Array.isArray(out.odds) ? { odds: out.odds } : {}),
            thinking: out.thinking ? out.thinking.length : 0,
            ...(r && r.notApplied && r.notApplied.length ? { notApplied: r.notApplied } : {}),
            ...(r && r.text !== undefined ? { asked: r.text } : {}),
            ...(walk.length > 1 || !answered ? { walk } : {})
        };
        return { words: answered ? out.words || '' : '', report };
    }

    // --- HEARING AND VOICE: walk the line ---
    // Sound to words, or words to sound. The first entry that answers is the
    // ear's words or the ring's voice for this call, and its line ticks.
    // Returns { ok, text } or { ok, audio, type, voice }, and a report.
    hear(audio) { return this.callAudio('hearing', { audio }); }
    speak(text, ring) { return this.callAudio('voice', { text, ring }); }
    async callAudio(lineName, want) {
        const t0 = Date.now();
        const deadline = t0 + config.budgets.modelCallMs;
        const set = this.current();
        const list = (set.lines[lineName] || []).filter(e => e && !e.off);
        const items = this.order(lineName, list, set, lineName, {});
        const walk = [];
        let last = null;
        for (const c of items) {
            if (Date.now() >= deadline) { walk.push({ entry: c.key, outcome: 'no time left' }); break; }
            const r = await this.tryAudio(c, lineName, want, deadline);
            walk.push(r.step);
            if (r.answered) {
                this.tick(lineName, list, c.key);
                if (walk.length > 1) console.log(`🧠 FACULTIES: ${walk.slice(0, -1).map(w => `${w.entry} ${w.outcome}${w.why ? ` (${w.why})` : ''}`).join('; ')}; ${c.key} answered.`);
                return Object.assign({ ok: true }, r.out, { report: { entry: c.key, label: labelOf(c), service: c.e.service, where: whereOf(c.s), line: lineName, ms: Date.now() - t0, ...(walk.length > 1 ? { walk } : {}) } });
            }
            last = r;
        }
        const error = items.length ? (last && last.error) || 'no answer' : `the ${lineName} line has no entry to try`;
        return { ok: false, report: { line: lineName, error, ms: Date.now() - t0, walk } };
    }
    async tryAudio(c, lineName, want, deadline) {
        const t = Date.now();
        const ms = Math.min(AUDIO_MS, deadline - t);
        if (ms <= 0) return { step: { entry: c.key, outcome: 'no time left' }, error: saidOf({ name: 'TimeoutError' }, AUDIO_MS) };
        try {
            const out = c.s.program ? await runProgram(c, lineName, want, ms) : await askAudio(c, lineName, want, ms);
            this.heard(c.sk);
            return { answered: true, out, step: { entry: c.key, outcome: 'answered', ms: Date.now() - t } };
        } catch (e) {
            // A server or program that answered with an error can't do this,
            // for a heartbeat; one that didn't answer is quiet.
            if (e && e.why) {
                this.stateOf(c.sk).cant.set(c.model, { why: e.why, until: Date.now() + this.p.heartbeatMs });
                console.error(`🔴 ${lineName === 'hearing' ? 'Hearing' : 'Voice'}: ${c.key} can't: ${e.why}`);
                return { step: { entry: c.key, outcome: "can't", why: e.why, ms: Date.now() - t }, error: e.why };
            }
            const said = saidOf(e, ms);
            this.quiet(c.sk, said);
            console.error(`🔴 ${lineName === 'hearing' ? 'Hearing' : 'Voice'}: ${c.key}: ${said}`);
            return { step: { entry: c.key, outcome: 'no answer', why: said, ms: Date.now() - t }, error: said };
        }
    }

    // A small call to one entry, for the page's test button: a line of words,
    // half a second of quiet to hear, or a word to say.
    async test(serviceName, model, line = null) {
        const set = this.current();
        const s = set.services.find(x => x.name === serviceName);
        if (!s) return { ok: false, why: `there is no service called ${serviceName}` };
        const audio = AUDIO_LINES.has(line) ? line : s.program ? PROGRAM_LINE[s.name] : null;
        if (audio) {
            // A program's model is the .env's, as on its line.
            const prog = s.program && programsOf().find(p => p.name === s.name);
            if (prog) model = prog.model;
            const e = Object.assign({}, ((set.lines[audio] || []).find(x => x.service === s.name && x.model === model)) || {}, { service: s.name, model });
            const c = { e, i: 0, s, sk: this.sKey(s), key: keyOf(e), model, w: 0 };
            const t0 = Date.now();
            const r = await this.tryAudio(c, audio, audio === 'hearing' ? { audio: silentWav() } : { text: 'OK.' }, t0 + AUDIO_MS);
            return { ok: !!r.answered, ms: Date.now() - t0, where: whereOf(s),
                     said: r.answered ? (audio === 'hearing' ? `heard "${r.out.text}"` : `${r.out.audio.length} bytes of sound`) : undefined, why: r.answered ? undefined : r.error };
        }
        const e = { service: s.name, model };
        const c = { e, i: 0, s, sk: this.sKey(s), key: keyOf(e), model, tier: undefined, w: 0 };
        const budget = Math.min(config.budgets.modelCallMs, 120000);
        const t0 = Date.now();
        const r = await this.tryEntry(c, 'reply', { text: 'Say OK.', maxTokens: 8, temperature: 0, topP: 1.0 }, t0 + budget, budget);
        return { ok: !!r.answered, ms: Date.now() - t0, said: r.answered ? r.out.words : undefined, why: r.answered ? undefined : r.error, where: whereOf(s) };
    }

    // What the page shows: keys never leave the node.
    view() {
        const set = this.current();
        return {
            mode: this.mode(),
            window: this.adapter ? this.adapter.window : null,
            services: set.services.map(s => {
                const st = this.stateOf(this.sKey(s));
                if (s.program) return { name: s.name, program: path.basename(s.program), fromEnv: true, format: s.format, answersAs: s.format,
                                        where: 'this machine', whereSet: null, keySet: false, headers: [], light: this.lightOf(st), heard: st.heard || null, why: st.why,
                                        models: s.model === PER_RING ? null : [s.model] };
                const known = this.formats.get(dialects.trimSlash(s.address));
                return {
                    name: s.name, address: s.address, format: s.format || null,
                    answersAs: s.format || st.format || (known && known.format) || null,
                    where: whereOf(s), whereSet: s.where || null, keySet: !!s.key, headers: s.headers ? Object.keys(s.headers) : [],
                    light: this.lightOf(st), heard: st.heard || null, why: st.why, models: st.models
                };
            }),
            lines: set.lines,
            weights: this.weights
        };
    }
}

// --- THE AUDIO CARDS ---
const AUDIO_MS = 30000;   // one entry's limit: what the programs have always had
const failed = (error, stderr) => Object.assign(error || new Error('failed'),
    { why: String((stderr && String(stderr).trim()) || (error && error.message) || 'failed').split('\n').pop().slice(0, 200) });
// whisper.cpp reads a file and prints the words; Piper reads words and writes a file.
function runProgram(c, lineName, want, ms) {
    return new Promise((resolve, reject) => {
        const tmp = path.join(os.tmpdir(), `mr-${lineName}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`);
        const done = (e, v) => { try { fs.unlinkSync(tmp); } catch (_) { /* gone already */ } if (e) reject(e); else resolve(v); };
        if (lineName === 'hearing') {
            try { fs.writeFileSync(tmp, want.audio); } catch (e) { return done(failed(e)); }
            execFile(c.s.program, ['-m', c.model, '-f', tmp, '--no-timestamps', '--no-prints', '-t', '4'], { timeout: ms },
                (error, stdout, stderr) => done(error ? failed(error, stderr) : null, error ? null : { text: String(stdout).trim() }));
            return;
        }
        const voice = (want.ring && process.env[`PIPER_VOICE_${want.ring}`]) || (c.model !== PER_RING ? c.model : null);
        if (!voice) return done(Object.assign(new Error('no voice'), { why: 'no voice is set for this ring' }));
        const p = execFile(c.s.program, ['--model', voice, '--output_file', tmp], { timeout: ms }, (error, stdout, stderr) => {
            if (error) return done(failed(error, stderr));
            let audio;
            try { audio = fs.readFileSync(tmp); } catch (e) { return done(failed(e)); }
            done(null, { audio, type: 'audio/wav', voice: path.basename(voice, '.onnx') });
        });
        p.stdin.on('error', () => { /* the program ended first: its error says why */ });
        p.stdin.end(String(want.text || ''));
    });
}
// A server with the OpenAI-style audio endpoints.
async function askAudio(c, lineName, want, ms) {
    const base = dialects.openaiBase(c.s.address);
    const refused = async res => {
        let json = null;
        try { json = await res.json(); } catch (_) { json = null; }
        return Object.assign(new Error('refused'), { why: dialects.errorText(json, res.status) });
    };
    if (lineName === 'hearing') {
        const form = new FormData();
        form.append('file', new Blob([want.audio], { type: 'audio/wav' }), 'speech.wav');
        form.append('model', c.model);
        form.append('response_format', 'json');
        const res = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers: dialects.headersFor(c.s, false), body: form, signal: AbortSignal.timeout(ms) });
        if (!res.ok) throw await refused(res);
        const raw = await res.text();
        let json = null;
        try { json = JSON.parse(raw); } catch (_) { json = null; }
        return { text: String(json && typeof json.text === 'string' ? json.text : raw).trim() };
    }
    const voice = (want.ring && c.e.voices && c.e.voices[want.ring]) || c.e.voice || null;
    const res = await fetch(`${base}/audio/speech`, { method: 'POST', headers: dialects.headersFor(c.s), signal: AbortSignal.timeout(ms),
        body: JSON.stringify({ model: c.model, input: String(want.text || ''), ...(voice ? { voice } : {}), response_format: 'wav' }) });
    if (!res.ok) throw await refused(res);
    const audio = Buffer.from(await res.arrayBuffer());
    if (!audio.length) throw Object.assign(new Error('empty'), { why: 'it answered with no sound' });
    return { audio, type: res.headers.get('content-type') || 'audio/wav', voice };
}
// Half a second of quiet, for the test button.
function silentWav(ms = 500, rate = 16000) {
    const n = Math.round(rate * ms / 1000);
    const b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
    b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    return b;
}

const faculties = new Faculties();
faculties.__private = { weigh, validate, normalize, whereOf, saidOf, keyOf, labelOf, facultyOf, KINDS, Faculties, programsOf, withPrograms, silentWav };
module.exports = faculties;
