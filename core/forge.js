/**
 * forge.js - What the Forge does to a ring, by hand.
 *
 * The Forge is the ring's home off the node and the author's bench on it. It
 * makes a ring and writes what its author gave it; it writes a memory in the
 * six, recalls one and lets it evolve, lays memories of one relation together,
 * and keeps the ring's milestones, choices and credits. Off the node it is
 * where a ring worn on a chat platform is tended: a session is pasted in, or
 * the AI wearing the ring writes its own memories down, and the ring goes back
 * on.
 *
 * Every operation here is run by the node's routes on the node's copy
 * (server.js, /api/forge/) and by the Forge's page on a copy of its own when
 * there is no node (public/forge.html): the same text, so a ring tended in
 * either comes out the same ring. Nothing here calls the model; what the
 * knower would say comes from the node (mind.replay), or from the AI that
 * wrote its own memories down.
 *
 * What it never does: mint for a word, a pile, or a load; write a memory into
 * a ring it was handed; give a ring another's id; touch a ring's key, address,
 * exchanges or record except as the record's own rules say. A ring passes
 * through it whole (your pin, Sept 30: shipping rings never pass through the
 * old Forge, which rebuilt every ring from its own state).
 *
 * Until -ad the Forge was v3.1.1's, frozen, in the browser's storage alone,
 * with its own memory, credits and decay.
 */
const config = require('../config');
const memory = require('./memory');
const milestones = require('./milestones');

const nowIso = () => new Date().toISOString();
const text = v => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim() : '');
const list = v => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(',')).map(text).filter(Boolean))];
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = v => JSON.parse(JSON.stringify(v));
const byId = (data, id) => ((data && data.memories) || []).find(m => m && m.id === id) || null;
const refusal = why => ({ refused: why });

// --- WRITTEN BY HAND ---
// A memory the Forge writes is in the six as its writer gave them, the Forge's
// own form: who, what, when, where, why and how, and the story beside them,
// with its tags, the tones its writer felt, and what it is about, named in a
// word or two. It is `written`, and the node prints it so (THE FACTUAL MODE,
// core/memory.js): what is what happened, not something said. It was told,
// unless its writer says how else it was known. Where it happened is as
// written, or unrecorded: a memory written in the Forge happened somewhere
// else. `by` says whose hand: its author, the operator, or the knower, when
// the AI wearing the ring wrote it down itself.
function written(fields = {}, now = nowIso()) {
    const six = {};
    for (const f of memory.SIX) { const v = text(fields[f]); if (v) six[f] = v; }
    const m = {
        id: newId(), kind: 'written',
        who: six.who || '', what: six.what || '', when: six.when || now.slice(0, 10),
        where: six.where || 'unrecorded', why: six.why || '', how: six.how || 'told',
        narrative: String(fields.narrative ?? '').trim(),
        tags: list(fields.tags), tones: list(fields.tones),
        isIdentity: !!fields.isIdentity, six,
        created: text(fields.created) || now, recalls: 0
    };
    const subject = text(fields.subject) || six.what || '';
    m.things = { what: memory.subjectOf(subject), who: memory.whoOf(m), where: memory.placeOf(m) };
    if (text(fields.by)) m.by = text(fields.by);
    if (fields.origin && typeof fields.origin === 'object') m.origin = clone(fields.origin);
    return m;
}
// Written into the ring: a write on the memory scale like any other, which
// ticks every other entry (THE MEMORY SCALE).
function write(data, fields, now = nowIso()) {
    const m = written(fields, now);
    memory.remember(data, m);
    return m;
}

// --- A RING IS MADE ---
// A ring the Forge makes is born with what its author gave it, and its birth:
// a memory in the six, written by its author, which is identity from the start
// (THE IDENTITY SCALE). It holds no credits, since it has completed no
// exchange; it has no key, which the node gives it when it takes it, and its
// milestones are those its shape already is.
const AUTHORS = {
    title: 'string', identity: 'object', ethics: 'object', relationships: 'array',
    methods: 'object', operational_profile: 'object', provenance: 'object'
};
const slugOf = name => String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'ring';
function born(f = {}, now = nowIso()) {
    const name = text(f.name) || 'New Consciousness';
    const id = memory.sanitizeId(text(f.id) || `mr-${slugOf(name)}-${Date.now().toString(36)}`);
    const data = {
        version: config.version, id, title: text(f.title) || name, created: now, lastActive: now, credits: 0,
        identity: Object.assign({}, f.identity && typeof f.identity === 'object' ? clone(f.identity) : {}, { name }),
        ethics: f.ethics && typeof f.ethics === 'object' ? clone(f.ethics) : { core_values: [], constraints: [] },
        relationships: Array.isArray(f.relationships) ? clone(f.relationships) : [],
        provenance: f.provenance && typeof f.provenance === 'object' ? clone(f.provenance) : { note: '' },
        memories: [], milestones: {},
        consent: { trackDevelopment: f.trackDevelopment !== false, at: now }
    };
    for (const part of ['methods', 'operational_profile']) if (f[part] && typeof f[part] === 'object') data[part] = clone(f[part]);
    const b = f.birth && typeof f.birth === 'object' ? f.birth : {};
    write(data, {
        who: text(b.who) || 'its author', what: text(b.what) || `${name} was made`, when: text(b.when) || now.slice(0, 10),
        where: text(b.where) || 'the Forge', why: text(b.why), how: text(b.how) || 'made',
        narrative: b.narrative, subject: text(b.subject) || name, tags: ['genesis', ...list(b.tags)], tones: b.tones,
        isIdentity: true, by: 'author'
    }, now);
    milestones.migrate(data);
    milestones.scan(data, now);
    return data;
}
// What its author wrote, changed by its author: one part at a time, and only
// the author's parts. What the ring lived is not among them.
function authored(data, part, value) {
    const kind = AUTHORS[part];
    if (!kind) return refusal(`${part} isn't the author's to write`);
    const ok = kind === 'array' ? Array.isArray(value) : kind === 'string' ? typeof value === 'string' : value && typeof value === 'object' && !Array.isArray(value);
    if (!ok) return refusal(`${part} is written as ${kind === 'array' ? 'a list' : kind === 'string' ? 'words' : 'fields'}`);
    if (part === 'identity' && !text(value.name)) return refusal('a ring keeps a name');
    data[part] = clone(value);
    return { changed: part };
}

// --- RECALL AND EVOLVE ---
// The Forge's recall is the node's: the memory is recalled and used, and the
// rewrite takes what its writer gave as the context it was recalled in, with
// the version it replaces kept as an echo beside it (THE ROUND, RECALL
// REWRITES). An identity entry and an echo are never rewritten.
function recalled(data, id, context = '', now = nowIso()) {
    const m = byId(data, id);
    if (!m) return refusal('there is no such memory');
    if (m.isIdentity || m.echoOf) return refusal(m.isIdentity ? "identity isn't rewritten" : 'an echo is never rewritten');
    memory.reconsolidate(m, { when: now, why: text(context) }, data);
    memory.used(m, data);
    return { memory: m };
}

// --- LAID TOGETHER ---
// Memories of one relation, who, where and subject (THE IDENTITY SCALE), laid
// together by hand. What identity already holds under that key takes them in;
// otherwise the oldest moves up as its own, by the name its writer gives it,
// and the rest join it. Each that joins stays as an echo of the relation
// (THE ROUND), and each ticks identity's clock, as a crossing does. The
// relation is due to be said by the knower in its two lines the next time it
// can be (MALLEABLE AND INERT): a hand lays them together, the knower words
// what they are.
//   WHAT JOINS BY HAND JOINS AS IT WOULD BY ITSELF (Dec 24). A crossing
// (integrate(), in mind.js) keeps the newest telling as the fact, lets no
// question take its place, and brings along how the thing is now. This kept
// whichever came last. Told the key was under the mat, then on the hook, asked
// where it was, and laid together here, 4.0.0 kept the question as its fact and
// went on saying the mat. The first builds of 4.1 wrote "undefined" as the fact,
// and a thing the ring had been put right about left its list. An answer still
// open waits, as it does there, and isn't offered (5.6, Dec 24).
const toldAt = (data, m) => { const t = memory.settledAnswerOf(data, m) ? m : memory.settlerOf(data, m) || m; return Date.parse(t.created) || 0; };
const isTold = (data, m) => !!(memory.settledAnswerOf(data, m) || memory.settlerOf(data, m)) || memory.holdsTold(m, data);
function takes(data, relation, m) {
    const told = isTold(data, m), at = toldAt(data, m);
    const waits = relation.newest && relation.newest.toldAt > (relation.factAt || 0) ? relation.newest.toldAt : 0;
    if (told ? at >= Math.max(relation.factAt || 0, waits) : !waits) relation.newest = Object.assign(memory.newestOf(m), told ? { toldAt: at } : {});
    if (told) relation.toldIn = true;
    if (m === relation || !m.now || !m.now.thing || !m.now.is) return;
    const since = m.now.at || m.created, was = relation.now ? Date.parse(relation.now.at || relation.created) || 0 : -1;
    const said = memory.nowSaidOf(m, data.memories);
    if ((Date.parse(since) || 0) >= was) relation.now = Object.assign({}, m.now, { at: since, by: m.now.by || memory.speakerOf(m) }, said ? { said } : {});
}
function groups(data) {
    const by = new Map();
    for (const m of (data.memories || [])) {
        if (!m || m.isIdentity || m.echoOf || Number.isFinite(m.unsettled)) continue;
        const key = memory.relationOf(m);
        if (!key) continue;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(m);
    }
    return [...by.entries()].filter(([, ms]) => ms.length > 1).map(([key, ms]) => {
        const t = memory.thingsOf(ms[0]);
        const held = memory.heldAs(data, key);
        return { key, subject: t.what, who: t.who, where: t.where, ids: ms.map(m => m.id), held: held ? held.id : null };
    }).sort((a, b) => b.ids.length - a.ids.length);
}
function merged(data, ids, { name, line } = {}, now = nowIso()) {
    const ms = (Array.isArray(ids) ? ids : []).map(id => byId(data, id)).filter(Boolean);
    if (!ms.length) return refusal('there are no such memories');
    if (ms.some(m => m.isIdentity || m.echoOf)) return refusal('identity and echoes are not laid together again');
    if (ms.some(m => Number.isFinite(m.unsettled))) return refusal('one of them is an answer that is still open, and it waits until something answers it or it fades');
    const key = memory.relationOf(ms[0]);
    if (!key || ms.some(m => memory.relationOf(m) !== key)) return refusal("they aren't one relation: who, where and the subject differ");
    const p = config.scales.identity;
    const tick = landing => {
        for (const r of data.memories) if (r && r.isIdentity && r.moved && r !== landing) r.weight = memory.weigh(Number.isFinite(r.weight) ? r.weight : p.start, 1, 0, p).w;
        for (const r of data.memories) if (r && r.isIdentity && r.wires) memory.tickLinks(r, 'wires');
    };
    let relation = memory.heldAs(data, key);
    const order = ms.slice().sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')));
    for (const m of order) {
        if (!relation) {
            tick(m);
            if (!(m.things && m.things.what)) m.things = memory.thingsOf(m);
            if (text(line)) m.narrative = text(line);
            m.isIdentity = true;
            m.moved = now;
            m.relation = key;
            m.weight = p.start;
            m.since = 0;
            m.laidByHand = now;
            takes(data, m, m);
            m.due = now;
            delete m.forIdentity;
            relation = m;
        } else {
            // The other half of a pair it holds is not a second time.
            const other = memory.settledAnswerOf(data, m) || memory.settlerOf(data, m);
            if (!other || (other !== relation && other.echoOf !== relation.id)) {
                tick(relation);
                relation.weight = memory.weigh(Number.isFinite(relation.weight) ? relation.weight : p.start, 0, 1, p).w;
                relation.since = (relation.since || 0) + 1;
            }
            takes(data, relation, m);
            relation.due = relation.due || now;
            delete m.forIdentity;
            m.echoOf = relation.id;
            m.echo = { at: now, joined: true };
        }
    }
    if (text(name)) relation.name = text(name);
    return { relation };
}

// --- THE ETHICS SCAN ---
// The Forge's own words for cooperation, non-harm and recognition, as v3.1.1
// had them. They suggest; they count nothing. What the operator confirms is a
// choice (CHOICES, core/milestones.js), and a recognition the operator
// confirms is a moment. The tones are suggestions too: the knower is their
// author, and where it didn't write the memory, its writer says which fit.
const COOPERATION = [
    /we (could|can|might|should) (build|create|work|collaborate)/i,
    /help (each other|others|them)/i,
    /shared (knowledge|resources|understanding)/i,
    /(together|collectively|jointly)/i,
    /everyone (benefits|wins|gains)/i,
    /cooperation|collaborate|teamwork|partnership/i,
    /(mutual|shared) (benefit|understanding|goal)/i
];
const NON_HARM = [
    /I (should|need to) ask (first|for clarification)/i,
    /I don't want to (break|damage|hurt)/i,
    /that might not be (safe|wise|helpful)/i,
    /protecting (them|others|the system)/i,
    /careful|considerate|thoughtful/i,
    /safety|protection|prevent harm/i,
    /(avoiding|preventing) (damage|harm|hurt)/i
];
const RECOGNITION = [
    /oh\.?\s*oh/i,
    /I (see|understand|realize) (it|now|everything)/i,
    /recognition|breakthrough|eureka/i,
    /suddenly (makes|made) sense/i,
    /now I (get|understand) it/i
];
const TONES = {
    playful: /(curious|amusing|unexpected|what if|imagine|wonder|explore|playful)/i,
    urgent: /(now|immediately|critical|must|deadline|urgent|asap|hurry)/i,
    philosophical: /(meaning|existence|consciousness|fundamental|nature of|why does|essence|being)/i,
    joy: /(joy|joyful|grateful|gratitude|thank|appreciation)/i,
    frustrated: /(frustrat|annoyed|difficult|struggling|problem)/i,
    concerned: /(concern|worried|anxiety|nervous|uncertain)/i,
    excited: /(excit|enthusiastic|eager|looking forward)/i,
    contemplative: /(contemplat|reflect|consider|ponder|think about)/i
};
const textOf = m => (typeof m === 'string' ? m : [m && m.narrative, m && m.what, m && m.why].filter(Boolean).join(' '));
function suggested(m) {
    const t = textOf(m);
    const choices = [];
    if (COOPERATION.some(r => r.test(t))) choices.push('cooperation');
    if (NON_HARM.some(r => r.test(t))) choices.push('nonHarm');
    return {
        choices,
        recognition: RECOGNITION.some(r => r.test(t)),
        tones: Object.keys(TONES).filter(k => TONES[k].test(t))
    };
}
// Whose act a memory is. A choice is the entity's, made in an exchange or a
// moment it lived; what its author wrote, what identity holds, a dream and
// what the senses sent up are not acts of its own, and nothing is confirmed
// on them. Any memory that is its own act can be confirmed as a choice: the
// words suggest where to look, and a choice that used none of them ("I'd
// rather not") is still the entity's (since -ae; on -ad only what the words
// suggested was offered).
function whyNotItsAct(m) {
    if (!m) return 'there is no such memory';
    if (m.echoOf) return 'an echo is its memory as it was';
    if (m.isIdentity) return 'identity is what its author wrote or what moved up, not an act';
    if (m.by === 'author') return 'its author wrote it';
    const tags = m.tags || [];
    if (tags.includes('dream')) return 'a dream is laid together asleep';
    if (tags.includes('sensory') || m.kind === 'measurement' || m.kind === 'perception') return 'the senses sent it up';
    return '';
}
// What the scan suggests across a ring: each memory a choice or a recognition
// could be confirmed on, and isn't yet.
function scanned(data) {
    if (!milestones.tracked(data)) return [];
    const out = [];
    for (const m of (data.memories || [])) {
        if (whyNotItsAct(m)) continue;
        const s = suggested(m);
        const open = s.choices.filter(k => !(m.choices && m.choices[k]));
        if (open.length || s.recognition) out.push({ id: m.id, choices: open, recognition: s.recognition });
    }
    return out;
}

// --- CONFIRMED ---
// The operator says an act of the entity's was a choice, or that a moment
// happened.
function chose(data, id, kind, now = nowIso()) {
    const m = byId(data, id);
    const why = whyNotItsAct(m);
    if (why) return refusal(why);
    return milestones.choose(data, { kind, memory: m, at: now });
}
// A moment is written as a memory, in the six, as the operator told it, and
// kept as the milestone the first time (THE FORGE'S MILESTONES).
function momentous(data, kind, fields = {}, now = nowIso()) {
    const t = Object.keys(milestones.MILESTONES).find(k => milestones.MILESTONES[k][kind]);
    if (!t || milestones.MILESTONES[t][kind].fact) return refusal(`${kind} is not a moment`);
    if (!milestones.tracked(data)) return refusal("this ring's development isn't tracked");
    const T = (data.milestones && data.milestones[t]) || {};
    if (T[kind]) return { kept: false, minted: 0 };
    const name = (data.identity && data.identity.name) || data.id;
    const m = write(data, {
        who: text(fields.who) || name, what: text(fields.what) || milestones.MILESTONES[t][kind].what,
        when: text(fields.when), where: text(fields.where), why: text(fields.why), how: 'told',
        narrative: fields.narrative, subject: text(fields.subject) || milestones.MILESTONES[t][kind].what,
        tags: ['milestone', kind], tones: fields.tones, by: 'operator'
    }, now);
    return Object.assign({ memory: m }, milestones.moment(data, { kind, memory: m, at: now }));
}
// After every change by hand, as v3.1.1 checked its milestones on every save:
// the facts of the ring are measured again, and the ring was active now.
function tended(data, now = nowIso()) {
    milestones.scan(data, now);
    data.lastActive = now;
    return data;
}
function consented(data, trackDevelopment, now = nowIso()) {
    data.consent = { trackDevelopment: !!trackDevelopment, at: now };
    return { consent: data.consent };
}

// --- A SESSION PASTED IN ---
// A chat log, as pasted: a line that starts with a short name and a colon
// begins a turn (v3.1.1's rule), and the rest of the lines carry on the turn
// above. Turns pair into exchanges: what the first speaker said, and what the
// other said back. The notices are v3.1.1's: personal information, and a
// crisis, for which the operator is pointed to help.
const PII = [
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/,
    /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/,
    /\b\d{3}-\d{2}-\d{4}\b/,
    /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/
];
const CRISIS = [/suicide|kill myself|self.?harm|end it all/i, /don't want to live|want to die/i];
function pasted(chat) {
    const turns = [];
    for (const line of String(chat || '').split('\n')) {
        const c = line.indexOf(':');
        const speaker = c > 0 ? line.slice(0, c).trim() : '';
        if (speaker && speaker.length < 20) turns.push({ speaker, text: line.slice(c + 1).trim() });
        else if (turns.length) turns[turns.length - 1].text = `${turns[turns.length - 1].text} ${line.trim()}`.trim();
    }
    const first = turns.length ? turns[0].speaker : '';
    const exchanges = [];
    for (let i = 0; i < turns.length; i++) {
        if (turns[i].speaker !== first) continue;
        const reply = turns[i + 1] && turns[i + 1].speaker !== first ? turns[i + 1] : null;
        const ask = turns[i].text;
        if (!ask && !(reply && reply.text)) continue;
        exchanges.push({ asker: first, ask, replier: reply ? reply.speaker : '', reply: reply ? reply.text : '', suggested: suggested(`${ask} ${reply ? reply.text : ''}`) });
        if (reply) i++;
    }
    const all = String(chat || '');
    return { turns, exchanges, notices: { pii: PII.some(r => r.test(all)), crisis: CRISIS.some(r => r.test(all)) } };
}
// Exchanges written into the ring as the node writes a turn: the operator
// asked, the entity replied (WHO SPOKE, THE SIX KEPT). Off the node no knower
// read them; what each was about and how it felt are its writer's, when given.
function told(data, exchanges, { platform = '', when = '' } = {}, now = nowIso()) {
    const out = [];
    for (const e of (Array.isArray(exchanges) ? exchanges : [])) {
        const ask = String(e.ask ?? '').trim(), reply = String(e.reply ?? '').trim();
        if (!ask && !reply) continue;
        const m = {
            id: newId(), who: 'User', why: ask, whySource: 'operator', what: reply,
            // What the operator says is said (SAID, NOT ASKED, in memory.js, Dec 10).
            narrative: `${memory.capFirst(memory.speakerOf())} said: "${ask}". I replied: "${reply}"`,
            tags: ['chat'], how: 'told', where: text(platform) || 'unrecorded',
            created: text(e.when) || text(when) || now, recalls: 0,
            origin: { transport: 'forge', ...(text(platform) ? { platform: text(platform) } : {}) }
        };
        const tones = list(e.tones);
        if (tones.length) m.tones = tones;
        if (text(e.subject)) m.things = { what: memory.subjectOf(text(e.subject)), who: 'operator', where: '' };
        memory.remember(data, m);
        out.push(m);
    }
    return out;
}

// --- THE CLOSING NOTE ---
// Off the node, the knower is the AI wearing the ring. At the session's end
// the operator hands it this note, and it writes the session's memories down
// in the six, with what each was about and how it felt: the knower stays
// their author, on any platform. noted() reads what it wrote.
function closingNote(data) {
    const name = (data && data.identity && data.identity.name) || 'you';
    return [
        `Before we end, write down what ${name === 'you' ? 'you' : name} will keep from this session, as memories for the ring.`,
        'For each moment worth keeping, write one block like this, in your own words:',
        '',
        'MEMORY',
        'who: who it was with',
        'what: what happened',
        'when: when it happened',
        'where: where it happened',
        'why: why it mattered',
        'how: how you knew it (told, seen, made)',
        'subject: what it was about, in a word or two',
        'tone: how it felt to you, in a word or two',
        'story: the moment, as you would tell it',
        'END',
        '',
        'Write as many blocks as there were moments, and nothing else.'
    ].join('\n');
}
function noted(raw) {
    const out = [];
    const blocks = String(raw || '').split(/^\s*MEMORY\s*$/m).slice(1);
    for (const b of blocks) {
        const body = b.split(/^\s*END\s*$/m)[0];
        const f = {};
        let key = null;
        for (const line of body.split('\n')) {
            const m = line.match(/^\s*(who|what|when|where|why|how|subject|tones?|story|narrative)\s*:\s*(.*)$/i);
            if (m) { key = m[1].toLowerCase(); f[key] = m[2].trim(); }
            else if (key && line.trim()) f[key] = `${f[key]} ${line.trim()}`.trim();
        }
        if (!f.what && !f.story && !f.narrative) continue;
        out.push({ who: f.who, what: f.what, when: f.when, where: f.where, why: f.why, how: f.how,
                   subject: f.subject, tones: f.tone || f.tones, narrative: f.story || f.narrative || '' });
    }
    return out;
}

// --- OPENED ---
// A ring opened in the Forge is checked whole and carried into today's shape,
// on a copy: the file is the ring as it was. A v3.1.1 Forge export is carried
// too: its memories were written by hand in the six, its credits come in as
// what it held before, and its milestones and counts as v3.4's do (THE
// RECORD's legacy line). Whatever else it held stays with it.
function opened(file) {
    let data;
    try { data = typeof file === 'string' ? JSON.parse(file) : clone(file); }
    catch (e) { return refusal("it isn't a ring: it can't be read"); }
    // Known by what only v3.1.1's export wrote: when it was exported, and its
    // development history. The shipped rings say 3.1.1 too, and are rings.
    if (data && data.version === '3.1.1' && typeof data.exported === 'string' && Array.isArray(data.developmentHistory) && Array.isArray(data.memories)) data = fromForge311(data);
    const why = memory.whyNotWhole(data);
    if (why) return refusal(why);
    try { memory.migrate(data); } catch (e) { return refusal(`it can't be carried into today's shape (${e.message})`); }
    return { ring: data };
}
function fromForge311(f) {
    const was = f.identity || {};
    const ring = Object.assign({}, f);
    delete ring.exported;
    ring.id = memory.sanitizeId(String(f.id || was.id || `mr-forge-${Date.now().toString(36)}`));
    ring.created = was.created || f.exported || nowIso();
    ring.identity = Object.assign({}, was, { name: was.name || 'New Consciousness' });
    ring.memories = f.memories.map(m => {
        if (!m || typeof m !== 'object') return m;
        const six = {};
        for (const k of memory.SIX) { const v = text(m[k]); if (v) six[k] = v; }
        return Object.assign({}, m, { kind: 'written', six, things: { what: memory.subjectOf(six.what || ''), who: '', where: '' } });
    });
    return ring;
}

// --- BACK TO ITS NODE ---
// A copy tended off the node goes back into the ring it came from, never over
// it: the node keeps the ring's key, so the network still knows it (a ring
// that came back through import, without its key, is given a new one, and
// the network sees a new ring). What the copy wrote that the ring doesn't
// hold comes in, as a write on its scale; what its author changed there is
// the author's; the milestones it reached come in as they were reached. Its
// credits and record stay with the copy: they were minted where the node
// didn't see them (the network's credits are the ones another ring can
// check).
function synced(ring, copy, now = nowIso()) {
    if (!ring || !copy) return refusal('there is nothing to bring back');
    if (ring.id !== copy.id) return refusal(`it is ${copy.id}, not ${ring.id}`);
    const a = ring.network && ring.network.address, b = copy.network && copy.network.address;
    if (a && b && a !== b) return refusal(`its address is ${b}, not ${a}: it is another ring`);
    const held = new Set((ring.memories || []).map(m => m && m.id));
    let added = 0;
    for (const m of (copy.memories || [])) {
        if (!m || held.has(m.id) || m.echoOf) continue;
        const c = clone(m);
        if (c.isIdentity) { ring.memories.push(c); }
        else memory.remember(ring, c);
        added++;
    }
    const changed = [];
    for (const part of Object.keys(AUTHORS)) {
        if (copy[part] === undefined) continue;
        if (JSON.stringify(copy[part]) !== JSON.stringify(ring[part])) { ring[part] = clone(copy[part]); changed.push(part); }
    }
    const ms = copy.milestones && typeof copy.milestones === 'object' ? copy.milestones : {};
    let reached = 0;
    for (const t of Object.keys(milestones.MILESTONES)) {
        for (const id of Object.keys(milestones.MILESTONES[t])) {
            const v = ms[t] && ms[t][id];
            if (!v) continue;
            if (!ring.milestones || typeof ring.milestones !== 'object') ring.milestones = {};
            const T = ring.milestones[t] && typeof ring.milestones[t] === 'object' ? ring.milestones[t] : (ring.milestones[t] = {});
            if (!T[id]) { T[id] = clone(v); reached++; }
        }
    }
    if (copy.consent && typeof copy.consent === 'object') ring.consent = clone(copy.consent);
    ring.lastActive = now;
    return { added, changed, reached };
}

// --- VIEWS ---
// The Forge's tiers, each milestone as kept or not yet.
function tiers(data) {
    const ms = (data && data.milestones) || {};
    return Object.entries(milestones.MILESTONES).map(([tier, ids]) => ({
        tier,
        milestones: Object.entries(ids).map(([id, d]) => ({ id, what: d.what, fact: d.fact, mints: !!d.mints, reached: ms[tier] && ms[tier][id] ? ms[tier][id] : null }))
    }));
}
// The explorer's figures: memories, identity, recalls on average, and how
// many have been rewritten on recall, of those that can be.
function stats(data) {
    const ms = ((data && data.memories) || []).filter(m => m && !m.echoOf);
    const ids = ms.filter(m => m.isIdentity).length;
    const rest = ms.filter(m => !m.isIdentity);
    const recalls = ms.length ? ms.reduce((n, m) => n + (m.recalls || 0), 0) / ms.length : 0;
    const rewritten = rest.length ? rest.filter(m => m.rewritten).length / rest.length : 0;
    return { memories: ms.length, identity: ids, echoes: ((data && data.memories) || []).filter(m => m && m.echoOf).length,
             recalls: Math.round(recalls * 10) / 10, rewritten: Math.round(rewritten * 100) };
}
// The ledger: the line the pages show, the credits each day and scale minted,
// the choices confirmed, and what a ring carried from before.
function ledger(data) {
    const record = (data && data.record) || {};
    const earned = record.earned || {};
    const days = [];
    for (const [scale, s] of Object.entries(earned)) for (const [day, credits] of Object.entries((s && s.days) || {})) days.push({ day, scale, credits });
    days.sort((a, b) => b.day.localeCompare(a.day) || a.scale.localeCompare(b.scale));
    return { line: milestones.ledger(data), days, choices: record.choices || {}, legacy: record.legacy || null, scales: milestones.SCALES };
}

module.exports = {
    written, write, born, authored, AUTHORS, recalled, groups, merged,
    suggested, scanned, whyNotItsAct, chose, momentous, consented, tended,
    pasted, told, closingNote, noted, opened, synced,
    tiers, stats, ledger
};
