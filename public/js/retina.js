/**
 * retina.js - The Sensory Nervous System
 * Handles peripheral awareness and foveal investigation.
 * Adapts prompt complexity to vision model capability.
 *
 * THE FROG'S EYE. The eye tells the brain events, not scenes: what arrived and
 * what left. The pixels decide when to look, and the model only names what's
 * there. Every sample, the low-res delta says whether the view changed; the
 * view's stillness carries a weight on the function, and when the view has
 * held still and differs from what the eye last looked at, the eye looks once.
 * Whatever the model says is the report: labeled lines when it gives them,
 * the description itself when it doesn't. What's new in the report arrived,
 * and what's gone left. In people the retina signals change before anything is
 * named, and naming waits for the eye to fixate. The model is never in the
 * loop that decides when to look, so how it words things can't make the eye
 * look more: a still room costs nothing, a flicker costs nothing, and the
 * most a change that holds can cost is one look per two samples.
 *
 * THE SECOND CLOCK. The eye tells time against two things: its view, by
 * stillness, and the node, by its heartbeat. A change the eye saw begin is
 * looked at as soon as it holds, and so is a motion when it comes to rest.
 * Everything else waits for the heartbeat: a view that won't hold still is
 * looked at once the eye has waited a whole heartbeat to see it, and then once
 * a heartbeat for as long as it keeps moving, from the first look on waking
 * onward; a view that has crept away from the eye's last look, with no change
 * the eye could time, is looked at once a heartbeat has passed since that
 * look; and a look that failed is tried again after a heartbeat. Beyond one
 * look when a change it saw begin holds, and one when a motion comes to rest,
 * nothing the model or the room does can make the eye look more than once a
 * heartbeat.
 *
 * THE MOMENT. A change the eye saw begin is one that began from rest: the view
 * had held still, and then a sample differed. The first look at it carries the
 * moment it began. While the view keeps moving, the looks that follow are on
 * the heartbeat, and the look at where it comes to rest is a look at a drift:
 * they tell the node what is there and have no moment of their own, so the
 * node counts none of them as evidence and mints for none. Motion already
 * under way when the eye first sees it has no moment either. A look the
 * operator asked for has no moment, and it is the first look at whatever was
 * in hand when its picture was taken.
 *
 * A LOOK THAT FAILS ISN'T A LOOK. When the picture call fails, or the model
 * answers with nothing, the eye hasn't seen the view, so it forgets it looked.
 * It rests a heartbeat and tries once more, for as long as the view differs
 * from its last look that worked. What the look was taken for goes back as it
 * was, with the moment it began, unless a change the eye saw begin meanwhile
 * takes its place.
 *
 * WAITING. While the eye has something to look at and hasn't seen it, every
 * post says how long it has waited: from the moment it wakes until its first
 * look, while its view differs from its last look, and while a look is out.
 * The node shows that on the eye's line, so what the line holds is read as
 * from before, not as now. The wait is the eye's own, whatever it has in
 * hand: it begins at the first sample that differs from the eye's last look,
 * however many changes follow, and it ends when a look shows the eye its
 * view or the view settles back to that look. A room that moves without
 * leaving what the eye last looked at is no wait. A look the operator asked
 * for is a look like the eye's own: it marks the view its picture shows, and
 * a view that moves on after that is waited for from when it moved. The eye
 * tells the node at once when a wait begins and when it ends, without waiting
 * for its next heartbeat.
 *
 * When and how are stamped here: when as how long ago the change began (so
 * the node needs no clock shared with its eyes), how as measured. What called
 * for a look travels as its trigger. Why is the picture's own, when the model
 * gives one: the line the prompt asks for as [why]. A focus's why is its
 * question.
 *
 * Every post names its LINE: what this eye is and where it is. The retina is
 * the desk's eye by default, renamed on the chat page. It sends a heartbeat
 * while nothing changes, so its line reads open, and its wake and sleep tell
 * the node the line opened or closed. The eye belongs to one ring at a time,
 * the one the page is on.
 *
 * Every post also carries what the line HOLDS now, and the node mirrors it, so
 * a reload, a node restart or a lost post heals on the next post. Arrived and
 * left ride along, for timing. In the retina, some cells fire on a change and
 * others keep firing while a thing is there.
 *
 * THE HANDSHAKE. The node answers each post with the line as it now holds it.
 * After a look that carried news, the eye checks that answer against what it
 * holds and confirms. The node mints for a confirmed look at a change the eye
 * saw begin, on a line it was already holding open. A heartbeat keeps the
 * line open and mints nothing. Neither does the first look on waking, a look
 * on the operator's button, a look on the heartbeat, or a look taken because
 * the view drifted: each tells the node what's there, but none has a moment
 * of its own.
 *
 * THE WAY DOWN. The node's answer is also the one wire it has to this eye,
 * and three things can ride on it. What the entity said, to an eye that told
 * it what it spoke to: the page shows it. A question for this eye: the eye
 * takes one exposure with the subject and posts the measurement, naming the
 * question it answers. And whether a turn is out: while one is, the eye posts
 * at every sample, so what comes of the turn isn't a heartbeat late.
 */

// --- THE FUNCTION ---
// One weight per item, at every scale. The same text sits in every home that
// holds a scale: cochlea.js, sensor.js, sensoryBus.js, memory.js,
// milestones.js, network.js, faculties.js and this file. Change one and
// change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

const retina = {
    video: document.createElement('video'),
    canvas: document.createElement('canvas'),
    stream: null,
    heartbeat: null,
    lastFrameData: null,

    // --- THE LINE ---
    line: 'retina',
    where: (() => { try { return localStorage.getItem('mr_eye_where') || 'desk'; } catch (_) { return 'desk'; } })(),
    // The eye's scale. These are the starting values; the node's own, from
    // its config.js, replace them when the eye opens.
    eye: { decay: 0.5, gain: 1, ceiling: 1.5, heartbeatMs: 60000 },
    held: new Set(),        // what the line holds now: field + value, from the last look
    still: 0,               // the view's stillness, on the function
    looked: null,           // the low-res pixels at the last look
    episode: null,          // what the eye has in hand to look at: why, when it began, and whether a look has told of it
    waitSince: null,        // since when the eye has waited to look: the first sample that differed from its last look. Null when it has seen what is there
    began: null,            // what the look in hand goes out as: its trigger and its moment
    took: null,             // what the look in hand was taken for, and the wait it took with it, should it fail
    out: null,              // the same, while the look is out, until its picture call answers
    failedAt: 0,            // when a look last failed; 0 once one has worked
    seenAt: 0,              // when the eye last saw its view: the picture of its last look that worked
    toldSince: null,        // the wait the eye's last post told the node of: since when. Null when it said nothing of waiting
    expecting: false,       // is a turn out at the node? Its last answer said. While one is, the eye posts every sample
    onSaid: null,           // the page's: called with what the entity said to this eye
    identityId: null,
    lastPostAt: 0,
    seq: 0,                 // each post's number: the node echoes it, and a confirmation names it
    awake: false,
    epoch: 0,               // moves on at every sleep and rename: a look from before posts nothing
    inFlight: null,         // the look in flight, if any: one look at a time

    // CONFIGURATION
    config: {
        lowRes: { width: 320, height: 240 },

        // --- FOVEAL RESOLUTION IS AN EXPERIMENT, NOT A SETTING ---
        // Measured: the PERIPHERAL retina consistently beats the FOVEAL one.
        //   peripheral 12,676 chars -> "a Nintendo Wii game controller"  correct
        //   foveal     90,356 chars -> "urn"                             wrong
        //   peripheral 12,404 chars -> "a black and green tape measure"  correct
        //   foveal     92,568 chars -> "a ruler"                         wrong
        //
        // Likely mechanism: moondream processes at a fixed ~378x378. A 16:9
        // frame squeezed into a square wastes most of it, so a hand filling a
        // reasonable fraction of a 4:3 320x240 frame becomes SMALLER in the
        // model's actual input at 1280x720. More pixels captured, fewer pixels
        // on the subject.
        //
        // Competing hypothesis: the focus QUERY is florid — written by a model
        // that talks like Sherlock Holmes and handed to a 1.8B VLM that wants
        // plain imperatives.
        //
        // Set FOVEAL_MODE to separate them. Change ONE at a time.
        //   'match'  — identical to peripheral. If accuracy jumps, it is
        //              resolution/aspect and the query is fine.
        //   'crop'   — a true fovea: 4:3 at native scale, cropped from the
        //              centre. More detail on the subject, not more scene.
        //   'legacy' — 1280x720, the behaviour that produced the failures.
        foveaMode: 'match',
        highRes: { width: 1280, height: 720 },
        foveaMatch: { width: 320, height: 240 },
        foveaCrop: { width: 448, height: 336, zoom: 2.0 },
        deltaThreshold: 0.15, // 15% change triggers a 'noticing'
        sampleRate: 8000      // Check environment every 8 seconds
    },

    // PROMPT TIERS live in the node now (core/queries.js): the sight line can
    // change while the eye is open, so the words are chosen per look by the
    // model that answers it. The eye says what it wants: a peripheral look,
    // or a foveal one with its question (-ba).

    // What the model said, as fields: under their own names or the prompt's
    // labels ([presence], [activity], [context], and [why], once [stakes])
    // when it gives labeled lines, and otherwise the description itself, as
    // what is happening. The eye asks for nothing it doesn't keep. One frame
    // can say who, what, where and why. It can't say what changed: that takes
    // two looks, and attend() tells it. A field said as "none" is absent.
    // Values are trimmed and lower-cased, their spacing collapsed, and the
    // quotes, asterisks and closing full stops a model wraps them in taken off.
    fieldsOf(digest) {
        const ALIAS = { who: 'who', presence: 'who', what: 'what', activity: 'what', where: 'where', context: 'where', why: 'why', stakes: 'why' };
        const NONE = /^(none|no one|nobody|nothing|n\/a|unknown|empty|not visible)$/;
        const tidy = v => String(v).trim().toLowerCase().replace(/\s+/g, ' ').replace(/^["']|["'.]+$/g, '').trim();
        const out = {};
        let labeled = false;
        for (const row of String(digest || '').split(/\r?\n/)) {
            const m = row.replace(/\*+/g, '').match(/^\s*-?\s*\[?\s*([a-z]+)\s*\]?\s*:\s*(.+)$/i);
            if (!m) continue;
            const field = ALIAS[m[1].toLowerCase()];
            if (!field) continue;
            labeled = true;
            const value = tidy(m[2]);
            if (!out[field] && value && !NONE.test(value)) out[field] = value;
        }
        if (!labeled) {
            const said = tidy(digest || '');
            if (said && !NONE.test(said)) out.what = said;
        }
        return out;
    },

    // How much of the view differs between two frames of low-res pixels: the
    // share of pixels whose red channel moved by more than 35.
    changeBetween(a, b) {
        let diff = 0;
        for (let i = 0; i < a.length; i += 4) {
            if (Math.abs(a[i] - b[i]) > 35) diff++;
        }
        return diff / (a.length / 4);
    },

    // One sample, from the pixels alone. A sample with no change adds the gain
    // to the view's stillness, and every sample ticks it. Stillness never
    // passes its ceiling, so the view is at rest once it has held for two
    // samples running, however long it was still before. The answer is 'look'
    // or null; the model is never asked here.
    //
    // What the eye has in hand to look at is one of four things:
    //   - its first frame on waking;
    //   - a change it saw begin: the view was at rest, and a sample differed.
    //     When is when that sample was. It is kept while the view keeps
    //     moving, and dropped if the view settles back to the last look;
    //   - a motion with no moment: one a look has already told of, or one
    //     already under way when the eye first saw it;
    //   - a drift: the view is at rest and differs from the last look, and the
    //     eye saw no change begin.
    //
    // A first frame, a change or a motion is looked at as soon as the view is
    // at rest. Everything else is looked at on the second clock, the
    // heartbeat: a first frame or a change still moving, once the eye has
    // waited a whole heartbeat; a motion still moving, or a drift, a whole
    // heartbeat after the eye last saw its view; and after a look that failed,
    // nothing for a whole heartbeat.
    //
    // The wait is the eye's own, apart from what is in hand: it begins at the
    // first sample that differs from the last look, and whatever comes into
    // hand meanwhile is waited for from there.
    //
    // Two eyes at one place see a change begin at the same moment, each to
    // within its own sample, however long it goes on. Only the first look at
    // a change carries that moment. A view still moving when the eye looks
    // stays in hand as a motion: the looks that follow have no moment.
    //
    // While a look is out (`busy`) the eye goes on sampling, so a change that
    // begins then keeps its moment. It only waits its turn to be looked at.
    sample(pixels, p = this.eye, busy = false) {
        const now = Date.now();
        const changed = this.detectChange(pixels);
        const rested = this.still >= p.ceiling;         // at rest until this sample
        let e = this.episode;
        if (changed) {
            // From rest: a change the eye saw begin. It takes the place of
            // whatever was in hand, but a first look still to come.
            if (rested && (!e || e.reason !== 'first frame')) e = { reason: 'change', at: now };
            // Already moving, with nothing of its own in hand: a motion.
            else if (!e || e.reason === 'drift') e = { reason: 'change', at: now, told: true };
        }
        this.still = Math.min(weigh(this.still, 1, changed ? 0 : 1, p).w, p.ceiling);
        const settled = this.still >= p.ceiling;
        const differs = !this.looked || this.changeBetween(pixels, this.looked) > this.config.deltaThreshold;
        // At rest, and back to what the eye last looked at: nothing to look
        // at, and nothing to wait for.
        if (settled && !differs) {
            this.episode = null;
            this.waitSince = null;
            return null;
        }
        this.episode = e;
        // Moving, and at this sample the same as the last look: nothing new to see yet.
        if (!differs) return null;
        // The wait begins at the first sample that differs from the last look.
        if (this.waitSince === null) this.waitSince = now;
        if (!e) e = this.episode = { reason: 'drift', at: now };
        const drift = e.reason === 'drift';
        const fresh = !drift && !e.told;                // a first frame, or a change no look has told of
        const held = settled && !drift;
        const due = now - Math.max(fresh ? this.waitSince : 0, this.seenAt) >= p.heartbeatMs;
        if (!held && !due) return null;
        // A look that failed rests a heartbeat before the eye tries again.
        if (this.failedAt && now - this.failedAt < p.heartbeatMs) return null;
        if (busy) return null;
        // The look takes what is in hand and the wait with it: until it
        // lands, nothing differs from the view it marked.
        this.looked = pixels;
        this.took = { episode: e, since: this.waitSince };
        this.waitSince = null;
        this.began = fresh ? e : { reason: settled ? 'drift' : 'heartbeat', at: now };
        this.episode = settled ? null : { reason: 'change', at: e.at, told: true };
        return 'look';
    },

    // A look that failed isn't a look, so the eye forgets it looked. The view
    // it had marked goes back to its last look that worked (`before`), and the
    // eye rests a heartbeat before it tries again. What the look was taken for
    // (`took`) goes back as it was, with the moment it began: a first look is
    // still to come, and a change no look has told of is still a change the
    // eye saw begin. Only a change the eye saw begin while the look was out
    // keeps its place. The wait goes back as it was too: it does not start
    // again at a look that failed. A look the operator asked for may have
    // taken nothing, and no wait: then what has come into hand since stays
    // as it is.
    forget(took, before) {
        this.looked = before;
        this.failedAt = Date.now();
        if (took.since !== null) this.waitSince = took.since;
        const e = this.episode, was = took.episode;
        if (!was) return;
        if (was.reason !== 'first frame' && e && e.reason === 'change' && !e.told && e.at > was.at) return;
        this.episode = was;
    },

    // Since when the eye has had something to look at and hasn't seen it: the
    // wait the look that is out took with it, or else the eye's own. It is
    // never from before the eye last saw its view. Null when the eye has seen
    // what is there.
    unseenSince() {
        const since = this.out ? this.out.since : this.waitSince;
        return since === null ? null : Math.max(since, this.seenAt);
    },
    waits() { return this.awake && this.unseenSince() !== null; },

    // The view now, as the low-res pixels the eye compares.
    pixels() {
        const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
        this.canvas.width = this.config.lowRes.width;
        this.canvas.height = this.config.lowRes.height;
        ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
        return ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
    },

    // A look's report against what the line held: what's new arrived, and
    // what's gone left. A look the operator asked for goes the same way, now.
    attend(sample) {
        const out = [];
        const now = new Set();
        for (const field of ['who', 'what', 'where', 'why']) {
            if (sample && sample[field]) now.add(`${field}\u0000${sample[field]}`);
        }
        for (const key of [...this.held]) {
            if (now.has(key)) continue;
            const [field, value] = key.split('\u0000');
            out.push({ field, value, crossing: 'left' });
            this.held.delete(key);
        }
        for (const key of now) {
            if (this.held.has(key)) continue;
            const [field, value] = key.split('\u0000');
            out.push({ field, value, crossing: 'arrived' });
            this.held.add(key);
        }
        return out;
    },

    // What the line holds now, as the node keeps it: field and value.
    holding() {
        return [...this.held].map(key => { const [field, value] = key.split('\u0000'); return { field, value }; });
    },

    // Does the node's answer hold what this eye holds? The answer carries the
    // line as the node now keeps it.
    agrees(reply) {
        const report = reply && reply.line && reply.line.report;
        if (!report) return false;
        const theirs = new Set();
        for (const [field, values] of Object.entries(report.fields || {})) {
            for (const value of values) theirs.add(`${field}\u0000${value}`);
        }
        return theirs.size === this.held.size && [...this.held].every(key => theirs.has(key));
    },

    // The eye's line changes: another place (a rename) or another ring (the
    // page moved). The eye changes over first and says so after, the old line
    // closed and the new one open, so nothing it does in between lands on the
    // old line. What it held, and any look still out, belonged to the old
    // line. Its first look on the new one is a first look, not a change.
    async move(identityId, where) {
        const old = { id: this.identityId, where: this.where };
        this.epoch++;
        this.inFlight = null;
        this.identityId = identityId;
        this.where = where;
        this.held.clear();
        this.looked = null;
        this.still = 0;
        this.failedAt = 0;
        this.seenAt = 0;
        this.out = null;
        this.toldSince = null;
        this.expecting = false;
        this.waitSince = Date.now();
        this.episode = { reason: 'first frame', at: this.waitSince };
        if (!this.awake) return;
        // Three seconds for each post, and then the eye goes on either way:
        // the next heartbeat says the new line is open.
        if (old.id) await this.post(old.id, { state: 'closed', where: old.where }, 3000);
        if (identityId) await this.post(identityId, { state: 'open' }, 3000);
    },

    // Rename the eye's place.
    async rename(where) {
        const place = String(where || '').trim().toLowerCase();
        if (!place || place === this.where) return this.where;
        try { localStorage.setItem('mr_eye_where', place); } catch (_) { /* this page only */ }
        await this.move(this.identityId, place);
        return this.where;
    },

    // The eye belongs to one ring at a time: the one the page is on.
    async attach(identityId) {
        if (identityId && identityId !== this.identityId) await this.move(identityId, this.where);
    },

    // Every post names its line and carries what the line holds. The node
    // mirrors it on the bus and answers with the line as it holds it; that
    // answer comes back from here, or null when the post didn't arrive. A post
    // that didn't arrive isn't the last post, so the next sample sends the
    // heartbeat again. `limitMs` is how long the post may take, when it
    // mustn't hold anything up. What the answer carries down for this line is
    // heard here, on every post.
    async post(identityId, body, limitMs) {
        if (!identityId) return null;
        // An eye with something to look at that it hasn't seen says how long
        // it has waited, so the node can tell what the line holds is behind.
        const since = this.awake ? this.unseenSince() : null;
        const waiting = since === null ? {} : { waiting: Math.max(0, Date.now() - since) };
        const full = Object.assign({ line: this.line, sense: 'vision', where: this.where, how: 'measured',
                                     heartbeatMs: this.eye.heartbeatMs, sampleMs: this.config.sampleRate,
                                     seq: ++this.seq, holds: this.holding() }, waiting, body);
        const send = async (how = {}) => {
            try {
                const res = await fetch(`/api/sensory/${identityId}`, Object.assign(
                    { method: 'POST', headers: this.getHeaders(), body: JSON.stringify(full) }, how));
                if (!res.ok) {
                    console.warn(`👁️ The node refused the eye's post (${res.status}).`);
                    return null;
                }
                this.lastPostAt = Date.now();
                this.toldSince = full.state !== 'closed' ? since : null;
                const reply = await res.json();
                if (full.state !== 'closed') this.hear(identityId, reply);
                return reply;
            } catch (e) {
                console.error("Retina could not reach the node:", e);
                return null;
            }
        };
        return limitMs ? this.within(limitMs, send) : send();
    },

    // THE WAY DOWN. What the node's answer carries for this line, while the
    // eye is awake on the ring it posted to. Whether a turn is out: the eye
    // stays close while one is. What the entity said: the page is handed it.
    // A question: one exposure with its subject, straight through as a focus
    // is, and the measurement names the question. The post that brought the
    // question isn't held up by its answer.
    hear(identityId, reply) {
        if (!reply || typeof reply !== 'object' || !this.awake || identityId !== this.identityId) return;
        this.expecting = reply.thinking === true;
        for (const s of Array.isArray(reply.said) ? reply.said : []) {
            const text = s && typeof s.text === 'string' ? s.text.trim() : '';
            if (!text) continue;
            console.log("🗣️ The entity speaks to what this eye told it.");
            if (typeof this.onSaid === 'function') { try { this.onSaid(text); } catch (e) { console.error("The page could not show it:", e); } }
        }
        const ask = reply.ask;
        if (ask && typeof ask === 'object' && ask.id && typeof ask.subject === 'string' && ask.subject.trim()) {
            console.log(`🎯 The node asks this eye: ${ask.subject}`);
            this.expose(identityId, ask.subject.trim(), { answers: ask.id })
                .catch(e => console.error("Retina could not answer the node's question:", e));
        }
    },

    // A request that mustn't hold anything up is given `limitMs`. The timer is
    // the limit, in any browser; where the browser can abort a request, the
    // request is ended too. The answer comes back from here, or null when the
    // time ran out.
    async within(limitMs, ask) {
        const stop = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timer = null;
        const late = new Promise(resolve => { timer = setTimeout(() => { if (stop) stop.abort(); resolve(null); }, limitMs); });
        try { return await Promise.race([ask(stop ? { signal: stop.signal } : {}), late]); } finally { clearTimeout(timer); }
    },

    // One look at a time: a look reports against what the line holds.
    async fly(look) {
        this.inFlight = look;
        try { return await look; } finally { if (this.inFlight === look) this.inFlight = null; }
    },

    async detectModelTier() {
        try {
            // Three seconds for the node to say which model it has. With no
            // answer the eye opens on its starting values.
            const got = await this.within(3000, async how => {
                const res = await fetch('/api/config/vision', Object.assign({ headers: this.getHeaders() }, how));
                return res.json();
            });
            if (!got) throw new Error('the node did not answer');
            const { model, eye } = got;
            // The eye's scale comes from the node's config.js.
            if (eye && typeof eye === 'object') this.eye = Object.assign({}, this.eye, eye);
            console.log(`👁️ Vision model now: ${model} (the node words each look for the model that answers it)`);
        } catch (e) {
            console.warn("⚠️ The node didn't say which model looks. The eye opens on its starting values.");
        }
    },

    async init() {
        try {
            // Detect model capability before opening the eye
            await this.detectModelTier();

            // Requesting high-fidelity environment access
            this.stream = await navigator.mediaDevices.getUserMedia({ 
                video: { facingMode: "environment", width: { ideal: 1280 } } 
            });
            this.video.srcObject = this.stream;
            this.video.play();
            console.log("👁️ Retina Online. Peripheral vision active.");
            return true;
        } catch (err) {
            console.error("Retina failed to open eye:", err);
            return false;
        }
    },

    /**
     * The "Frog's Eye" Delta Filter
     * Says whether the view changed since the last sample. sample() decides
     * what follows from it.
     */
    detectChange(currentData) {
        if (!this.lastFrameData) {
            this.lastFrameData = currentData;
            return true; 
        }
        // Check the R channel for significant shifts
        const changeRatio = this.changeBetween(currentData, this.lastFrameData);
        this.lastFrameData = currentData;
        return changeRatio > this.config.deltaThreshold;
    },

    // A true fovea does not photograph more of the scene at higher resolution.
    // It magnifies a REGION. This crops the centre of the video frame and
    // renders it at the model's comfortable size, so the subject occupies more
    // of the pixels the model actually looks at.
    async captureCrop(width, height, zoom = 2.0) {
        const ctx = this.canvas.getContext('2d');
        this.canvas.width = width;
        this.canvas.height = height;
        const vw = this.video.videoWidth || 640;
        const vh = this.video.videoHeight || 480;
        const sw = vw / zoom, sh = vh / zoom;
        const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
        ctx.drawImage(this.video, sx, sy, sw, sh, 0, 0, width, height);
        return this.canvas.toDataURL('image/jpeg', 0.7);
    },

    async capture(width, height) {
        const ctx = this.canvas.getContext('2d');
        this.canvas.width = width;
        this.canvas.height = height;
        ctx.drawImage(this.video, 0, 0, width, height);
        return this.canvas.toDataURL('image/jpeg', 0.6);
    },

    // Wake: the line opens, and the eye starts sampling. It looks when the
    // view has held still and differs from what it last looked at; otherwise a
    // heartbeat says the line is still open, during a long look too. There is
    // one sampler however often the eye is woken, and it is set before the
    // line's first post is answered, so a sleep at any moment stops it. That
    // post is given three seconds: the next heartbeat says it again.
    async startAwareness(identityId) {
        console.log("🌙 Awareness mode engaged.");
        clearInterval(this.heartbeat);
        this.identityId = identityId;
        this.awake = true;
        this.epoch++;
        this.inFlight = null;
        this.held.clear();
        this.lastFrameData = null;
        this.looked = null;
        this.still = 0;
        this.failedAt = 0;
        this.seenAt = 0;
        this.out = null;
        this.toldSince = null;
        this.expecting = false;
        this.waitSince = Date.now();
        this.episode = { reason: 'first frame', at: this.waitSince };
        this.heartbeat = setInterval(() => this.watch(), this.config.sampleRate);
        await this.post(identityId, { state: 'open' }, 3000);
    },

    // One sample of the eye's own loop: the pixels now, then a look or a
    // heartbeat when either is due. The heartbeat goes out before it is late:
    // by the next sample it would be. It also goes out at once when what the
    // node was last told about waiting is no longer so: a wait has begun, one
    // has ended with nothing to report, or it is counted from another moment.
    // And it goes out at every sample while a turn is out at the node.
    async watch() {
        const id = this.identityId;
        const due = Date.now() - this.lastPostAt > this.eye.heartbeatMs - this.config.sampleRate;
        const pixels = this.pixels();

        // Never a second look while one is out.
        const before = this.looked;     // what the eye had last looked at, should this look fail
        const posted = this.seq;        // the eye's last post before this sample
        if (this.sample(pixels, this.eye, !!this.inFlight) === 'look') {
            const snapshot = this.canvas.toDataURL('image/jpeg', 0.5);
            const began = this.began, took = this.took, epoch = this.epoch;
            // Until its picture call answers, the look is out, and the eye is still waiting.
            this.out = took;
            console.log(`🔍 Looking: ${began.reason}.`);
            const seen = await this.fly(this.perceive(id, snapshot, false, null, { takenAt: began.at, trigger: began.reason }));
            if (epoch !== this.epoch) return;
            this.out = null;
            if (seen === false) {
                console.warn("👁️ That look failed, so the eye hasn't looked. It tries again after a heartbeat.");
                this.forget(took, before);
            } else {
                this.failedAt = 0;
            }
            // A look with nothing to report posted nothing: while a turn is
            // out, this sample still says the line is open.
            if (this.unseenSince() !== this.toldSince || (this.expecting && this.seq === posted)) await this.post(id, { state: 'open' });
        } else if (due || this.expecting || this.unseenSince() !== this.toldSince) {
            await this.post(id, { state: 'open' });
        }
    },

    // Sleep: the eye stops, and says so. The node then knows the line is
    // closed rather than guessing at a silence. It closes the line it has
    // open, and a look still out posts nothing after this.
    async sleep(identityId = this.identityId) {
        clearInterval(this.heartbeat);
        this.heartbeat = null;
        const id = this.identityId || identityId;
        this.awake = false;
        this.epoch++;
        this.inFlight = null;
        if (this.stream) this.stream.getTracks().forEach(t => t.stop());
        this.held.clear();
        this.lastFrameData = null;
        this.looked = null;
        this.still = 0;
        this.failedAt = 0;
        this.seenAt = 0;
        this.out = null;
        this.toldSince = null;
        this.expecting = false;
        this.episode = null;
        this.waitSince = null;
        // Three seconds for the closing post, and then the eye is asleep
        // either way: the node will see the line go quiet.
        await this.post(id, { state: 'closed' }, 3000);
    },

    // Auth header — reads same key as api.js for consistency
    getHeaders() {
        const key = localStorage.getItem('mr_api_key') || 'dev-key';
        return { 'Content-Type': 'application/json', 'x-api-key': key };
    },

    // One look. A focus (a question) goes straight through as a measurement.
    // Any other look reports what the model said, against what the line held,
    // and posts when something arrived or left. The node answers with the
    // line as it holds it, and when that is what the eye holds, the eye
    // confirms. A picture call that fails, or a model that answers with
    // nothing, is no look at all: the line keeps what it held, and this
    // returns false, so the eye knows it hasn't looked. A look that outlives
    // a sleep or a rename belongs to a line that has closed, and posts nothing.
    async perceive(identityId, imageBase64, isHighRes = false, customPrompt = null, timing = {}) {
        // What the eye wants. The node words it for the model that answers.
        const wants = customPrompt ? { look: 'foveal', query: customPrompt } : { look: 'peripheral' };
        const shot = Date.now();     // when this look's picture was taken
        const takenAt = timing.takenAt || shot;
        // What called for the look. The eye's own sampler says: a change it saw
        // begin, its first look on waking, or a drift. A look the operator
        // asked for has no moment of its own.
        const trigger = timing.trigger || (isHighRes ? 'asked' : 'change');
        const epoch = this.epoch;
        let answered = false;       // has the node's picture call answered?

        try {
            let refused = false, digest = '', seenBy = null;
            try {
                const visionRes = await fetch('/api/vision', {
                    method: 'POST',
                    headers: this.getHeaders(),
                    body: JSON.stringify({
                        image: imageBase64.replace(/^data:image\/\w+;base64,/, ""),
                        ...wants,
                        // A focus on one word is a subject, and it goes as a field
                        // of its own: the node holds the query for it, so every
                        // tier asks the same fixed question whatever its wrapper.
                        ...(customPrompt && /^[a-z]+$/i.test(String(customPrompt).trim()) ? { subject: String(customPrompt).trim() } : {})
                    })
                });
                refused = !visionRes.ok;
                if (refused) console.warn(`👁️ The node's picture call was refused (${visionRes.status}).`);
                const json = await visionRes.json().catch(() => ({}));
                digest = json && json.digest != null ? json.digest : '';
                seenBy = (json && json.seenBy) || null;
                answered = !refused;
            } catch (visionErr) {
                console.error("Retina vision request failed:", visionErr);
                refused = true;
            }
            // Which entry on the sight line looked, carried with what it saw.
            const by = seenBy ? { seenBy } : {};
            if (epoch !== this.epoch) {
                console.log("👁️ The line closed while the eye was looking. Nothing posted.");
                return;
            }
            const ago = Date.now() - takenAt;
            // The model said what is there: the eye has seen its view, as it
            // was when the picture was taken. A focus answers a question, and
            // leaves what the line holds as it was.
            if (!customPrompt && !refused && String(digest || '').trim()) {
                this.seenAt = shot;
                this.out = null;
            }

            if (customPrompt) {
                // --- A MEASUREMENT IS NOT A DESCRIPTION ---
                // This previously string-formatted the query and the result
                // into one sentence: `Focus Result for "Count the fingers": 4`.
                // From that point nothing downstream could separate them, and
                // the model received what looked like a scene description
                // beginning mid-sentence. Given "4" it narrated a ring, a
                // glint, and metal — none of it in the data.
                //
                // A focus result is an ANSWER WITH A QUESTION ATTACHED. Send
                // both, as fields. The question is also the why.
                const posted = await this.post(identityId, {
                    // A question the node couldn't answer is an empty result.
                    state: 'open', kind: 'measurement', query: customPrompt, result: digest ?? '',
                    instrument: 'foveal retina', ...by,
                    // How stale was the frame? A measurement taken seconds
                    // after the question was asked may be a correct reading of
                    // a moment that had already passed.
                    askLagMs: timing.askLagMs ?? null,
                    why: customPrompt, ago,
                    // The node's question this answers, by its name, when it answers one.
                    ...(timing.answers ? { answers: timing.answers } : {})
                });
                // The page is told whether the focus brought anything back: a
                // result, and a node that took it.
                console.log("✨ Perception Integrated:", String(digest || '').substring(0, 40));
                return !!posted && !!String(digest ?? '').trim();
            } else if (refused) {
                console.warn("👁️ The look failed. The line keeps what it held.");
                return false;
            } else if (!String(digest || '').trim()) {
                console.warn("👁️ The model said nothing, so the eye has seen nothing. The line keeps what it held.");
                return false;
            } else {
                const events = this.attend(this.fieldsOf(digest));
                if (events.length) {
                    const reply = await this.post(identityId, { state: 'open', events, trigger, ago, ...by });
                    // The handshake: the node holds what the eye holds, and the eye says so.
                    if (epoch === this.epoch && this.agrees(reply)) await this.post(identityId, { state: 'open', confirm: reply.seq });
                    console.log("✨ Perception Integrated:", events.map(e => `${e.field} ${e.crossing}: ${e.value}`).join(' · ').substring(0, 120));
                } else {
                    console.log("👁️ The eye looked, and nothing arrived or left.");
                }
            }
        } catch (e) {
            console.error("Retina perception failed:", e);
            if (!answered) return false;
        }
    },

    // --- WHEN WAS THE SHUTTER ACTUALLY OPEN? ---
    // capture() is a drawImage from the live video element — microseconds.
    // The latency is upstream: the camera does not fire until the MODEL has
    // finished generating [FOCUS: "..."], which on a local 8B is seconds.
    //
    // Measured consequence: asked to count fingers held up, the foveal report
    // came back "a man sitting at his computer desk with his hands placed on
    // his chin" — a correct photograph of the moment AFTER the pose ended.
    //
    // markAsk() is called the instant the operator sends a message. The gap
    // between that and the exposure is the staleness, and it is the number
    // that decides what the fix should be.
    markAsk() {
        this._askedAt = Date.now();
        console.log("👁️ ask registered — shutter clock started");
    },

    async investigate(identityId, customPrompt = null) {
        // A focus answers a question, and goes straight through.
        if (customPrompt) return await this.expose(identityId, customPrompt);
        // A look with no question reports against what the line holds, as the
        // eye's own looks do. When one is already in flight, that is the look.
        if (this.inFlight) return await this.inFlight;
        // It is a look, so it does what the eye's own looks do. It marks the
        // view its picture shows, and takes what is in hand and the wait with
        // it: a view that moves on after the picture is waited for from when
        // it moved, and a change that begins from rest after it is a change.
        // With no wait to take, the look itself is one while it is out: until
        // it lands, the eye is waiting to see. If the look fails, the eye
        // forgets it looked, and is where it was.
        const pixels = this.pixels();
        const marked = ArrayBuffer.isView(pixels);
        const before = this.looked, epoch = this.epoch, now = Date.now();
        // Its picture is a sample too: when it shows a view the eye hasn't
        // looked at, the wait begins here.
        if (marked && this.waitSince === null && (!before || this.changeBetween(pixels, before) > this.config.deltaThreshold)) {
            this.waitSince = now;
        }
        const e = this.episode;
        const took = { episode: e, since: this.waitSince };
        if (marked) {
            this.looked = pixels;
            this.waitSince = null;
            this.out = { since: took.since === null ? now : took.since };
            this.episode = e && this.still < this.eye.ceiling ? { reason: 'change', at: e.at, told: true } : null;
        }
        const seen = await this.fly(this.expose(identityId, null));
        if (marked && epoch === this.epoch) {
            if (seen === false) {
                this.out = null;
                this.forget(took, before);
            }
            if (this.awake && this.unseenSince() !== this.toldSince) await this.post(identityId, { state: 'open' });
        }
        return seen;
    },

    // One exposure of the fovea, sent as a look or, with a question, as a
    // focus. `asked` names the node's question when the exposure answers one;
    // the operator's shutter clock is for the operator's own asks.
    async expose(identityId, customPrompt, asked = {}) {
        const t = Date.now();
        const lag = !asked.answers && this._askedAt ? t - this._askedAt : null;
        console.log(`🔍 Foveal investigation — shutter opens `
            + (lag === null ? '(no ask registered)' : `${lag}ms after the question was asked`));
        const mode = this.config.foveaMode || 'legacy';
        let highResImage;
        if (mode === 'match') {
            const d = this.config.foveaMatch;
            console.log(`🔍 fovea mode: MATCH (${d.width}x${d.height}, identical to peripheral)`);
            highResImage = await this.capture(d.width, d.height);
        } else if (mode === 'crop') {
            const d = this.config.foveaCrop;
            console.log(`🔍 fovea mode: CROP (${d.width}x${d.height}, ${d.zoom}x centre)`);
            highResImage = await this.captureCrop(d.width, d.height, d.zoom);
        } else {
            const d = this.config.highRes;
            console.log(`🔍 fovea mode: LEGACY (${d.width}x${d.height})`);
            highResImage = await this.capture(d.width, d.height);
        }
        console.log(`🔍 exposure complete in ${Date.now()-t}ms `
            + `(capture itself is near-instant; the lag above is the model deciding to look)`);
        return await this.perceive(identityId, highResImage, true, customPrompt, { askLagMs: lag, takenAt: t, answers: asked.answers });
    }
};
