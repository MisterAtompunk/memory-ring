/**
 * cochlea.js - The ear.
 *
 * The ear is a sense line, built the way the eye is (retina.js). The eye is
 * the model for any sense: a line says what it is and where it is, posts what
 * it holds, and the thalamus takes a change two lines at one place saw begin
 * at one moment as real. The two do not have to be the same sense. A voice
 * heard and a person seen at the desk at the same moment confirm each other.
 *
 * THE CHEAP CHECK. The ear reads the room's loudness every half second, and
 * sends nothing while nothing changes. A half second is a sound when the room
 * is louder than its own floor, about ten decibels over, for at least a tenth
 * of a second. A pause shorter than three seconds is part of the sound:
 * people stop between words and sentences. The floor follows the room: down
 * at once when it goes quiet, and up slowly, so a fan that comes on becomes
 * the room. Whether the room is sound or quiet carries a weight on the one
 * function, as the eye's stillness does, so a click that does not hold costs
 * nothing.
 *
 * LISTENING CLOSELY. When a sound starts and holds, the ear listens closely
 * once: the sound from when it began, up to five seconds, goes to the node's
 * hearing line (whisper.cpp from the .env, or an entry the operator put on the
 * line), and what it heard is the report, the way the eye reports what its
 * model sees. The report names the entry that heard it. With no words, or
 * nothing on the hearing line, or an entry that fails, the report is "a sound". When the sound stops and the quiet
 * holds, what the ear held has left. A sound that goes on is listened to again
 * once a heartbeat: its words may have changed.
 *
 * READINGS ONLY. The ear passes on what it heard, not the sound. The seconds
 * it listens to go to the node, which passes them to the hearing line and
 * keeps nothing: whisper.cpp writes them to a temporary file, reads them, and
 * deletes the file; a server entry hears them where it lives. The line
 * carries words.
 *
 * IT DOES NOT COUNT ITS OWN VOICE. While the ring's voice speaks its reply, and
 * while the operator holds to talk, the ear reports nothing. Otherwise the
 * ring hears its own replies, and spoken words arrive twice: once as a turn,
 * once as a sound. This is the efference copy, as in gait.js: what the body
 * does itself is set aside, and the senses report the world.
 *
 * THE MOMENT, BOUNDED AS THE EYE'S. A change has a moment when the room had
 * held for two of the eye's samples before it: a sound that starts after the
 * room was quiet that long, or a quiet that comes after a sound that went on
 * that long. Its moment is when it began, to a tenth of a second. The room's
 * rest is weighed on the eye's clock, with the eye's scale, so the ear claims
 * a moment, and with it a credit and the right to confirm another line, no
 * more often than the eye can. A change that comes sooner is heard and
 * reported all the same, with no moment, as the eye reports a motion. So is a
 * sound already there when the ear opens or its hush ends, and a listen on
 * the heartbeat: the thalamus counts none of them as evidence.
 *
 * THE HANDSHAKE, THE HEARTBEAT AND THE WAY DOWN are the eye's. Every post
 * names the line and carries what it holds. After a post that carried news,
 * the ear checks the node's answer against what it holds and confirms. It
 * sends a heartbeat once a minute, so its line reads open. What the entity
 * said to what this ear told it comes back down, for the page to show. A
 * closer look is an eye's to take, and the node never asks the ear for one.
 */

// --- THE FUNCTION ---
// One weight per item, at every scale. The same text sits in every home that
// holds a scale: retina.js, sensor.js, sensoryBus.js, memory.js,
// milestones.js, network.js, faculties.js and this file. Change one and
// change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

const cochlea = {
    stream: null,
    ctx: null,
    tap: null,              // what hands the ear the sound, a few hundredths of a second at a time
    sink: null,             // a silent end for the tap: a browser only runs what goes somewhere
    rate: 48000,

    // --- THE LINE ---
    line: 'cochlea',
    // The ear is where the eye on this page is: the same place, renamed with it.
    where: (() => { try { return localStorage.getItem('mr_eye_where') || 'desk'; } catch (_) { return 'desk'; } })(),
    // The senses' scale. These are the starting values; the node's own, from
    // its config.js, replace them when the ear opens.
    eye: { decay: 0.5, gain: 1, ceiling: 1.5, heartbeatMs: 60000 },
    ears: false,            // is there an entry on the node's hearing line?
    model: null,            // and which model, as the node names it
    entry: null,            // the entry a listen goes to first, as a memory names it
    heardBy: null,          // the entry that heard the last listen
    held: new Set(),        // what the line holds now: field + value, from the last listen
    still: 0,               // how steady the room is, sound or quiet, on the function, a half second at a time
    rest: 0,                // the same, on the eye's clock: has the room held for two of the eye's samples?
    restAt: 0,              // when the eye's clock last ticked
    movedSinceTick: false,  // has the room changed since it did?
    state: null,            // the last half second: 'sound' or 'quiet'
    heard: null,            // what the room was at the last close listen: 'sound' or 'quiet'
    episode: null,          // what the ear has in hand to listen to: why, when it began, and whether a listen has told of it
    waitSince: null,        // since when the ear has waited to listen. Null when it has heard what is there
    began: null,            // what the listen in hand goes out as: its trigger and its moment
    took: null,             // what the listen in hand was taken for, should it be set aside
    out: null,              // the same, while the listen is out
    heardAt: 0,             // when the ear last heard its room: its last listen
    toldSince: null,        // the wait the ear's last post told the node of
    expecting: false,       // is a turn out at the node? Its last answer said
    onSaid: null,           // the page's: called with what the entity said to this ear
    identityId: null,
    lastPostAt: 0,
    seq: 0,                 // each post's number: the node echoes it, and a confirmation names it
    awake: false,
    epoch: 0,               // moves on at every sleep and rename: a listen from before posts nothing
    inFlight: null,         // the listen in flight, if any: one at a time
    hushes: 0,              // how many things hush the ear now: the ring's voice speaking, the operator holding to talk
    hushedUntil: 0,         // and the room's echo after the last of them
    wasHushed: false,
    hushEndedAt: 0,
    floor: null,            // the room's quiet, as loudness
    lastLoudAt: 0,          // when the room was last loud: where a quiet begins
    chunks: [],             // the last few seconds of sound, so a close listen starts where the sound began
    win: null,              // the half second being read

    // CONFIGURATION
    config: {
        windowMs: 500,      // one reading of the room's loudness
        listenMs: 5000,     // the longest close listen, from when the sound began
        preRollMs: 300,     // and how much before that it keeps
        keepMs: 8000,       // how much sound the ear keeps in hand
        overFloor: 3.2,     // this many times louder than the floor is a sound: about ten decibels
        quietest: 0.008,    // and nothing quieter than this is
        loudChunks: 2,      // a sound is loud for two chunks of a half second, about a tenth of a second
        pauseMs: 3000,      // a quiet shorter than this is a pause in the sound, not its end
        hushTailMs: 400,    // the room's echo after the ring's voice stops
        expectingEveryMs: 8000,   // while a turn is out, how often the ear asks what came of it: the eye's pace
        eyeSampleMs: 8000,  // the eye's sample on this page (retina.js): the clock the room's rest is weighed on
        transcribeMs: 45000 // how long the hearing line may take
    },

    // What the hearing line said, as fields: the words as a voice saying
    // them, or a sound. Whisper writes what it hears that isn't words in brackets, like
    // [Music] or (door closes): with no words, that is what the sound was.
    fieldsOf(transcript) {
        const raw = String(transcript || '');
        const QUIET = /^(blank_audio|blank audio|silence|no speech|inaudible|pause)$/;
        const notes = [...raw.matchAll(/[[(]([^\])]*)[\])]/g)]
            .map(m => m[1].trim().toLowerCase()).filter(n => n && !QUIET.test(n));
        const words = raw.replace(/[[(][^\])]*[\])]/g, ' ').replace(/\s+/g, ' ').trim();
        const cut = s => (s.length > 140 ? `${s.slice(0, 139)}…` : s);
        if (words) return { what: `a voice saying "${cut(words.replace(/"/g, "'"))}"` };
        if (notes.length) return { what: `a sound: ${cut([...new Set(notes)].join(', '))}` };
        return { what: 'a sound' };
    },

    // A listen's report against what the line held: what's new arrived, and
    // what's gone left. The same as the eye's.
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

    // Does the node's answer hold what this ear holds?
    agrees(reply) {
        const report = reply && reply.line && reply.line.report;
        if (!report) return false;
        const theirs = new Set();
        for (const [field, values] of Object.entries(report.fields || {})) {
            for (const value of values) theirs.add(`${field}\u0000${value}`);
        }
        return theirs.size === this.held.size && [...this.held].every(key => theirs.has(key));
    },

    // --- THE CHEAP CHECK ---
    // How loud a chunk must be to be a sound, against the room's floor.
    threshold() {
        const c = this.config;
        return Math.max(this.floor === null ? c.quietest : this.floor * c.overFloor, c.quietest);
    },

    // A chunk of sound from the tap: kept a few seconds, and read into the
    // half second it falls in. A half second read through goes to watch().
    chunk(samples) {
        if (!this.awake || !samples || !samples.length) return;
        const now = Date.now();
        const at = now - Math.round(samples.length / this.rate * 1000);   // when this chunk began
        let sum = 0;
        for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
        const rms = Math.sqrt(sum / samples.length);
        this.chunks.push({ at, samples });
        while (this.chunks.length && this.chunks[0].at < now - this.config.keepMs) this.chunks.shift();
        if (!this.win) this.win = { start: at, loud: 0, firstLoudAt: null, lastLoudAt: null, min: Infinity };
        const w = this.win;
        if (rms > this.threshold()) {
            w.loud++;
            if (w.firstLoudAt === null) w.firstLoudAt = at;
            w.lastLoudAt = now;
        }
        w.min = Math.min(w.min, rms);
        if (now - w.start >= this.config.windowMs) {
            this.win = null;
            const hushed = this.hushed(now);
            const loud = w.loud >= this.config.loudChunks;
            // Not while the ear is hushed: the ring's voice is not the room. The floor
            // follows the room, down at once and up slowly.
            if (!hushed) {
                if (Number.isFinite(w.min)) {
                    if (this.floor === null || w.min < this.floor) this.floor = w.min;
                    else this.floor += (w.min - this.floor) * 0.02;
                }
                if (loud) this.lastLoudAt = w.lastLoudAt;
            }
            // A pause is part of the sound until it runs past pauseMs.
            const sound = !hushed && (loud || (this.lastLoudAt > 0 && now - this.lastLoudAt < this.config.pauseMs));
            // When the room changed: the first loud chunk of a sound, or the
            // last loud chunk before a quiet.
            const flipAt = sound ? (w.firstLoudAt || now) : this.lastLoudAt;
            this.watch(sound ? 'sound' : 'quiet', flipAt, now)
                .catch(e => console.error('The ear could not read the room:', e));
        }
    },

    // One half second, from the loudness alone. The answer is 'listen' or
    // null; the hearing line is never asked here. The eye's sample(), for a room that
    // is either sound or quiet:
    //   - a change the ear heard begin: the room had held for two of the
    //     eye's samples, and it changed. When is the moment it changed. It is
    //     kept while the room keeps changing, and dropped if the room settles
    //     back to the last listen;
    //   - what the room is when the ear opens, or when its hush ends;
    //   - a change with no moment: one a listen has already told of.
    // Each is listened to once the room has held. Everything else waits for
    // the heartbeat. A sound that goes on is listened to again once a
    // heartbeat, with no moment of its own.
    sample(st, flipAt, p = this.eye, busy = false, now = Date.now()) {
        const changed = this.state !== null && st !== this.state;
        // From rest only when the room had held for two of the eye's samples:
        // the ear's moments, and its credits, are bounded as the eye's are.
        this.tickRest(now, p);
        const rested = this.rest >= p.ceiling && !this.movedSinceTick;
        if (changed) this.movedSinceTick = true;
        this.state = st;
        let e = this.episode;
        if (changed) {
            if (rested && (!e || e.reason !== 'first frame')) e = { reason: 'change', at: flipAt || now };
            else if (!e || e.reason === 'drift') e = { reason: 'change', at: flipAt || now, told: true };
        }
        this.still = Math.min(weigh(this.still, 1, changed ? 0 : 1, p).w, p.ceiling);
        const settled = this.still >= p.ceiling;
        const differs = this.heard === null || st !== this.heard;
        if (settled && !differs) {
            this.episode = null;
            this.waitSince = null;
            // A sound that goes on: once a heartbeat, listen again.
            if (st === 'sound' && !busy && now - this.heardAt >= p.heartbeatMs) {
                this.took = { episode: null, since: null, heard: this.heard };
                this.began = { reason: 'heartbeat', at: now };
                return 'listen';
            }
            return null;
        }
        this.episode = e;
        if (!differs) return null;
        if (this.waitSince === null) this.waitSince = now;
        if (!e) e = this.episode = { reason: 'drift', at: now };
        const drift = e.reason === 'drift';
        const fresh = !drift && !e.told;
        const held = settled && !drift;
        const due = now - Math.max(fresh ? this.waitSince : 0, this.heardAt) >= p.heartbeatMs;
        if (!held && !due) return null;
        if (busy) return null;
        // The listen takes what is in hand and the wait with it.
        this.took = { episode: e, since: this.waitSince, heard: this.heard };
        this.heard = st;
        this.waitSince = null;
        this.began = fresh ? e : { reason: settled ? 'drift' : 'heartbeat', at: now };
        this.episode = settled ? null : { reason: 'change', at: e.at, told: true };
        return 'listen';
    },

    // The eye's clock: each whole sample of the eye ticks the room's rest on
    // the one function, used when the room held through it, as the eye's
    // stillness is. Two such samples running and the room is at rest.
    tickRest(now, p = this.eye) {
        if (!this.restAt) { this.restAt = now; return; }
        while (now - this.restAt >= this.config.eyeSampleMs) {
            this.rest = Math.min(weigh(this.rest, 1, this.movedSinceTick ? 0 : 1, p).w, p.ceiling);
            this.movedSinceTick = false;
            this.restAt += this.config.eyeSampleMs;
        }
    },
    restFrom(now) { this.rest = 0; this.restAt = now; this.movedSinceTick = false; },

    // A listen set aside, by a hush or a line that moved on, isn't a listen.
    // What it was taken for goes back as it was, unless a change the ear
    // heard begin meanwhile takes its place.
    forget(took) {
        this.heard = took.heard;
        if (took.since !== null) this.waitSince = took.since;
        const e = this.episode, was = took.episode;
        if (!was) return;
        if (was.reason !== 'first frame' && e && e.reason === 'change' && !e.told && e.at > was.at) return;
        this.episode = was;
    },

    // Since when the ear has had something to listen to and hasn't heard it.
    unheardSince() {
        const since = this.out ? this.out.since : this.waitSince;
        return since === null || since === undefined ? null : Math.max(since, this.heardAt);
    },

    // --- IT DOES NOT COUNT ITS OWN VOICE ---
    // The page hushes the ear while the ring's voice speaks and while the operator
    // holds to talk, and lets it go after. Two at once are counted.
    hush(on) {
        if (on) { this.hushes++; return; }
        this.hushes = Math.max(0, this.hushes - 1);
        if (!this.hushes) this.hushedUntil = Date.now() + this.config.hushTailMs;
    },
    hushed(now = Date.now()) { return this.hushes > 0 || now < this.hushedUntil; },
    // After a hush the ear did not hear what the room did, so what it is now
    // has no moment: it is heard as it is on waking. The sound kept from the
    // hush goes.
    afterHush(now) {
        this.hushEndedAt = now;
        this.chunks = this.chunks.filter(c => c.at >= now - this.config.windowMs);
        this.lastLoudAt = 0;
        this.state = null;
        this.still = 0;
        this.restFrom(now);
        this.episode = { reason: 'first frame', at: now };
    },

    // One half second of the ear's own loop: a listen, or a heartbeat when
    // either is due. While hushed it reports nothing.
    async watch(st, flipAt, now = Date.now()) {
        if (!this.awake) return;
        if (this.hushed(now)) { this.wasHushed = true; return; }
        if (this.wasHushed) { this.wasHushed = false; this.afterHush(now); }
        const id = this.identityId;
        const due = now - this.lastPostAt > this.eye.heartbeatMs - this.config.windowMs;
        const posted = this.seq;
        if (this.sample(st, flipAt, this.eye, !!this.inFlight, now) === 'listen') {
            const began = this.began, took = this.took, epoch = this.epoch;
            this.out = took;
            console.log(`👂 Listening: ${began.reason}.`);
            const got = await this.fly(this.listen(id, began, epoch));
            if (epoch !== this.epoch) return;
            this.out = null;
            if (got === 'set aside') {
                console.log('👂 The listen was set aside: the ear was hushed. What it was for waits.');
                this.forget(took);
            }
            if (this.unheardSince() !== this.toldSince || (this.expecting && this.seq === posted)) await this.post(id, { state: 'open' });
        } else if (due || (this.expecting && Date.now() - this.lastPostAt >= this.config.expectingEveryMs) || this.unheardSince() !== this.toldSince) {
            await this.post(id, { state: 'open' });
        }
    },

    // --- LISTENING CLOSELY ---
    // The sound from where the listen begins, gathered until it is long
    // enough or the room goes quiet, goes to the hearing line. A quiet needs
    // no hearing: what the ear held has left.
    async listen(identityId, began, epoch) {
        const c = this.config;
        let fields = {}, by = null;
        if (this.heard === 'sound' || (began.reason === 'heartbeat' && this.state === 'sound')) {
            const from = Math.max(began.at - c.preRollMs, this.hushEndedAt || 0);
            const until = from + c.listenMs;
            while (Date.now() < until && this.state === 'sound' && epoch === this.epoch) {
                if (this.hushed()) return 'set aside';
                await new Promise(r => setTimeout(r, 100));
            }
            if (epoch !== this.epoch) return null;
            if (this.hushed()) return 'set aside';
            const clip = this.clip(from, Math.min(Date.now(), until));
            const words = this.ears && clip.length ? await this.transcribe(clip) : null;
            if (epoch !== this.epoch) return null;
            fields = this.fieldsOf(words);
            // Words name the entry that heard them, as a look names the one that saw it.
            if (words !== null && /^a voice/.test(fields.what) && (this.heardBy || this.entry)) by = this.heardBy || this.entry;
        }
        this.heardAt = Date.now();
        const events = this.attend(fields);
        if (!events.length) {
            console.log('👂 The ear listened, and nothing arrived or left.');
            return true;
        }
        const reply = await this.post(identityId, {
            state: 'open', events, trigger: began.reason, ago: Math.max(0, Date.now() - began.at),
            ...(by ? { seenBy: by } : {})
        });
        // The handshake: the node holds what the ear holds, and the ear says so.
        if (epoch === this.epoch && this.agrees(reply)) await this.post(identityId, { state: 'open', confirm: reply.seq });
        console.log('✨ Heard:', events.map(e => `${e.field} ${e.crossing}: ${e.value}`).join(' · ').substring(0, 120));
        return true;
    },

    // The sound kept in hand between two moments, as one run of samples.
    clip(from, until) {
        const parts = this.chunks.filter(x => x.at >= from - 50 && x.at < until);
        const n = parts.reduce((k, x) => k + x.samples.length, 0);
        const out = new Float32Array(n);
        let i = 0;
        for (const x of parts) { out.set(x.samples, i); i += x.samples.length; }
        return out;
    },

    // What the hearing line hears in it: the words, or null when it can't be
    // asked or doesn't answer. Sixteen thousand samples a second, as a WAV,
    // the same way the chat page's voice input sends it.
    async transcribe(samples) {
        const wav = this.wav(this.resample(samples, this.rate, 16000), 16000);
        let b = '';
        const bytes = new Uint8Array(wav);
        for (let i = 0; i < bytes.length; i += 0x8000) b += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        const got = await this.within(this.config.transcribeMs, async how => {
            try {
                const res = await fetch('/api/transcribe', Object.assign(
                    { method: 'POST', headers: this.getHeaders(), body: JSON.stringify({ audio: btoa(b) }) }, how));
                if (res.status === 501) { this.ears = false; return null; }
                if (!res.ok) { console.warn(`👂 The hearing line didn't answer (${res.status}): the ear reports a sound.`); return null; }
                const json = await res.json().catch(() => ({}));
                if (typeof json.heardBy === 'string' && json.heardBy) this.heardBy = json.heardBy;
                return typeof json.transcript === 'string' ? json.transcript : null;
            } catch (e) {
                console.warn('👂 The hearing line could not be reached: the ear reports a sound.', e);
                return null;
            }
        });
        return got === undefined ? null : got;
    },
    resample(buffer, fromRate, toRate) {
        if (fromRate === toRate) return buffer;
        const ratio = fromRate / toRate;
        const out = new Float32Array(Math.round(buffer.length / ratio));
        for (let i = 0; i < out.length; i++) {
            const idx = i * ratio, lo = Math.floor(idx), hi = Math.min(lo + 1, buffer.length - 1), frac = idx - lo;
            out[i] = buffer[lo] * (1 - frac) + buffer[hi] * frac;
        }
        return out;
    },
    wav(samples, rate) {
        const buffer = new ArrayBuffer(44 + samples.length * 2);
        const v = new DataView(buffer);
        const put = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
        put(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); put(8, 'WAVE'); put(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
        put(36, 'data'); v.setUint32(40, samples.length * 2, true);
        for (let i = 0; i < samples.length; i++) {
            const s = Math.max(-1, Math.min(1, samples[i]));
            v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }
        return buffer;
    },

    // --- THE LINE, AS THE EYE KEEPS ITS OWN ---

    // The ear's line changes: another place, or another ring.
    async move(identityId, where) {
        const old = { id: this.identityId, where: this.where };
        this.epoch++;
        this.inFlight = null;
        this.identityId = identityId;
        this.where = where;
        this.held.clear();
        this.still = 0;
        this.restFrom(Date.now());
        this.state = null;
        this.heard = null;
        this.heardAt = 0;
        this.out = null;
        this.toldSince = null;
        this.expecting = false;
        this.waitSince = Date.now();
        this.episode = { reason: 'first frame', at: this.waitSince };
        if (!this.awake) return;
        if (old.id) await this.post(old.id, { state: 'closed', where: old.where }, 3000);
        if (identityId) await this.post(identityId, { state: 'open' }, 3000);
    },
    async rename(where) {
        const place = String(where || '').trim().toLowerCase();
        if (!place || place === this.where) return this.where;
        await this.move(this.identityId, place);
        return this.where;
    },
    async attach(identityId) {
        if (identityId && identityId !== this.identityId) await this.move(identityId, this.where);
    },

    // Every post names its line and carries what it holds, as the eye's do.
    async post(identityId, body, limitMs) {
        if (!identityId) return null;
        const since = this.awake ? this.unheardSince() : null;
        const waiting = since === null ? {} : { waiting: Math.max(0, Date.now() - since) };
        const full = Object.assign({ line: this.line, sense: 'audio', where: this.where, how: 'measured',
                                     heartbeatMs: this.eye.heartbeatMs, sampleMs: this.config.windowMs,
                                     seq: ++this.seq, holds: this.holding() }, waiting, body);
        const send = async (how = {}) => {
            try {
                const res = await fetch(`/api/sensory/${identityId}`, Object.assign(
                    { method: 'POST', headers: this.getHeaders(), body: JSON.stringify(full) }, how));
                if (!res.ok) {
                    console.warn(`👂 The node refused the ear's post (${res.status}).`);
                    return null;
                }
                this.lastPostAt = Date.now();
                this.toldSince = full.state !== 'closed' ? since : null;
                const reply = await res.json();
                if (full.state !== 'closed') this.down(identityId, reply);
                return reply;
            } catch (e) {
                console.error('The ear could not reach the node:', e);
                return null;
            }
        };
        return limitMs ? this.within(limitMs, send) : send();
    },

    // THE WAY DOWN. Whether a turn is out, and what the entity said to what
    // this ear told it. A question for an eye never comes here.
    down(identityId, reply) {
        if (!reply || typeof reply !== 'object' || !this.awake || identityId !== this.identityId) return;
        this.expecting = reply.thinking === true;
        for (const s of Array.isArray(reply.said) ? reply.said : []) {
            const text = s && typeof s.text === 'string' ? s.text.trim() : '';
            if (!text) continue;
            console.log('🗣️ The entity speaks to what this ear told it.');
            if (typeof this.onSaid === 'function') { try { this.onSaid(text); } catch (e) { console.error('The page could not show it:', e); } }
        }
        if (reply.ask) console.warn('👂 The node asked the ear to look. An ear can\'t; the eye takes those.');
    },

    async within(limitMs, ask) {
        const stop = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timer = null;
        const late = new Promise(resolve => { timer = setTimeout(() => { if (stop) stop.abort(); resolve(null); }, limitMs); });
        try { return await Promise.race([ask(stop ? { signal: stop.signal } : {}), late]); } finally { clearTimeout(timer); }
    },

    async fly(listen) {
        this.inFlight = listen;
        try { return await listen; } finally { if (this.inFlight === listen) this.inFlight = null; }
    },

    // Whether the node's hearing line has an entry, which, and the senses' scale.
    async detectEars() {
        try {
            const got = await this.within(3000, async how => {
                const res = await fetch('/api/config/ears', Object.assign({ headers: this.getHeaders() }, how));
                return res.json();
            });
            if (!got) throw new Error('the node did not answer');
            this.ears = !!got.available;
            this.model = got.model || null;
            // A node from before Dec 9 names the model alone, and it was whisper's.
            this.entry = got.entry || (got.model ? `whisper·${got.model}` : null);
            if (got.eye && typeof got.eye === 'object') this.eye = Object.assign({}, this.eye, got.eye);
        } catch (e) {
            console.warn("⚠️ The node didn't say whether its hearing line has an entry. The ear opens on its starting values, and reports a sound as a sound.");
        }
    },

    // The tap: the sound, a chunk at a time, from an audio worklet where the
    // browser has one, and from the older script processor where it doesn't.
    async openTap(source) {
        if (this.ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
            try {
                const code = `class MrCochleaTap extends AudioWorkletProcessor {
                    constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
                    process(inputs) {
                        const ch = inputs[0] && inputs[0][0];
                        if (ch) for (let i = 0; i < ch.length; i++) {
                            this.buf[this.n++] = ch[i];
                            if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
                        }
                        return true;
                    }
                }
                registerProcessor('mr-cochlea-tap', MrCochleaTap);`;
                const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
                await this.ctx.audioWorklet.addModule(url);
                URL.revokeObjectURL(url);
                const node = new AudioWorkletNode(this.ctx, 'mr-cochlea-tap');
                node.port.onmessage = e => this.chunk(e.data);
                source.connect(node);
                node.connect(this.sink);
                return node;
            } catch (e) {
                console.warn('👂 No audio worklet here; the ear uses the script processor.', e);
            }
        }
        const node = this.ctx.createScriptProcessor(2048, 1, 1);
        node.onaudioprocess = e => this.chunk(e.inputBuffer.getChannelData(0).slice(0));
        source.connect(node);
        node.connect(this.sink);
        return node;
    },

    async init() {
        try {
            await this.detectEars();
            // Echo cancellation helps keep the ring's voice out; the hush does the rest.
            // Nothing else shapes the room's loudness before the ear reads it.
            this.stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
            });
            const AC = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AC();
            if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
            this.rate = this.ctx.sampleRate;
            const source = this.ctx.createMediaStreamSource(this.stream);
            this.sink = this.ctx.createGain();
            this.sink.gain.value = 0;
            this.sink.connect(this.ctx.destination);
            this.tap = await this.openTap(source);
            console.log(`👂 Cochlea online, at ${this.rate} Hz. ${this.ears ? `${this.entry || this.model} listens closely.` : 'Nothing on the hearing line: a sound is reported as a sound.'}`);
            return true;
        } catch (err) {
            console.error('Cochlea failed to open the ear:', err);
            this.close();
            return false;
        }
    },

    close() {
        try { if (this.tap) this.tap.disconnect(); } catch (_) { /* gone already */ }
        if (this.tap && this.tap.port) this.tap.port.onmessage = null;
        if (this.tap && 'onaudioprocess' in this.tap) this.tap.onaudioprocess = null;
        if (this.stream) this.stream.getTracks().forEach(t => t.stop());
        if (this.ctx) this.ctx.close().catch(() => {});
        this.tap = null; this.sink = null; this.stream = null; this.ctx = null;
    },

    // Wake: the line opens, and the ear starts reading the room. Its clock is
    // the sound itself: each half second read through is one sample.
    async start(identityId) {
        console.log('👂 Hearing engaged.');
        this.identityId = identityId;
        this.awake = true;
        this.epoch++;
        this.inFlight = null;
        this.held.clear();
        this.still = 0;
        this.restFrom(Date.now());
        this.state = null;
        this.heard = null;
        this.heardAt = 0;
        this.out = null;
        this.toldSince = null;
        this.expecting = false;
        this.chunks = [];
        this.win = null;
        this.floor = null;
        this.lastLoudAt = 0;
        this.hushEndedAt = 0;
        this.wasHushed = false;
        this.waitSince = Date.now();
        this.episode = { reason: 'first frame', at: this.waitSince };
        await this.post(identityId, { state: 'open' }, 3000);
    },

    // Sleep: the ear stops, and says so, so the node knows the line closed.
    async sleep(identityId = this.identityId) {
        const id = this.identityId || identityId;
        this.awake = false;
        this.epoch++;
        this.inFlight = null;
        this.close();
        this.held.clear();
        this.chunks = [];
        this.win = null;
        this.still = 0;
        this.state = null;
        this.heard = null;
        this.out = null;
        this.toldSince = null;
        this.expecting = false;
        this.episode = null;
        this.waitSince = null;
        await this.post(id, { state: 'closed' }, 3000);
    },

    // Auth header: the same key as api.js and retina.js.
    getHeaders() {
        const key = localStorage.getItem('mr_api_key') || 'dev-key';
        return { 'Content-Type': 'application/json', 'x-api-key': key };
    }
};
