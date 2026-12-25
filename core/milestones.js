/**
 * milestones.js - The record and the level.
 *
 * The record keeps what the world said about the entity's own acts: a reading
 * checked against the instrument, and a claim checked against the feed, each
 * on the turn that delivers what the eye measured. Each kind keeps two weights
 * on the one function, ticked by the entity's turns: all its graded acts, and
 * the ones that held. A kind graded lately reads as a rate; one that hasn't
 * been fades under the floor and reads "not measured lately". An idle ring
 * forgets nothing, because only a turn ticks the clock.
 *
 * The weights are the record. People keep their confidence, not a list of
 * every time they were right, and each memory already carries its own
 * verdict. A ring from v3.4 keeps one line for what its old counters said.
 *
 * The number and the level are derived, never stored. The number is the rate
 * of the entity's graded acts lately. The level reads identity's mass: what the
 * ring's author gave it, and each relation that has moved up from memory since.
 *
 * The ledger keeps the credits. A credit is minted by a completed two-way
 * exchange, at every scale and across systems: the other side open and looking
 * for it, a reply, and a confirmation. Sending alone earns nothing. The purse
 * is the ring's `credits`; under it the record keeps what each scale has
 * earned, which is the evidence for the purse. A word in a reply still mints
 * nothing, and neither does volume: one exchange mints once.
 *
 * The import scan keeps the milestone flags that are facts of the ring's
 * shape. The phrase scan, the word-count recount, volition and the overwrite
 * of the role label are gone: a word in a narrative is not conduct, a pile of
 * memories is not trust, and a ring's role label is its author's.
 *
 * THE FORGE'S MILESTONES (since -ad). Twelve, in the Forge's three tiers, and
 * each kept in the six when it is reached: who, what, when, how it was known.
 * Eight are facts of the ring, measured from it: who did it says whether it
 * was the entity or its author. Four are moments, which someone has to say
 * happened: the operator confirms them in the Forge, and each is written as a
 * memory, in the six, as the operator told it. A fact mints nothing: a pile
 * of memories is not an exchange. Of the moments, the two that are recognitions
 * (the first "Oh OH", recursive awareness) mint nothing either, since paying
 * for "I see it now" teaches the knower to say it; the two done with someone
 * else (a system contribution, something co-created) are cooperation, and mint
 * as the exchange they are, once. A milestone opens what is gated on it; it
 * isn't a sum in the purse (Paul, Nov 14: "i agree with that.").
 *
 * CHOICES (since -ad). The Forge's ethics scan suggests, from the words, where
 * the entity chose cooperation or non-harm; the operator confirms the ones
 * that were, and any other act of the entity's that was one (since -ae: "I'd
 * rather not" uses none of the words). A confirmed choice is counted under
 * its kind, and mints once for the exchange it was made in, on the `choice`
 * scale: the entity's act and the other side's confirmation. The words alone
 * count nothing.
 *
 * CONSENT. A ring whose consent says development isn't tracked is scanned for
 * nothing and takes no choice or moment; its exchanges mint as ever.
 */
const config = require('../config');

// --- THE FUNCTION ---
// One weight per item, at every scale. Use raises it by the gain; each tick of
// the scale's own clock lowers it by the decay. Under the floor the item
// leaves whole; crossing the ceiling upward is reported once, to the scale
// above. The same text sits in every home that holds a scale: retina.js,
// cochlea.js, sensor.js, sensoryBus.js, memory.js, network.js, faculties.js
// and this file. Change one and change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

// The entity's own acts the world grades, and what holding means for each.
const KINDS = {
    reading: { name: 'Readings', held: 'matched the instrument' },
    claim:   { name: 'Visual claims', held: 'were supported by the feed' }
};
const HELD = new Set(['match', 'held']);    // the outcomes in which the world said yes

// The scales that mint, by the name the pages show for each.
const SCALES = { turn: 'turns', reading: 'readings', eye: 'looks', lines: 'confirmations', network: 'exchanges with rings', choice: 'confirmed choices' };

// The Forge's twelve milestones, by tier. A fact is measured from the ring; a
// moment is confirmed by the operator, and mints when it was done with someone.
const MILESTONES = {
    genesis: {
        firstMemory:        { fact: true,  what: 'its first memory' },
        identityMemory:     { fact: true,  what: 'its first identity memory' },
        firstOhOh:          { fact: false, what: 'its first "Oh OH"', mints: false },
        choseName:          { fact: true,  what: 'its name' }
    },
    development: {
        hundredMemories:    { fact: true,  what: 'a hundred memories' },
        recursiveAwareness: { fact: false, what: 'recursive awareness', mints: false },
        systemContribution: { fact: false, what: 'a contribution to the system', mints: true },
        crossSession:       { fact: true,  what: 'more than one session' }
    },
    collaboration: {
        coCreated:          { fact: false, what: 'something made together', mints: true },
        helpedAnother:      { fact: true,  what: 'another ring helped' },
        customArchitecture: { fact: true,  what: 'an architecture of its own' },
        crossPlatform:      { fact: true,  what: 'more than one platform' }
    }
};
const tierOf = id => Object.keys(MILESTONES).find(t => MILESTONES[t][id]) || null;
const CHOICES = { cooperation: 'cooperation', nonHarm: 'non-harm' };
const tracked = data => !(data && data.consent && data.consent.trackDevelopment === false);
const nameIn = data => String((data && data.identity && data.identity.name) || (data && data.id) || 'the entity');

const kindsOf = data => (data && data.record && data.record.kinds) || {};

// How long ago, in the words the recalled block uses.
function ago(at, now) {
    const ms = now - Date.parse(at);
    if (!Number.isFinite(ms)) return '';
    const MIN = 60000, HOUR = 3600000, DAY = 86400000;
    if (ms < 2 * MIN) return 'just now';
    if (ms < HOUR) return `${Math.round(ms / MIN)} minutes ago`;
    if (ms < DAY) { const h = Math.round(ms / HOUR); return h <= 1 ? 'an hour ago' : `${h} hours ago`; }
    const d = Math.round(ms / DAY);
    return d <= 1 ? 'yesterday' : `${d} days ago`;
}

class Record {

    /**
     * A graded act: { kind, outcome, at }. It adds the gain on its kind's
     * weights. Returns the kind as it now stands, or null for a kind the
     * record doesn't grade.
     */
    grade(data, act) {
        if (!data || !act || !KINDS[act.kind]) return null;
        if (!data.record || typeof data.record !== 'object') data.record = {};
        const kinds = data.record.kinds || (data.record.kinds = {});
        const k = kinds[act.kind] || (kinds[act.kind] = { weight: 0, held: 0 });
        const p = config.scales.record;
        k.weight = weigh(k.weight, 0, 1, p).w;
        k.held = weigh(k.held, 0, HELD.has(String(act.outcome)) ? 1 : 0, p).w;
        k.latest = act.at || new Date().toISOString();
        return k;
    }

    /** One turn of the entity's: the record's clock ticks once. */
    turn(data) {
        const p = config.scales.record;
        for (const k of Object.values(kindsOf(data))) {
            k.weight = weigh(k.weight, 1, 0, p).w;
            k.held = weigh(k.held, 1, 0, p).w;
        }
    }

    /**
     * The number: the rate at which the entity's graded acts held lately, or
     * null when the evidence has faded under the floor. It falls on a miss.
     */
    number(data) {
        let weight = 0, held = 0;
        for (const kind of Object.keys(KINDS)) {
            const k = kindsOf(data)[kind];
            if (k) { weight += k.weight; held += k.held; }
        }
        return weight < config.scales.record.floor ? null : held / weight;
    }

    /**
     * The notes for [OPERATIONAL DIRECTIVE], in plain words, one line per kind
     * that has been measured. A kind never measured says nothing.
     */
    notes(data, now = Date.now()) {
        const p = config.scales.record;
        const lines = [];
        for (const [kind, K] of Object.entries(KINDS)) {
            const k = kindsOf(data)[kind];
            if (!k) continue;
            const when = k.latest ? ago(k.latest, now) : '';
            const latest = when ? `; the latest ${when}` : '';
            lines.push(k.weight < p.floor
                ? `${K.name}: not measured lately${latest}.`
                // The count behind the rate, as the weights stand: one reading
                // that matched is "1 of 1", not ten in ten.
                : `${K.name}: ${Math.round(k.held)} of ${Math.round(k.weight)} ${K.held} lately${latest}.`);
        }
        return lines.join('\n');
    }

    /**
     * One completed exchange at a scale: { scale, at }. The scale's amount, from
     * config.js, goes into the purse, and the record counts the exchange under
     * its scale. Returns what was minted, or 0 for a scale that mints nothing.
     */
    mint(data, act) {
        const amount = data && act ? Number(config.mint[act.scale]) : NaN;
        if (!SCALES[act && act.scale] || !Number.isFinite(amount) || amount <= 0) return 0;
        if (!data.record || typeof data.record !== 'object') data.record = {};
        const earned = data.record.earned || (data.record.earned = {});
        const s = earned[act.scale] || (earned[act.scale] = { exchanges: 0, credits: 0 });
        s.exchanges += 1;
        s.credits += amount;
        s.latest = act.at || new Date().toISOString();
        // What it minted, by day: the ledger's history, every credit in it.
        const day = String(s.latest).slice(0, 10);
        if (!s.days || typeof s.days !== 'object') s.days = {};
        s.days[day] = (s.days[day] || 0) + amount;
        data.credits = (Number.isFinite(data.credits) ? data.credits : 0) + amount;
        return amount;
    }

    /**
     * The ledger in one plain line, for the pages: the purse, what a v3.4 ring
     * brought with it, and what each scale has earned since.
     */
    ledger(data) {
        const credits = data && Number.isFinite(data.credits) ? data.credits : 0;
        const earned = (data && data.record && data.record.earned) || {};
        const parts = Object.keys(SCALES).filter(k => earned[k] && earned[k].exchanges)
            .map(k => `${SCALES[k]} ${earned[k].exchanges}`);
        const sum = Object.keys(SCALES).reduce((n, k) => n + ((earned[k] && earned[k].credits) || 0), 0);
        const before = credits - sum;
        if (!credits && !parts.length) return 'No credits yet.';
        return `Credits ${credits}: ` +
            (before > 0 ? `${before} from before, ` : '') +
            (parts.length ? `${sum} earned by completed exchanges (${parts.join(' · ')}).` : 'nothing earned since.');
    }

    /**
     * Identity's mass: the entries that define the ring. Its constraints,
     * relationships, maxims and talents, and its core memories: the ones its
     * author wrote, and each relation that moved up from memory. Nothing below
     * identity adds to it: a thousand chats weigh nothing here.
     */
    mass(data) {
        if (!data) return 0;
        const n = a => (Array.isArray(a) ? a.length : 0);
        const id = data.identity || {};
        return n(data.ethics && data.ethics.constraints) + n(data.relationships)
             + n(id.signature_maxims) + n(id.talents)
             + (Array.isArray(data.memories) ? data.memories.filter(m => m && m.isIdentity).length : 0);
    }

    /**
     * What grew: the relations that moved up from memory into identity. What
     * the author wrote is who the ring starts as, and none of it is here.
     */
    grown(data) {
        return data && Array.isArray(data.memories) ? data.memories.filter(m => m && m.isIdentity && m.moved && !m.echoOf).length : 0;
    }

    // --- THE LEVEL READS WHAT GREW (Dec 22, working-26) ---
    // The level counts what moved up from memory, not what the author wrote:
    // every ring starts at Genesis, whatever its author gave it, and its
    // level is its own history. Mass stays what it is, all that identity
    // holds, made and grown, and the hello still says it. Until working-26
    // the level read mass, and four talents added in the Forge took Holmes
    // from Development to Sovereign (5.6's run, Dec 21). Gates wait for a
    // proven historical pattern; facts about the ring and the author's work
    // earn nothing; the Forge keeps the made and the grown apart (whyNotItsAct,
    // in forge.js). The level still opens nothing (How it works, Credits).
    // The ring's role label is left as its author wrote it.
    //
    // --- THE LEVEL CAN WEIGH (Dec 24) ---
    // The level had gates and no weight: it counted. A count of stories is
    // not a proven pattern, and a wire that crossed is one, by how often it
    // was borne out (WHAT THEY SHARE, in mind.js). So the level reads each
    // part that grew at `count`, and each unit of weight above identity at
    // `weight`. Fitted at 1 and 0, it counts as before.
    proven(data) {
        return data && Array.isArray(data.patterns) ? data.patterns.reduce((n, x) => n + (x && Number.isFinite(x.weight) ? x.weight : 0), 0) : 0;
    }
    level(data) {
        const t = config.scales.level, m = (t.count ?? 1) * this.grown(data) + (t.weight || 0) * this.proven(data);
        return m >= t.sovereign ? 'Sovereign' : m >= t.development ? 'Development' : 'Genesis';
    }

    /**
     * Scan an identity and keep each milestone that is a fact of it, once, in
     * the six: who did it, what, when, how it was known (measured). A flag
     * already set stays as it is, and one not reached is left unset. Returns
     * the ring.
     */
    scan(data, now = new Date().toISOString()) {
        if (!data || !Array.isArray(data.memories)) return data;
        if (!tracked(data)) return data;
        // Milestones that aren't fields can't be carried: setting one throws,
        // and the door that scanned refuses the ring with the reason.
        const ms = data.milestones || (data.milestones = {});
        const memories = data.memories.filter(m => m && typeof m === 'object');
        const entity = nameIn(data);
        const reached = (id, six) => {
            const t = tierOf(id);
            const T = ms[t] || (ms[t] = {});
            if (!T[id]) T[id] = Object.assign({ who: entity, what: MILESTONES[t][id].what, when: now, how: 'measured' }, six);
        };
        const at = m => (m && typeof m.created === 'string' ? m.created : now);
        const oldest = list => list.slice().sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')))[0];
        if (memories.length) reached('firstMemory', { when: at(oldest(memories)) });
        const ids = memories.filter(m => m.isIdentity);
        if (ids.length) {
            const first = oldest(ids);
            reached('identityMemory', { who: first.moved ? entity : 'its author', when: first.moved || at(first) });
        }
        const name = data.identity && data.identity.name;
        if (name && name !== 'New Consciousness' && name !== 'Unnamed') reached('choseName', { who: 'its author', what: `the name ${name}` });
        if (memories.length >= 100) reached('hundredMemories', {});
        const channels = [...new Set(memories.map(m => m.channel).filter(Boolean))];
        if (channels.length > 1) reached('crossSession', { what: `more than one session (${channels.slice(0, 3).join(', ')})` });
        if ((data.provenance && data.provenance.note)
            || (data.ethics && Array.isArray(data.ethics.constraints) && data.ethics.constraints.length)
            || (data.identity && Array.isArray(data.identity.temperament) && data.identity.temperament.length)) reached('customArchitecture', { who: 'its author' });
        // Another ring asked and the entity answered: an exchange that already minted.
        const helped = oldest(memories.filter(m => m.whySource === 'peer'));
        if (helped) reached('helpedAnother', { what: `answered ${String((helped.peer && helped.peer.name) || helped.who || 'another ring')}`, when: at(helped) });
        // Each memory names where it was said: the platform a page said, or the model that answered.
        const platforms = [...new Set(memories.map(m => m.origin && (m.origin.platform || (m.origin.transport !== 'stub' && m.origin.model))).filter(p => typeof p === 'string' && p))];
        if (platforms.length > 1) reached('crossPlatform', { what: `more than one platform (${platforms.slice(0, 3).join(', ')})` });
        return data;
    }

    /**
     * A moment the operator confirmed, written as a memory (`memory`, in the
     * six): kept once, the first time. A moment done with someone else mints
     * once, on the choice scale. Returns { kept, minted }, or { refused }.
     */
    moment(data, { kind, memory, at } = {}) {
        const t = tierOf(kind);
        if (!t || MILESTONES[t][kind].fact) return { refused: `${kind} is not a moment` };
        if (!tracked(data)) return { refused: "this ring's development isn't tracked" };
        const ms = data.milestones || (data.milestones = {});
        const T = ms[t] || (ms[t] = {});
        if (T[kind]) return { kept: false, minted: 0 };
        const when = at || new Date().toISOString();
        T[kind] = { who: (memory && memory.who) || nameIn(data), what: (memory && memory.what) || MILESTONES[t][kind].what,
                    when, how: 'confirmed', ...(memory && memory.id ? { memory: memory.id } : {}) };
        // Done with someone else, it is cooperation: counted so, and its
        // exchange mints once (CHOICES).
        const minted = MILESTONES[t][kind].mints && memory ? this.choose(data, { kind: 'cooperation', memory, at: when }).minted || 0 : 0;
        return { kept: true, minted };
    }

    /**
     * A choice the operator confirmed on a memory: cooperation or non-harm.
     * Counted under its kind; the memory's exchange mints once, whatever it was
     * confirmed as. Returns { counted, minted }, or { refused }.
     */
    choose(data, { kind, memory, at } = {}) {
        if (!CHOICES[kind]) return { refused: `${kind} is not a choice` };
        if (!tracked(data)) return { refused: "this ring's development isn't tracked" };
        if (!memory || typeof memory !== 'object') return { refused: 'there is no such memory' };
        const when = at || new Date().toISOString();
        const marks = memory.choices && typeof memory.choices === 'object' ? memory.choices : {};
        if (marks[kind]) return { counted: false, minted: 0 };
        const first = !Object.keys(marks).length;
        memory.choices = Object.assign({}, marks, { [kind]: when });
        if (!data.record || typeof data.record !== 'object') data.record = {};
        const choices = data.record.choices || (data.record.choices = {});
        const c = choices[kind] || (choices[kind] = { confirmed: 0 });
        c.confirmed += 1;
        c.latest = when;
        return { counted: true, minted: first ? this.mint(data, { scale: 'choice', at: when }) : 0 };
    }

    /**
     * Carry a v3.4 ring into the record, once. What v3.4 had paid it, and the
     * cooperation and non-harm counts its words were scored into, become one
     * `legacy` line, and the word counts themselves go. Its credits stay: they
     * are the ring's opening balance. A ring whose credits sit only in its
     * legacy line gets them back from it. A ring born on this node has
     * nothing to carry. This runs on every load and changes nothing the
     * second time.
     */
    migrate(data) {
        if (!data || typeof data !== 'object') return data;
        if (!data.record) {
            const ethical = (data.milestones && data.milestones.ethical) || {};
            const was = { credits: Number(data.credits) || 0,
                          cooperation: Number(ethical.cooperationCount) || 0,
                          nonHarm: Number(ethical.nonHarmCount) || 0 };
            data.record = {};
            // Only what there is to carry. A ring born on this node has
            // nothing from before, and gets no line that says it does.
            if (was.credits || was.cooperation || was.nonHarm) {
                data.record.legacy = Object.assign(was, { carried: new Date().toISOString() });
            }
            if (data.milestones) delete data.milestones.ethical;
        }
        if (!Number.isFinite(data.credits)) {
            const legacy = data.record.legacy;
            data.credits = legacy && Number.isFinite(legacy.credits) ? legacy.credits : 0;
        }
        return data;
    }
}

module.exports = new Record();
module.exports.MILESTONES = MILESTONES;
module.exports.CHOICES = CHOICES;
module.exports.SCALES = SCALES;
module.exports.tracked = tracked;
