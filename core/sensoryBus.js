/**
 * sensoryBus.js - The thalamus.
 *
 * Between the senses and the brain sits a ring that integrates. Every input
 * arrives on its own LABELED LINE, named for what it is and where it is, so
 * the node knows which eye, which hand, which finger (Müller's labeled lines;
 * in people, the relay keeps each eye in its own layers and each finger in its
 * own patch of the body map). The bus keeps each line's label, its state and
 * its current report, and writes nothing to the ring.
 *
 * A line is OPEN while the node hears from it, a report or its heartbeat,
 * CLOSED when its device says so (the eye knows when it was shut, the way an
 * efference copy does, so silence is never left to be guessed at), and QUIET
 * when it misses three heartbeats. Heard is when the post came in. When the
 * eye saw the change is kept apart, so a slow look can't make its own line
 * read quiet. A line closed, or quiet, for an hour is forgotten.
 *
 * WHAT A LINE HOLDS: every post carries what its line holds now, and the bus
 * mirrors it. Arrived and left ride along, for timing. So a reload, a restart
 * or a lost post heals on the next post, and the bus never has to add up a
 * history it may have missed. In the retina, some cells fire on a change and
 * others keep firing while a thing is there.
 *
 * WHY LINES CONFIRM: a single delta filter cannot distinguish a real event from
 * noise or from its own motion. But lines with independent geometry fail
 * independently, so agreement is evidence no single line can supply.
 * Measured, on synthetic ground truth:
 *     exactly 1 channel agreeing   P(real) = 0.103
 *     exactly 2                    P(real) = 0.471
 *     exactly 3                    P(real) = 0.905
 *
 * THE SPATIAL RULE: lines confirm each other only when they cover the same
 * place at the same moment. Two lines in different places never confirm each
 * other; they widen what the node can see. A line never confirms itself, and
 * one arrival confirms one arrival on each other line. Places compare in
 * lower case.
 *
 * THE MOMENT: only a change the eye saw begin has a moment of its own. A look
 * taken on a timer, on the operator's button, on waking, or because the view
 * drifted is real, and the line holds what it found. But its moment is the
 * timer's, the operator's or the eye's own, so it is never evidence: it
 * counts toward no coincidence and opens no handshake. A metronome coincides
 * with everything.
 *
 * CRITICAL: latency correction is NOT a tolerance window. Widening the
 * acceptance region doubles every line's exposure to its own noise floor, so
 * chance coincidences multiply faster than real ones. Measured: a tolerance
 * window made fusion WORSE than the best single channel (F1 0.343 vs 0.430).
 * Correcting a KNOWN lag improved it (F1 0.552). Same information, opposite
 * outcome. We shift by known lag and then require tight agreement. Tight has
 * a limit: an eye that samples every 30 seconds can't time a change finer
 * than that, so two lines are never held closer than the coarser one's
 * sample. That is the instrument's resolution, not a tolerance.
 *
 * THE FUNCTION: a percept at a place carries a weight. Each report from a line
 * covering that place ticks every percept there; a line's report re-affirms
 * what that line still holds; another line's arrival at the same place within
 * the window adds the confirmation. One line alone levels off below the
 * ceiling, so crossing it means confirmed. Under the floor, and held by no
 * line, a percept is gone from now. A confirmation belongs to an arrival: a
 * value that arrives when no line at the place was holding it starts again,
 * unconfirmed. The values are the profile's, in config.js.
 *
 * THE HANDSHAKE: the node answers each post with the line as it now holds it,
 * and the eye, when that is what it holds, confirms. A credit is earned by a
 * completed two-way exchange, here as at every scale. For an eye that is a
 * confirmed post that reported a change, on a line the node was already
 * holding open. A heartbeat keeps a line open and earns nothing, and neither
 * does news on a line the node wasn't holding open. Between two lines it is
 * a percept the second line confirms, when the node was holding both open.
 * The bus says what a post earned; the route mints it.
 *
 * THE WAY UP: what crosses the ceiling moves up a scale, once. A percept a
 * second line confirmed has crossed, and it goes up to memory with what the
 * lines said of it, the moment the change began, and the place it came from.
 * One line alone never crosses, so a look nobody confirmed stays here and
 * fades, as sensory memory does. Attention goes straight through: the answer
 * to a question asked of an eye goes up as it is. A confirmation belongs to an
 * arrival, so a percept goes up once for each time it arrives. The bus says
 * what a post sent up; the route writes it, through the memory scale's one
 * write. A heartbeat, a look on a timer and a look nobody confirmed send
 * nothing up, so the eyes' volume never ticks memory's clock.
 *
 * THE WAY DOWN: the answer to a post is the one wire the node has to an eye,
 * so what the node has for a line rides on it. Three things. What the entity
 * said goes down the lines that told it what it spoke to, once each. A
 * question for an eye, an ask, is taken by the first open eye to post, at
 * the place it names when it names one, and by that line only: one question
 * is out at a time, and the measurement that names it answers it. An ask
 * lapses when no open line is left to take it, or when the line that took it
 * hasn't answered a model call and a heartbeat later; a line that closes lets
 * go of the one it took. And while a turn is out the answer says so, so an
 * eye can post at every sample and hear what comes of it without waiting out
 * a heartbeat. The bus hands these down; the route and the eyes act on them.
 *
 * A MEASUREMENT is a line's answer to a question. It keeps when the picture
 * was taken and when the node heard it, and goes when the line closes.
 *
 * WAITING: an eye that has something to look at and hasn't seen it says how
 * long it has waited, from nothing at all on waking. The line carries that
 * until a post stops saying it, so what the line holds can be read as from
 * before.
 *
 * The route takes what any client sends, so of what a line holds the bus
 * keeps only the six fields, and it cuts a declared heartbeat or sample to an
 * hour. A change is
 * placed when its eye says it began, however long ago: a look that had to be
 * tried again can come in long after, and two old changes that began at
 * different times must not land on the same moment.
 */
const config = require('../config');

// --- THE FUNCTION ---
// One weight per item, at every scale. The same text sits in every home that
// holds a scale: retina.js, cochlea.js, sensor.js, memory.js, milestones.js,
// network.js, faculties.js and this file. Change one and change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

// Known per-sense latency, in ms. Smell diffuses and arrives late; touch is
// instantaneous. These are the lags the bus corrects for before comparing.
const CHANNEL_LAG = {
    vision: 0,
    audio:  0,
    touch:  0,
    smell:  1500,      // diffusion is slow
    thermal: 400,
    contact: 0
};

// How often the bus tidies up.
const SWEEP_MS = 30 * 1000;
// A line closed, or quiet, for this long is forgotten: it leaves WORLD.
const KEPT_MS = 60 * 60 * 1000;
// News waiting for its confirmation, per line. An eye confirms at once, so
// the usual number is one.
const PENDING_MAX = 8;
// What the entity said, waiting for a line's next post. A line that posts
// takes all of it, so the usual number is one.
const SAID_MAX = 8;

// A time the bus can use: a number or a date string, and now when it is neither.
const timeOf = at => {
    const t = typeof at === 'number' ? at : at ? Date.parse(at) : Date.now();
    return Number.isFinite(t) && Math.abs(t) <= 8.64e15 ? t : Date.now();
};
const keyOf = (field, value) => `${field}=${value}`;
const placeOf = (where, line) => String(where ?? '').trim().toLowerCase() || String(line ?? '').trim().toLowerCase();
// An interval an eye declares, cut to an hour; undefined when it declares none.
const interval = ms => (Number.isFinite(ms) && ms > 0 ? Math.min(ms, KEPT_MS) : undefined);
// How long a line can go unheard and still read open: three missed heartbeats.
const horizonOf = L => config.scales.eye.quietAfter * ((L && L.heartbeatMs) || config.scales.eye.heartbeatMs);
// The looks that have no moment of their own (THE MOMENT, above).
const UNTIMED = new Set(['heartbeat', 'filter disabled', 'asked', 'first frame', 'drift']);
const isEvidence = trigger => !UNTIMED.has(trigger);
// The six fields. Each sense fills the ones it can, and a line holds nothing
// else. What it holds is a word: a string or a number.
const SIX = new Set(['who', 'what', 'when', 'where', 'why', 'how']);
const isWord = v => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
const holding = h => !!h && SIX.has(h.field) && isWord(h.value);
// What a client sent, as text or as a number, and as nothing when it is neither.
const text = v => (isWord(v) ? String(v) : '');
const num = v => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN);

class SensoryBus {
    constructor({ autoSweep = true } = {}) {
        this.rings = new Map();   // identityId -> { lines: Map, percepts: Map(where -> Map), arrivals: [], ask, attending }
        this.asked = 0;           // every ask this bus has made: each one's name is its own
        if (autoSweep) {
            this._sweeper = setInterval(() => this.sweep(), SWEEP_MS);
            // Do not hold the process open for a housekeeping timer.
            if (this._sweeper.unref) this._sweeper.unref();
        }
    }

    /** Explicit teardown, for tests and for embedding. */
    stop() { if (this._sweeper) clearInterval(this._sweeper); }

    _ring(identityId) {
        if (!this.rings.has(identityId)) {
            this.rings.set(identityId, { lines: new Map(), percepts: new Map(), arrivals: [], ask: null, attending: 0 });
        }
        return this.rings.get(identityId);
    }

    /** Drop arrivals too old to be matched, lines closed or quiet for an hour, and an ask that has lapsed. */
    sweep(now = Date.now()) {
        let dropped = 0;
        for (const [identityId, ring] of this.rings) {
            dropped += this._prune(ring, now);
            this._forget(ring, now);
            this._pending(ring, now);
            if (!ring.lines.size && !ring.arrivals.length && !ring.ask && !ring.attending) this.rings.delete(identityId);
        }
        return dropped;
    }

    // An arrival is kept, by when it came in, for as long as another eye's
    // look at the same change could still be on its way: that eye needs one
    // sample to see the change and two more to see it hold, and then a
    // picture call, which the profile's budget bounds.
    _prune(ring, now) {
        const sample = new Map();   // place -> the coarsest sample among its lines
        for (const L of ring.lines.values()) sample.set(L.where, Math.max(sample.get(L.where) || 0, L.sampleMs));
        const before = ring.arrivals.length;
        ring.arrivals = ring.arrivals.filter(e => e.admitted >= now - (3 * (sample.get(e.where) || 0) + config.budgets.modelCallMs));
        return before - ring.arrivals.length;
    }

    _forget(ring, now) {
        for (const [id, L] of ring.lines) {
            // How long it has been closed, or quiet.
            const idle = now - L.heard - (L.state === 'closed' ? 0 : horizonOf(L));
            if (idle <= KEPT_MS) continue;
            ring.lines.delete(id);
            if (![...ring.lines.values()].some(other => other.where === L.where)) ring.percepts.delete(L.where);
        }
    }

    /**
     * The spatial rule. Record an arrival on a line and report which OTHER
     * lines at the SAME place saw one at the same moment. `at` is when the eye
     * saw it and `admitted` is when it came in: lines are matched by the
     * first and arrivals are kept by the second, so a slow look still finds
     * its partner.
     */
    admit(identityId, { line, sense, channel, where, at, admitted, sampleMs, trigger, open = true, keys = [] }) {
        const ring = this._ring(identityId);
        const t = timeOf(at);
        const came = admitted === undefined ? t : timeOf(admitted);
        this._prune(ring, came);

        const s = sense || channel || 'vision';
        const corrected = t - (Number(CHANNEL_LAG[s]) || 0);      // when it actually happened
        const evidence = isEvidence(trigger);
        const place = placeOf(where, line);
        const period = interval(sampleMs) || 0;

        // One arrival confirms one arrival on each other line, whichever came
        // first: of the arrivals on another line that this one could meet, it
        // takes the nearest in time, and an arrival already met by this line
        // is passed over. A line that rewords what it sees isn't confirmed
        // twice by the same arrival.
        const nearest = new Map();   // other line -> its nearest arrival, and how far off
        for (const e of ring.arrivals) {
            if (e.line === line) continue;                // a line never confirms itself
            if (e.where !== place) continue;              // other places add coverage, not confirmation
            if (!e.isEvidence) continue;
            if (e.met.has(line)) continue;                // already met by an arrival on this line
            // Never closer than the coarser line's sample.
            const span = Math.max(config.scales.thalamus.windowMs, period, e.sampleMs);
            const gap = Math.abs(e.corrected - corrected);
            if (gap > span) continue;
            const had = nearest.get(e.line);
            if (!had || gap < had.gap) nearest.set(e.line, { e, gap });
        }
        const partners = [...nearest.values()].map(x => x.e);
        const agreeing = new Set(partners.map(e => e.line));
        const arrival = { line, where: place, sense: s, corrected, admitted: came, sampleMs: period,
                          isEvidence: evidence, open: !!open, keys, met: new Set() };
        if (evidence) for (const p of partners) { p.met.add(line); arrival.met.add(p.line); }
        ring.arrivals.push(arrival);

        return {
            line, where: place,
            coincidence: evidence ? agreeing.size + 1 : 0,   // how many lines agree, this one included
            agreedWith: [...agreeing],
            isEvidence: evidence,
            correctedAt: new Date(corrected).toISOString(),
            partners
        };
    }

    /**
     * The node's side of a post, as an eye sends it: the eye says how long ago
     * it saw the change, so the node needs no clock shared with its eyes, and
     * the node stamps when it heard. Returns the line as report() does. No
     * post at all is read as an empty one.
     */
    receive(identityId, b, now = Date.now()) {
        b = b || {};
        const ago = num(b.ago), seq = num(b.seq), confirm = num(b.confirm);
        return this.report(identityId, {
            line: text(b.line), sense: text(b.sense) || text(b.channel) || 'vision', where: text(b.where),
            at: now - (Number.isFinite(ago) && ago > 0 ? ago : 0), heard: now,
            state: b.state, heartbeatMs: num(b.heartbeatMs) || undefined, sampleMs: num(b.sampleMs) || undefined,
            events: b.events, holds: b.holds,
            // Which entry on the node's sight line looked (-ba).
            seenBy: text(b.seenBy) || undefined,
            seq: Number.isFinite(seq) ? seq : undefined, confirm: Number.isFinite(confirm) ? confirm : undefined,
            // How long the eye has waited to look at something it hasn't seen:
            // a number, or nothing.
            waiting: typeof b.waiting === 'number' ? b.waiting : NaN,
            // Why the look was taken. Only a change the eye saw begin is evidence.
            trigger: b.trigger,
            // The ask this post answers, by its name, when it answers one.
            answers: text(b.answers) || undefined,
            // Attention goes straight through: a focus result is the line's
            // current measurement, with its question as the why. What the
            // line keeps of it is text.
            measurement: b.kind === 'measurement'
                ? { query: text(b.query), result: text(b.result), why: text(b.why) || text(b.query),
                    instrument: text(b.instrument) || 'foveal retina',
                    ...(text(b.seenBy) ? { seenBy: text(b.seenBy) } : {}),
                    ...(Number.isFinite(num(b.askLagMs)) ? { askLagMs: num(b.askLagMs) } : {}) }
                : undefined
        });
    }

    /**
     * A report from a line: its state, what it holds, what arrived and what
     * left (the eye's crossings), its heartbeat and sample intervals, and a
     * measurement when attention was paid. `at` is when the eye saw it and
     * `heard` when the node heard it (with no `heard`, `at` stands for both).
     * Returns the line as the bus now holds it, with the post's `seq` echoed,
     * `earned`, the exchanges this post completed, and `up`, what this post
     * sent up a scale.
     */
    report(identityId, r = {}) {
        const ring = this._ring(identityId);
        const v = config.scales.thalamus;
        const t = timeOf(r.at);
        const heard = r.heard === undefined ? t : timeOf(r.heard);
        const line = String(r.line || '').trim() || 'unnamed';
        const where = placeOf(r.where, line);
        const trigger = r.trigger || 'crossing';

        const id = `${line}@${where}`;
        let L = ring.lines.get(id);
        // Was the node holding this line open before this post came in? Only
        // then is the node the other side of a handshake: there and looking.
        const wasOpen = !!L && L.state === 'open' && heard - L.heard <= horizonOf(L);
        if (!L) {
            L = { line, sense: r.sense || 'vision', where, state: 'open', heard, heartbeatMs: config.scales.eye.heartbeatMs,
                  sampleMs: 0, held: new Map(), pending: new Map(), measurement: null, said: [] };
            ring.lines.set(id, L);
        }
        L.heard = heard;
        if (r.sense) L.sense = r.sense;
        if (r.seenBy) L.seenBy = r.seenBy;
        L.heartbeatMs = interval(r.heartbeatMs) || L.heartbeatMs;
        L.sampleMs = interval(r.sampleMs) || L.sampleMs;
        L.state = r.state === 'closed' ? 'closed' : 'open';
        // An eye waiting to look says for how long, and the node keeps when
        // that began, on its own clock. A post that doesn't say it ends it.
        L.waitingSince = L.state === 'open' && Number.isFinite(r.waiting) && r.waiting >= 0 ? heard - r.waiting : null;

        // The clock: a report from a line covering this place ticks every percept here.
        if (!ring.percepts.has(where)) ring.percepts.set(where, new Map());
        const here = ring.percepts.get(where);
        for (const pc of here.values()) pc.w = weigh(pc.w, 1, 0, v).w;

        // What every line at this place held before this post.
        const heldBefore = new Set();
        for (const other of ring.lines.values()) if (other.where === where) for (const k of other.held.keys()) heldBefore.add(k);

        // What arrived and what left, as the eye reported it, and then what
        // the line holds: when the post says, that is what the bus holds.
        const crossings = (Array.isArray(r.events) ? r.events : [])
            .filter(e => holding(e) && (e.crossing === 'arrived' || e.crossing === 'left'));
        let arrived = [];
        if (L.state === 'closed') {
            L.held.clear();      // what a shut eye held is not now
            L.pending.clear();
            L.measurement = null;
            L.said = [];         // and nothing is said to it
            if (ring.ask && ring.ask.line === id) ring.ask = null;   // nor will it answer what it took
        } else {
            for (const e of crossings) {
                const k = keyOf(e.field, e.value);
                if (e.crossing === 'arrived') { L.held.set(k, { field: String(e.field), value: String(e.value) }); arrived.push(k); }
                else L.held.delete(k);
            }
            if (Array.isArray(r.holds)) {
                L.held = new Map(r.holds.filter(holding)
                    .map(h => [keyOf(h.field, h.value), { field: String(h.field), value: String(h.value) }]));
            }
            arrived = arrived.filter(k => L.held.has(k));
        }

        // A confirmation belongs to an arrival. A value no line at this place
        // was holding has arrived anew: whatever an earlier arrival left on it,
        // its weight and its confirmed mark, goes, and it starts again.
        for (const k of L.held.keys()) if (!heldBefore.has(k)) here.delete(k);

        // Use: a report re-affirms everything its line still holds.
        const percept = k => {
            if (!here.has(k)) { const h = L.held.get(k); here.set(k, { field: h.field, value: h.value, w: 0, confirmed: false }); }
            return here.get(k);
        };
        // A percept that crosses the ceiling is confirmed, and that is when it
        // moves up: the first crossing since it arrived, and no other.
        const rose = new Set();
        const use = (pc, n, p) => {
            const out = weigh(pc.w, 0, n, p);
            pc.w = out.w;
            if (out.crossed) {
                // When it was confirmed: the feed says when the change began,
                // so it isn't read as now (-ai).
                if (!pc.confirmed) { rose.add(pc); pc.confirmedAt = t; }
                pc.confirmed = true;
            }
            return out.crossed;
        };
        for (const k of L.held.keys()) use(percept(k), 1, v);

        // Confirmation: an arrival that coincides with another line's arrival
        // at this place. Corroboration is only knowable after the fact, so it
        // reaches back to the earlier line's percepts too. One line reported a
        // change and another saw it too. When the node was holding both lines
        // open, that is the exchange between lines, and it has earned once.
        const earned = [];
        const up = [];
        const when = new Date(heard).toISOString();
        let began = t, saw = [line];     // when what crossed began, and the lines that saw it
        if (arrived.length) {
            const a = this.admit(identityId, { line, sense: L.sense, where, at: t, admitted: heard, sampleMs: L.sampleMs,
                                               trigger, open: wasOpen, keys: arrived });
            if (a.coincidence >= 2) {
                const confirm = Object.assign({}, v, { gain: v.confirm });
                let crossed = false;
                for (const p of a.partners) for (const k of p.keys) if (here.has(k)) crossed = use(here.get(k), 1, confirm) || crossed;
                for (const k of arrived) crossed = use(percept(k), a.agreedWith.length, confirm) || crossed;
                if (crossed && wasOpen && a.partners.some(p => p.open)) earned.push({ scale: 'lines', at: when });
                // The change began when the first line to see it says it did,
                // and the lines that saw it are named the earlier first.
                began = Math.min(Date.parse(a.correctedAt), ...a.partners.map(p => p.corrected));
                saw = [...new Set([...a.partners.map(p => p.line), line])];
            }
        }
        // What crossed moves up a scale, whether or not it earned: each field
        // in the lines' own words, the moment it began, and the place.
        if (rose.size) {
            const fields = {};
            for (const pc of rose) (fields[pc.field] = fields[pc.field] || []).push(pc.value);
            // And which model on the sight line saw it, for each line that did (-ba).
            // ring.lines is keyed by `${line}@${where}`.
            const by = [...new Set(saw.map(n => (ring.lines.get(`${n}@${where}`) || {}).seenBy).filter(Boolean))];
            const senses = [...new Set(saw.map(n => (ring.lines.get(`${n}@${where}`) || {}).sense).filter(Boolean))];
            up.push({ kind: 'perception', sense: L.sense, ...(senses.length > 1 ? { senses } : {}), where, at: began, lines: saw, fields, ...(by.length ? { seenBy: by } : {}) });
        }

        // Gone from now: under the floor and held by no line at this place.
        const heldHere = new Set();
        for (const other of ring.lines.values()) if (other.where === where) for (const k of other.held.keys()) heldHere.add(k);
        for (const [k, pc] of here) if (pc.w < v.floor && !heldHere.has(k)) here.delete(k);

        // Attention goes straight through: a focus result is the line's
        // current measurement. It keeps two moments: when the picture was
        // taken, which is its age, and when the node heard it, which is what
        // it stays current from. A slow model still delivers its reading.
        if (L.state !== 'closed' && r.measurement && typeof r.measurement === 'object') {
            L.measurement = Object.assign({}, r.measurement, { at: t, heard });
            // And straight up: a question that was answered is kept as it
            // was asked and answered. One that brought nothing back measured
            // nothing, and sends nothing up.
            if (text(r.measurement.result).trim()) {
                up.push(Object.assign({ kind: 'measurement', sense: L.sense, where, at: t, lines: [line] }, r.measurement));
            }
        }

        // The handshake with the eye. A change reported on a line the node was
        // holding open waits for the eye's confirmation, and that earns once.
        const seq = r.seq === undefined || r.seq === null ? NaN : Number(r.seq);
        for (const [n, since] of L.pending) if (heard - since > horizonOf(L)) L.pending.delete(n);
        if (r.confirm !== undefined && r.confirm !== null && L.pending.delete(String(r.confirm))) {
            earned.push({ scale: 'eye', at: when });
        }
        if (wasOpen && L.state === 'open' && crossings.length && isEvidence(trigger) && Number.isFinite(seq)) {
            L.pending.set(String(seq), heard);
            if (L.pending.size > PENDING_MAX) L.pending.delete(L.pending.keys().next().value);
        }

        // THE WAY DOWN. What the node has for this line rides on its answer.
        // The measurement that names the ask answers it. An ask nobody has
        // taken goes to this line when it could take it, and to no line
        // after. What the entity said to this line is handed over once, and
        // what was said longer ago than the line can go unheard is let go.
        const down = {};
        let answered = null;
        const a = this._pending(ring, heard);
        if (a && r.answers === a.id && L.state === 'open' && r.measurement && typeof r.measurement === 'object') {
            answered = { id: a.id, subject: a.subject, from: a.from, line, where, measured: !!text(r.measurement.result).trim() };
            ring.ask = null;
        } else if (a && a.taken === null && this._takes(L, a, heard)) {
            a.taken = heard;
            a.line = id;
            down.ask = { id: a.id, subject: a.subject };
        }
        if (L.state === 'open') {
            const said = L.said.filter(s => heard - s.at <= horizonOf(L)).map(s => ({ text: s.text }));
            L.said = [];
            if (said.length) down.said = said;
            if (ring.attending > 0) down.thinking = true;
        }

        return Object.assign(this.lineOf(ring, L, heard), { seq: Number.isFinite(seq) ? seq : null, earned, up, down },
                             answered ? { answered } : {});
    }

    // --- THE WAY DOWN ---

    // Is the node holding this line open now?
    _open(L, now) { return L.state === 'open' && now - L.heard <= horizonOf(L); }

    // Could this line take that ask now? It is open, at the place the ask
    // names, and of the sense the ask is for: a closer look is an eye's to
    // take, and an ear open at the same place can't answer it.
    _takes(L, a, now) { return this._open(L, now) && (!a.where || L.where === a.where) && (L.sense || 'vision') === (a.sense || 'vision'); }

    // The ask that is out, or null. It lapses here: untaken, when no open line
    // is left to take it; taken, when its line hasn't answered a model call
    // and a heartbeat later.
    _pending(ring, now) {
        const a = ring.ask;
        if (!a) return null;
        const taker = a.line ? ring.lines.get(a.line) : null;
        const lapsed = a.taken === null
            ? ![...ring.lines.values()].some(L => this._takes(L, a, now))
            : now - a.taken > config.budgets.modelCallMs + ((taker && taker.heartbeatMs) || config.scales.eye.heartbeatMs);
        if (lapsed) ring.ask = null;
        return ring.ask;
    }

    /**
     * A question for an eye: `subject` is what to look at, `where` the place
     * to ask it of when that matters, and `from` who is asking. `sense` is
     * the sense that can answer it: vision, unless the ask says otherwise.
     * Returns the ask, or null when nobody can be asked: no line of that
     * sense is open there, or a question is already out.
     */
    ask(identityId, q, now = Date.now()) {
        q = q || {};
        const ring = this.rings.get(identityId);
        const subject = text(q.subject).trim();
        if (!ring || !subject) return null;
        const t = timeOf(now);
        if (this._pending(ring, t)) return null;
        const a = { id: `${t.toString(36)}-${(++this.asked).toString(36)}`, subject, where: placeOf(text(q.where), '') || null,
                    from: text(q.from) || 'page', sense: text(q.sense) || 'vision', asked: t, taken: null, line: null };
        if (![...ring.lines.values()].some(L => this._takes(L, a, t))) return null;
        ring.ask = a;
        return this.asking(identityId, t);
    }

    /** The ask that is out for this ring, or null. */
    asking(identityId, now = Date.now()) {
        const ring = this.rings.get(identityId);
        const a = ring ? this._pending(ring, timeOf(now)) : null;
        return a ? { id: a.id, subject: a.subject, where: a.where, from: a.from, taken: a.taken !== null } : null;
    }

    /**
     * What the entity said, for the lines that told it: `lines`, at `where`.
     * Each of them that is open hears it at its next post, once. Returns the
     * lines that will.
     */
    say(identityId, s, now = Date.now()) {
        s = s || {};
        const ring = this.rings.get(identityId);
        const words = text(s.text).trim();
        if (!ring || !words) return [];
        const t = timeOf(now), place = placeOf(text(s.where), '');
        const names = new Set((Array.isArray(s.lines) ? s.lines : []).map(text));
        const told = [];
        for (const L of ring.lines.values()) {
            if (L.where !== place || !names.has(L.line) || !this._open(L, t)) continue;
            L.said.push({ text: words, at: t });
            if (L.said.length > SAID_MAX) L.said.shift();
            told.push(L.line);
        }
        return told;
    }

    /**
     * A turn is out for this ring (`on` true), or back (false). Turns are
     * counted, so two at once read as out until both are back. Returns
     * whether one is out now; with no `on` it only says.
     */
    attending(identityId, on) {
        const ring = on === true ? this._ring(identityId) : this.rings.get(identityId);
        if (!ring) return false;
        if (on === true) ring.attending++;
        if (on === false) ring.attending = Math.max(0, ring.attending - 1);
        return ring.attending > 0;
    }

    lineOf(ring, L, now) {
        let state = L.state;
        if (state === 'open' && now - L.heard > horizonOf(L)) state = 'quiet';
        const here = ring.percepts.get(L.where) || new Map();
        const fields = {};
        const confirmed = [];
        let changed = null;
        if (state === 'open') {
            for (const [k, h] of L.held) {
                (fields[h.field] = fields[h.field] || []).push(h.value);
                const pc = here.get(k);
                if (pc && pc.confirmed) {
                    confirmed.push(h.value);
                    if (Number.isFinite(pc.confirmedAt) && (changed === null || pc.confirmedAt < changed)) changed = pc.confirmedAt;
                }
            }
        }
        // How long the eye has waited to look, while its line is open.
        const waiting = state === 'open' && Number.isFinite(L.waitingSince) ? Math.max(0, now - L.waitingSince) : null;
        return { line: L.line, sense: L.sense, where: L.where, state, at: L.heard, heartbeatMs: L.heartbeatMs, waiting,
                 report: { fields, confirmed, changed, measurement: L.measurement } };
    }

    /** Every line the node knows for this ring, as it stands at `now`. */
    lines(identityId, now = Date.now()) {
        const ring = this.rings.get(identityId);
        if (!ring) return [];
        const t = timeOf(now);
        this._forget(ring, t);
        return [...ring.lines.values()].map(L => this.lineOf(ring, L, t));
    }
}

// The node's one thalamus, shared by server.js (which feeds it) and mind.js
// (which reads it).
const bus = new SensoryBus();

module.exports = { SensoryBus, bus, weigh, CHANNEL_LAG, SWEEP_MS };
