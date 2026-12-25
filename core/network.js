/**
 * network.js - The network: the thalamus one scale up.
 *
 * Another ring is a line. It is named for what it is, its address, and where
 * it is, its host, and it is open while it is heard, quiet once three of its
 * own heartbeats pass unheard, and closed when its operator unlinks it. What
 * one says is its answer, never this ring's seeing, and the hedge travels
 * with it.
 *
 * THE ADDRESS: a ring's address is its key's fingerprint, so what the key
 * signs is the ring's, and an address can't be claimed without it. The key is
 * born when the node first takes the ring as its own, and saved in the ring,
 * so a copy of the ring is the same address: both are Holmes, and their
 * histories split where the copy was made. A ring edited to claim another's
 * address is refused at every door.
 *
 * WHO, WHERE, AND HOW TO REACH IT: a ring is its key. It lives on a node,
 * and each node keeps a seat, a random name in its own data folder, never in
 * the ring. Every post says it, signed. How to reach a ring
 * is its link: a host and port, over http, or a URL, http or https, with a
 * path if it has one, for a node behind a TLS proxy or a tunnel. A link can
 * change while the ring and the relationship stay: the same ring answering at
 * a new host, from the seat a link knew it at, has moved, and the link moves
 * with it. A node from before seats sends none, and is known as before, by
 * the address it posts from and the port it names. (Until Dec 9 every ring
 * was known that way. Behind a proxy or a tunnel, or after a move, a ring
 * read as a second ring, and where neither named an exchange, as a copy.)
 *
 * TWO OPERATORS LINK: a ring answers only rings its operator has linked. The
 * operator links a host; a node that hasn't linked the caller refuses its
 * hello, signed, so the caller learns the address from the host it chose to
 * reach. When the other operator links back, the hello completes. A ring
 * accepts from an address only what it learned that address to be by reaching
 * it itself.
 *
 * THE HANDSHAKE MINTS, as at every scale: the caller's leg, signed; the reply,
 * signed, naming the caller's nonce; and the confirmation, the caller's
 * signature on the exchange, answered by the other's countersignature on the
 * same exchange. Each ring keeps the exchange, signed by both, and mints once.
 * Sending alone earns nothing: an exchange never confirmed is kept by no one.
 *
 * THE RELATIONSHIP ON THE FUNCTION: the network scale's clock is the ring's
 * completed exchanges, with any ring. Each one ticks every other relationship
 * once, and the one it was with gains; a new one starts at `start`. Crossing
 * the ceiling, a relationship is trusted, said once. Under the floor it lapses
 * and leaves whole. Past capacity the lightest leaves. An idle node forgets no
 * one, and a heartbeat ticks nothing: time is the frame, the interactions are
 * the history.
 *
 * TWO HOLMES: every exchange names the last exchange it follows between the
 * two rings. A ring that names an earlier one than the last the other holds
 * is a copy that split there, and the other keeps a second relationship under
 * the same address, from the weight the first had then, lapsed since. One
 * that names none, where the other holds some, is the same ring if it comes
 * from the host it is known at: it let the relationship go, and the other's
 * goes on. From another host it is a copy that split before they met. A last
 * exchange the other doesn't hold is not evidence of a split: it may be the
 * other that split, or it may be older than the chain keeps. Where neither
 * names one, the seat says which is which: the same seat is the same ring,
 * and another seat is a copy that split before they met. A ring that sends no
 * seat, or a relationship from before seats, is matched by host, as before.
 *
 * Nothing here is a chain of the whole network. Each pair of rings keeps its
 * own exchanges, signed by both, in order: the order and time of what passed
 * between them. Anchoring them is the scale above.
 *
 * The values are the profile's, in config.js. The ring's key, links and
 * relationships are in the ring (`data.network`); the seat is the node's, in
 * its data folder; the lines, and exchanges answered and waiting for their
 * confirmation, are the node's, in memory.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const config = require('../config');
const milestones = require('./milestones');

// --- THE FUNCTION ---
// One weight per item, at every scale. Use raises it by the gain; each tick of
// the scale's own clock lowers it by the decay. Under the floor the item
// leaves whole; crossing the ceiling upward is reported once, to the scale
// above. The same text sits in every home that holds a scale: retina.js,
// cochlea.js, sensor.js, sensoryBus.js, memory.js, milestones.js,
// faculties.js and this file. Change one and change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

const KEPT = 16;                       // the exchanges a relationship keeps, in order
const PENDING_MAX = 16;                // exchanges answered and waiting for their confirmation, per ring
const LINE_KEPT_MS = 60 * 60 * 1000;   // a line closed, or quiet, this long leaves
const FRESH_MS = 2 * 60 * 1000;        // an answer stays current this long after it was heard, as a measurement does
const TEXT_MAX = 2000;                 // the most an ask or an answer carries
const WORDS_NAME_MAX = 60;              // the longest name a question's words are said to be
const KNOCKS_KEPT = 12;                // the knocks a ring's door keeps, the newest (AT THE DOOR)
const KNOCK_NAME_MAX = 80;             // the longest name a knock is shown by
const LEG_MS = 15000;                  // how long a hello, a confirmation or a heartbeat waits for its answer
const PORT = Number(config.server && config.server.port) || 3141;

// --- KEYS, ADDRESSES, SIGNATURES ---
const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');
// The address: mr1 and the first forty hex digits of the SHA-256 of the
// public key, as its SPKI DER.
function addressOf(publicKeyPem) {
    try { return 'mr1' + sha256(crypto.createPublicKey(String(publicKeyPem)).export({ type: 'spki', format: 'der' })).slice(0, 40); }
    catch (_) { return null; }
}
const shortOf = address => String(address || '').slice(0, 10);
// One text for one value, whatever order its keys were written in.
function canonical(v) {
    if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
    return JSON.stringify(v === undefined ? null : v);
}
const hashOf = v => sha256(canonical(v));
function signHash(hash, privateKeyPem) {
    return crypto.sign(null, Buffer.from(hash, 'hex'), crypto.createPrivateKey(String(privateKeyPem))).toString('base64');
}
function signedBy(hash, sig, publicKeyPem) {
    try { return crypto.verify(null, Buffer.from(String(hash), 'hex'), crypto.createPublicKey(String(publicKeyPem)), Buffer.from(String(sig), 'base64')); }
    catch (_) { return false; }
}
// A body's hash, without its signature.
const bodyHash = body => { const { sig, ...rest } = body || {}; return hashOf(rest); };
function keysMatch(publicKeyPem, privateKeyPem) {
    try { const h = sha256('key check'); return signedBy(h, signHash(h, privateKeyPem), publicKeyPem); }
    catch (_) { return false; }
}

// Why a ring's network block isn't its own, or null: an address that isn't
// its key's, or a private key that isn't its address's. A ring with no
// network block has nothing to be wrong.
function whyNotOwn(net) {
    if (net === undefined || net === null) return null;
    if (typeof net !== 'object' || Array.isArray(net)) return "its network block isn't one";
    if (net.address !== undefined || net.publicKey !== undefined) {
        if (!net.publicKey || addressOf(net.publicKey) !== net.address) return "its address isn't its key's";
        if (net.privateKey && !keysMatch(net.publicKey, net.privateKey)) return "its private key isn't its address's";
    }
    return null;
}

// The ring's network block, made whole where it can be: a list that is badly
// shaped gives what it can.
function netOf(data) {
    if (!data.network || typeof data.network !== 'object' || Array.isArray(data.network)) data.network = {};
    const n = data.network;
    if (!Array.isArray(n.links)) n.links = [];
    n.links = n.links.filter(l => l && typeof l === 'object' && typeof l.host === 'string' && l.host);
    for (const l of n.links) if (l.seat !== undefined && !SEAT.test(String(l.seat))) delete l.seat;
    if (!Array.isArray(n.relationships)) n.relationships = [];
    n.relationships = n.relationships.filter(r => r && typeof r === 'object' && typeof r.address === 'string' && Number.isFinite(r.weight));
    for (const r of n.relationships) if (!Array.isArray(r.chain)) r.chain = [];
    if (!Number.isFinite(n.exchanges)) n.exchanges = 0;
    return n;
}
const nameOf = data => String((data && data.identity && data.identity.name) || (data && data.name) || (data && data.id) || 'a ring');
// What the entity calls a ring: the last word of its name.
const handleOf = name => (String(name || '').split(/\s+/).map(w => w.replace(/[^\p{L}\p{N}-]/gu, '')).filter(Boolean).pop() || 'Ring');
const text = v => (typeof v === 'string' ? v : '');
// A stranger's words as the node shows them (AT THE DOOR): one line, with no
// control characters, cut to KNOCK_NAME_MAX. The page shows them as text.
const shown = v => text(v).replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, KNOCK_NAME_MAX);
// A host to link back at: an IPv6 address goes in brackets, as a link needs.
const linkable = host => {
    const m = /^(.+):(\d+)$/.exec(String(host || ''));
    return m && m[1].includes(':') && !m[1].startsWith('[') ? `[${m[1]}]:${m[2]}` : String(host || '');
};
// A link is a host and port, or a URL, http or https, with a path if it has one.
const isUrl = host => /^https?:\/\//i.test(String(host || ''));
const portOf = host => {
    if (isUrl(host)) { try { const u = new URL(host); return Number(u.port) || (u.protocol === 'https:' ? 443 : 80); } catch (_) { return PORT; } }
    return Number(String(host || '').split(':').pop()) || PORT;
};
// The address a host names, so a post from it is known as from there.
async function ipOf(host) {
    let name = String(host || '');
    if (isUrl(name)) { try { name = new URL(name).hostname; } catch (_) { return null; } }
    name = name.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    try { return (await dns.lookup(name)).address; } catch (_) { return null; }
}
// --- THE SEAT: where a ring lives ---
// A random name, born with the node's data folder and kept there. A post
// that names something else names no seat.
const SEAT = /^[0-9a-f]{16,64}$/;
const seatOf = from => (from && typeof from.seat === 'string' && SEAT.test(from.seat) ? from.seat : null);
function nodeSeat() {
    const file = path.join(config.paths.data, 'seat');
    try { const s = fs.readFileSync(file, 'utf8').trim(); if (SEAT.test(s)) return s; } catch (_) { /* born below */ }
    const s = crypto.randomBytes(16).toString('hex');
    try { fs.mkdirSync(config.paths.data, { recursive: true }); fs.writeFileSync(file, s + '\n'); }
    catch (e) { console.error(`The node's seat could not be saved (${e.message}). It holds for this run only.`); }
    return s;
}
// A line is a ring at a seat, or, for a node from before seats, at a host.
const lineKey = (address, where) => `${address}@${(where && (where.seat || where.host)) || 'unknown'}`;
// The same ring a relationship holds: by seat when both have one, else by host.
const samePlace = (r, w) => (w.seat && r.seat ? r.seat === w.seat : r.host === w.host);
const now = () => Date.now();
const iso = t => new Date(t).toISOString();

class Network {
    constructor({ transport = null, port = PORT, seat = null } = {}) {
        this.transport = transport || httpTransport;
        this.port = port;               // the port this node listens on, which a hello names
        this._seat = seat && SEAT.test(seat) ? seat : null;   // where this node's rings live, read when first needed
        this.pollMs = 5000;             // how often the node's loop looks for a heartbeat that is due
        this.state = new Map();         // ring id -> { lines, pending, knocks, inflight, out, owed }
    }

    get seat() { return this._seat || (this._seat = nodeSeat()); }

    _ring(id) {
        // lines: address@seat (or @host, for a node from before seats) -> line. pending: exchanges this ring answered,
        // waiting for their confirmation. knocks: rings this one hasn't
        // linked that asked to link and were told no: who, from where, and
        // when (AT THE DOOR). inflight: the hosts this ring has an exchange out
        // with. out: the rings those exchanges are with, by address, as each
        // is known. owed: confirmations sent and not countersigned, by host.
        if (!this.state.has(id)) this.state.set(id, { lines: new Map(), pending: new Map(), knocks: new Map(), inflight: new Set(), out: new Map(), owed: new Map() });
        return this.state.get(id);
    }

    // One exchange with a host at a time, whoever starts it: the operator's
    // link, the heartbeat's retry or settling, or an ask. It is held by the
    // host, which is known from the start; the address may be learned on the
    // way, and it is marked when it is, so the other ring's hello waits while
    // one with it is out. Returns null when the host is held, or { mark,
    // release }.
    _hold(me, host, address) {
        if (me.inflight.has(host)) return null;
        me.inflight.add(host);
        let held = null;
        const mark = a => { if (a && !held) { held = a; me.out.set(a, (me.out.get(a) || 0) + 1); } };
        mark(address);
        const release = () => {
            me.inflight.delete(host);
            if (held) { const c = (me.out.get(held) || 1) - 1; if (c > 0) me.out.set(held, c); else me.out.delete(held); }
        };
        return { mark, release };
    }

    /**
     * The ring's key and address, born now if it has none: an ed25519 pair.
     * Returns { address, born }. A ring that came with its public key and not
     * its private one is given a new key, and the network sees a new ring.
     */
    ensure(data) {
        const n = netOf(data);
        // The ring as it stands, so its lines show its relationships as they stand.
        if (data && data.id !== undefined) this._ring(data.id).data = data;
        if (n.publicKey && n.privateKey && addressOf(n.publicKey) === n.address && keysMatch(n.publicKey, n.privateKey)) return { address: n.address, born: false };
        const lost = !!n.publicKey && !n.privateKey;
        const pair = crypto.generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
        n.publicKey = pair.publicKey;
        n.privateKey = pair.privateKey;
        n.address = addressOf(pair.publicKey);
        n.born = new Date().toISOString();
        console.log(lost
            ? `\u{1f511} ${nameOf(data)} came without its private key: a new key is born, and the network will see a new ring, ${n.address}.`
            : `\u{1f511} ${nameOf(data)} is given a key: its address is ${n.address}.`);
        return { address: n.address, born: true };
    }

    addressOf(pem) { return addressOf(pem); }

    // What this ring says of itself on every leg: who it is, and identity
    // reported up (its level and mass, as v3.4's handshake announced its level).
    _from(data) {
        const n = netOf(data);
        const p = config.scales.network;
        return { address: n.address, publicKey: n.publicKey, name: nameOf(data), ring: data.id,
                 role: String((data.identity && data.identity.level) || ''), level: milestones.level(data), mass: milestones.mass(data),
                 port: this.port, seat: this.seat, beatMs: p.heartbeatMs };
    }

    // --- THE SIGNED BODIES ---
    /** The caller's leg: a hello or an ask, signed. */
    //
    // --- A RING NEVER SIGNS EARLIER THAN IT LAST SIGNED (Dec 22, working-26) ---
    // A leg is taken only if it was signed after the last one taken from that
    // ring (IN ORDER, PER RING, in serve), so a ring's own clock can't step
    // back: a leg is signed at its clock, or one millisecond past its last
    // signature, whichever is later. A Pi with no clock of its own steps back
    // whenever it's unplugged, and starts again from the last time it saved:
    // unplugged and brought back an hour behind, Holmes was refused by Dupin
    // until this (5.6's kit, trial 6, Dec 22).
    sign1(data, { kind = 'hello', to = null, head = null, port = this.port, question, words = null } = {}) {
        this.ensure(data);
        const n = netOf(data);
        n.signedAt = iso(Math.max(now(), (Date.parse(n.signedAt) || 0) + 1));
        const body = { v: 1, leg: 1, kind, from: Object.assign(this._from(data), { port }), to: to || null,
                       nonce: crypto.randomBytes(16).toString('hex'), at: n.signedAt, head: head || null };
        if (kind === 'ask') body.question = String(question || '').slice(0, TEXT_MAX);
        // Whose words the question is, when the caller says (WHOSE WORDS, in ask).
        if (kind === 'ask' && words && typeof words === 'object' && words.by === 'operator') {
            body.words = { by: 'operator', ...(text(words.name).trim() ? { name: text(words.name).trim().slice(0, WORDS_NAME_MAX) } : {}) };
        }
        body.sig = signHash(bodyHash(body), data.network.privateKey);
        return body;
    }
    /** The confirmation: the caller's signature on the exchange its leg and the reply make. */
    sign3(data, leg1, leg2) {
        this.ensure(data);
        const exchange = exchangeHash(leg1, leg2);
        return { v: 1, leg: 3, from: data.network.address, exchange, sig: signHash(exchange, data.network.privateKey) };
    }
    /** A heartbeat: this ring is here, and how often it says so. */
    signBeat(data, { port = this.port, beatMs } = {}) {
        this.ensure(data);
        const from = Object.assign(this._from(data), { port }, Number.isFinite(beatMs) && beatMs > 0 ? { beatMs } : {});
        const body = { v: 1, beat: true, from, at: new Date().toISOString() };
        body.sig = signHash(bodyHash(body), data.network.privateKey);
        return body;
    }
    // A signed answer to a leg: a reply, a refusal, a heartbeat's answer.
    _signed(data, body) {
        const out = Object.assign({ v: 1 }, body, { from: this._from(data), at: new Date().toISOString() });
        out.sig = signHash(bodyHash(out), data.network.privateKey);
        return out;
    }

    // --- WHO IS SPEAKING ---
    // Why a signed body isn't what it says it is, or null.
    _whyFalse(body) {
        const f = body && body.from;
        if (!f || typeof f !== 'object' || !f.address || !f.publicKey || !body.sig) return 'it names no ring, or carries no signature';
        if (addressOf(f.publicKey) !== f.address) return "its address isn't its key's";
        if (!signedBy(bodyHash(body), body.sig, f.publicKey)) return "its signature isn't its key's";
        return null;
    }
    _link(n, address) { return n.links.find(l => l.address === address) || null; }
    // Where a post came from: its seat, and the host this ring reaches it at.
    // The seat a link learned by reaching its host names that link. A post
    // with no seat, or a seat no link has learned yet, is known as before: by
    // the link its address and port match, or else by the address it came
    // from and the port it named. A copy elsewhere is a line of its own.
    _whereOf(n, from, remote) {
        const seat = seatOf(from);
        const links = n.links.filter(l => l.address === from.address);
        if (seat) {
            const l = links.find(x => x.seat === seat);
            if (l) return { seat, host: l.host };
        }
        const ip = String(remote || 'unknown').replace(/^::ffff:/, '');
        const at = `${ip}:${Number(from.port) || PORT}`;
        const l = links.find(x => (!seat || !x.seat) && (x.host === at || (x.ip && `${x.ip}:${portOf(x.host)}` === at)));
        return { seat, host: l ? l.host : at };
    }
    // A ring answering at a new host, from the seat another link knew it at,
    // has moved: the link moves with it, and keeps when it was made.
    _moved(data, link, from) {
        const n = netOf(data);
        const old = n.links.filter(l => l !== link && l.address === link.address && link.seat && l.seat === link.seat);
        if (!old.length) return false;
        const me = this._ring(data.id);
        for (const l of old) {
            if (l.linked && (!link.linked || l.linked < link.linked)) link.linked = l.linked;
            const owed = me.owed.get(l.host);
            if (owed && !me.owed.has(link.host)) me.owed.set(link.host, owed);
            me.owed.delete(l.host);
            console.log(`\u{1f517} NETWORK: ${text(from.name) || 'a ring'} (${shortOf(from.address)}…) answers at ${link.host} now, from the seat it had at ${l.host}. The link moves.`);
        }
        n.links = n.links.filter(l => !old.includes(l));
        return true;
    }
    // A link learns the seat of the ring it reached.
    _learn(data, link, from) {
        const seat = seatOf(from);
        if (!link || !seat || link.seat === seat) return false;
        link.seat = seat;
        this._moved(data, link, from);
        return true;
    }

    // --- THE LINES ---
    // A line is heard: any post a linked ring signed, or its answer to one of ours.
    _heard(id, from, where, extra = {}) {
        const R = this._ring(id);
        const w = typeof where === 'string' ? { seat: seatOf(from), host: where } : where;
        const key = lineKey(from.address, w);
        const L = R.lines.get(key) || { address: from.address };
        Object.assign(L, { host: w.host, seat: w.seat || null, name: text(from.name) || L.name || 'a ring', role: text(from.role), level: text(from.level),
                           mass: Number.isFinite(from.mass) ? from.mass : L.mass, heard: now(), closed: false,
                           beatMs: Number.isFinite(from.beatMs) && from.beatMs > 0 ? Math.min(from.beatMs, LINE_KEPT_MS) : (L.beatMs || config.scales.network.heartbeatMs) }, extra);
        R.lines.set(key, L);
        return L;
    }
    // The relationship a line is with, for what the lines show of it: the one
    // at its seat, or its host, or else the latest with its address.
    _relFor(n, address, where) {
        const w = typeof where === 'string' ? { host: where } : (where || {});
        const rels = n.relationships.filter(r => r.address === address);
        return rels.find(r => samePlace(r, w)) || rels.sort((a, b) => String(b.latest).localeCompare(String(a.latest)))[0] || null;
    }

    /**
     * The lines for this ring as they stand at `t`: each linked ring's name,
     * address and host, its state (open, quiet or closed), and what this
     * ring's relationship with it is, by the handle the entity can use.
     * Open lines first, the heaviest first.
     */
    lines(id, t = now()) {
        const R = this.state.get(id);
        if (!R) return [];
        const p = config.scales.network;
        const n = R.data && R.data.network && Array.isArray(R.data.network.relationships) ? R.data.network : null;
        const out = [];
        for (const [key, L] of R.lines) {
            const horizon = p.quietAfter * (L.beatMs || p.heartbeatMs);
            const state = L.closed ? 'closed' : t - L.heard <= horizon ? 'open' : 'quiet';
            const idle = t - L.heard - (state === 'closed' ? 0 : horizon);
            if (state !== 'open' && idle > LINE_KEPT_MS) { R.lines.delete(key); continue; }
            const rel = (n && this._relFor(n, L.address, { seat: L.seat, host: L.host })) || L.rel || {};
            out.push({ name: L.name, address: L.address, host: L.host, seat: L.seat || null, state, at: L.heard, beatMs: L.beatMs, level: L.level, mass: L.mass,
                       weight: Number.isFinite(rel.weight) ? rel.weight : 0, exchanges: rel.exchanges || 0, trusted: rel.trusted || null,
                       branch: rel.branch || null, split: !!rel.split,
                       told: L.told && t - L.told.heard < FRESH_MS ? L.told : null });
        }
        const rank = l => (l.state === 'open' ? 0 : l.state === 'quiet' ? 1 : 2);
        out.sort((a, b) => rank(a) - rank(b) || b.weight - a.weight || b.at - a.at);
        const taken = new Map();
        for (const l of out) {
            const h = handleOf(l.name);
            const n = (taken.get(h) || 0) + 1;
            taken.set(h, n);
            l.handle = n === 1 ? h : `${h} ${n}`;
        }
        return out;
    }
    /** The freshest answer any line holds for this ring, or null. */
    fresh(id, t = now()) {
        let best = null;
        for (const l of this.lines(id, t)) if (l.told && (!best || l.told.heard > best.heard)) best = Object.assign({ handle: l.handle }, l.told);
        return best;
    }

    // --- AT THE DOOR ---
    // A ring whose operator linked this node before this one's operator
    // linked back says hello, then keeps its heartbeat for the link, and each
    // post is refused, signed. Each one its key signed is a knock. The node
    // keeps who knocked, from where, and when it first and last knocked, for
    // the operator's dashboard, and says it in its log once an hour. Nothing a
    // knock carries is answered, written into the ring, or minted. A knock
    // leaves an hour after the last, or when its ring is linked, and past
    // KNOCKS_KEPT the oldest leaves. Where it knocked from is the address its
    // post came from and the port it named, which reaches it on one network.
    // A ring behind a TLS proxy, a tunnel or a home router may knock from an
    // address that doesn't reach it: its operator gives the URL to link.
    // Until Dec 9 a knock went only to the log, and the page showed nothing.
    _knocked(id, from, where) {
        const me = this._ring(id);
        const key = lineKey(from.address, where);
        const t = now();
        const k = me.knocks.get(key) || { address: from.address, first: t, times: 0, logged: 0 };
        Object.assign(k, { name: shown(from.name) || k.name || 'a ring', seat: where.seat || null, host: linkable(where.host), level: shown(from.level), at: t });
        k.times += 1;
        me.knocks.delete(key);   // the newest last
        me.knocks.set(key, k);
        while (me.knocks.size > KNOCKS_KEPT) me.knocks.delete(me.knocks.keys().next().value);
        if (t - k.logged > LINE_KEPT_MS) {
            k.logged = t;
            console.log(`\u{1f517} NETWORK: ${k.name} (${shortOf(from.address)}…) at ${k.host} asked to link; this node hasn't linked it. Link it to answer.`);
        }
        return k;
    }
    /** The rings at this ring's door, the newest first: none it has linked, and none quiet an hour. */
    knocks(data, t = now()) {
        const n = netOf(data);
        const me = this._ring(data.id);
        const out = [];
        for (const [key, k] of me.knocks) {
            if (t - k.at > LINE_KEPT_MS || this._link(n, k.address)) { me.knocks.delete(key); continue; }
            out.push({ name: k.name, address: k.address, seat: k.seat, host: k.host, level: k.level, first: iso(k.first), at: iso(k.at), times: k.times });
        }
        return out.reverse();
    }

    // --- THE RELATIONSHIP ON THE FUNCTION ---
    // Which relationship an exchange with this address, from this seat and
    // host, continues, given the last exchange it says it follows.
    _match(n, address, head, where) {
        const w = typeof where === 'string' ? { host: where } : (where || {});
        const rels = n.relationships.filter(r => r.address === address);
        if (!rels.length) return { fresh: true };
        const tip = r => (r.chain.length ? r.chain[r.chain.length - 1].hash : null);
        if (head) {
            const on = rels.find(r => tip(r) === head);
            if (on) return { rel: on };
            for (const r of rels) {
                const at = r.chain.find(e => e.hash === head);
                if (at) return { split: { from: r, at } };
            }
            // Not held: not evidence it split. The latest of its relationships goes on.
            return { rel: rels.sort((a, b) => String(b.latest).localeCompare(String(a.latest)))[0], unknown: true };
        }
        // It names none, and this ring holds some. From the seat this ring
        // knows it at (or, from before seats, the host), it is the same ring,
        // which no longer holds what passed between them: it lapsed there, or
        // went past its capacity. This ring's own history with it goes on.
        // From another seat, it is a copy that split before they met.
        const here = rels.find(r => samePlace(r, w));
        if (here) return { rel: here };
        return { split: { from: null, at: null } };
    }
    // The last exchange this ring names to a ring at a seat or a host: the
    // relationship there, or the latest with that address.
    _headFor(n, address, where) {
        if (!address) return null;
        const r = this._relFor(n, address, where);
        return r && r.chain.length ? r.chain[r.chain.length - 1].hash : null;
    }
    // Whose legs are read in one order: a ring at its seat, or at its host
    // when it names no seat (IN ORDER, PER RING, in serve). Two copies of a
    // ring are two orders, as they are two relationships (TWO HOLMES).
    _orderOf(from, where) { return `${from.address}|${seatOf(from) || (where && where.host) || ''}`; }
    // What a match says this ring's last exchange with the other is.
    _tipOf(m) {
        if (m.rel) return m.rel.chain.length ? m.rel.chain[m.rel.chain.length - 1].hash : null;
        if (m.split && m.split.at) return m.split.at.hash;
        return null;
    }

    // A completed exchange: the clock ticks every other relationship once,
    // the one it was with gains (or starts), each ring keeps it, and it mints.
    //
    // --- A HELLO IS THE MEETING (Dec 22, working-26) ---
    // The first hello starts the relationship, and mints once: two rings met.
    // A hello again, to a ring already held, keeps the line open as a
    // heartbeat does, and as a heartbeat earns nothing ("A heartbeat keeps a
    // line open and earns nothing", sensoryBus.js): it is kept in the chain, signed by both, and carries
    // what the ring says of itself now, its name and its address, and it
    // changes no weight, ticks no clock, and mints nothing. A relationship
    // grows on what was said: an ask, answered, confirmed by both. Until
    // working-26 each hello was an exchange like any other, and three LINK
    // presses made two rings trusted with nothing said (5.6's run, Dec 21).
    // Paul: "no credits for just being an eager beaver."
    _complete(data, { from, host, kind, hash, at, sigs, m }) {
        const n = netOf(data);
        const p = config.scales.network;
        const clockBefore = n.exchanges;
        let rel = m.rel && n.relationships.includes(m.rel) ? m.rel : null;
        const greeting = kind === 'hello' && !!rel;
        if (!greeting) n.exchanges += 1;
        // Every other relationship ticks once. Under the floor it lapses.
        for (const r of greeting ? [] : [...n.relationships]) {
            if (r === rel) continue;
            const out = weigh(r.weight, 1, 0, p);
            r.weight = out.w;
            if (out.below) {
                n.relationships = n.relationships.filter(x => x !== r);
                console.log(`\u{1f517} LAPSED: ${r.name} (${shortOf(r.address)}…) leaves whole, after ${r.exchanges} exchange${r.exchanges === 1 ? '' : 's'}.`);
            }
        }
        const prev = this._tipOf(m);
        if (greeting) {
            // Kept, and nothing moves (A HELLO IS THE MEETING).
        } else if (rel) {
            const out = weigh(rel.weight, 0, 1, p);
            rel.weight = out.w;
            rel.exchanges = (rel.exchanges || 0) + 1;
            if (out.crossed && !rel.trusted) {
                rel.trusted = iso(now());
                console.log(`\u{1f517} TRUSTED: ${rel.name} (${shortOf(rel.address)}…), after ${rel.exchanges} exchanges.`);
            }
        } else {
            // A new relationship: one starting fresh, or a branch of one this
            // ring already holds, from the weight it had at the split.
            const split = m.split && m.split.at ? m.split : null;
            // A branch carries the weight it had at the split; a hello adds
            // nothing to it, as to any (A HELLO IS THE MEETING).
            const w = split ? split.at.w * Math.pow(p.decay, Math.max(0, clockBefore - split.at.t)) + (kind === 'ask' ? p.gain : 0) : p.start;
            rel = { address: from.address, branch: hash, name: text(from.name) || 'a ring', role: text(from.role), level: text(from.level),
                    mass: Number.isFinite(from.mass) ? from.mass : 0, host, seat: seatOf(from), publicKey: from.publicKey,
                    weight: w, exchanges: split ? (split.at.n || 0) + 1 : 1, first: iso(now()), latest: null,
                    trusted: split && split.from && split.from.trusted && split.from.trusted <= split.at.at && w >= p.ceiling ? split.from.trusted : null, chain: [] };
            if (m.split) {
                rel.split = { from: split ? split.at.hash : null, at: iso(now()) };
                console.log(`\u{1f517} TWO OF ONE: ${rel.name} (${shortOf(rel.address)}…) at ${host} ${split ? 'split after an exchange they share' : 'split before they met'}; a relationship of its own from here.`);
            }
            if (!rel.trusted && rel.weight >= p.ceiling && (!split || !(split.from && split.from.trusted))) {
                rel.trusted = iso(now());
                console.log(`\u{1f517} TRUSTED: ${rel.name} (${shortOf(rel.address)}…), after ${rel.exchanges} exchanges.`);
            }
            n.relationships.push(rel);
        }
        Object.assign(rel, { name: text(from.name) || rel.name, role: text(from.role) || rel.role, level: text(from.level) || rel.level,
                             mass: Number.isFinite(from.mass) ? from.mass : rel.mass, host, latest: at },
                      seatOf(from) ? { seat: seatOf(from) } : {});
        rel.chain.push({ hash, prev, kind, at, w: rel.weight, t: n.exchanges, n: rel.exchanges, sigs });
        if (rel.chain.length > KEPT) rel.chain.splice(0, rel.chain.length - KEPT);
        // Past capacity, the lightest leaves, the earlier of two equals first.
        const extra = n.relationships.length - p.capacity;
        if (extra > 0) {
            const leaving = n.relationships.map((r, i) => [r, i]).filter(([r]) => r !== rel)
                .sort((a, b) => a[0].weight - b[0].weight || a[1] - b[1]).slice(0, extra).map(([r]) => r);
            for (const r of leaving) console.log(`\u{1f517} LAPSED: ${r.name} (${shortOf(r.address)}…) leaves whole: past ${p.capacity} relationships, it was the lightest.`);
            n.relationships = n.relationships.filter(r => !leaving.includes(r));
        }
        if (!greeting) milestones.mint(data, { scale: 'network', at });
        // A link to that address is linked now, whichever side said hello.
        for (const l of n.links) if (l.address === from.address) l.state = 'linked';
        // What the line shows of it.
        const L = this._ring(data.id).lines.get(lineKey(from.address, { seat: seatOf(from), host }));
        if (L) L.rel = { weight: rel.weight, exchanges: rel.exchanges, trusted: rel.trusted, branch: rel.branch, split: !!rel.split };
        return rel;
    }

    // --- THE ROUTES: what a node does with what another ring sends ---
    /**
     * route: 'exchange' (a hello or an ask), 'confirm', 'beat' or 'who'.
     * ctx: { remote, busy() -> reason or null, answer(asker) -> { said, text, hedge, reason } }.
     * Returns { status, json, changed }: changed when the ring was changed and
     * should be saved.
     */
    async serve(route, data, body, ctx = {}) {
        this.ensure(data);
        const n = netOf(data);
        const me = this._ring(data.id);
        body = body && typeof body === 'object' ? body : {};
        if (route === 'who') {
            return { status: 200, json: { address: n.address, name: nameOf(data), ring: data.id, level: milestones.level(data), mass: milestones.mass(data) } };
        }
        if (route === 'beat') {
            const why = this._whyFalse(body);
            if (why) return { status: 401, json: { refused: why } };
            if (!this._link(n, body.from.address)) {
                // A heartbeat for a link this ring hasn't made back: a knock (AT THE DOOR).
                this._knocked(data.id, body.from, this._whereOf(n, body.from, ctx.remote));
                return { status: 403, json: this._signed(data, { ok: false, refused: 'not linked here' }) };
            }
            this._heard(data.id, body.from, this._whereOf(n, body.from, ctx.remote));
            return { status: 200, json: this._signed(data, { ok: true, beat: true }) };
        }
        if (route === 'exchange') {
            const why = body.leg !== 1 ? 'it is not the first leg of an exchange' : this._whyFalse(body);
            if (why) return { status: 401, json: { refused: why } };
            if (body.to && body.to !== n.address) return { status: 400, json: { refused: 'it was meant for another ring' } };
            const from = body.from;
            const where = this._whereOf(n, from, ctx.remote);
            const host = where.host;
            const refuse = (status, reason) => ({ status, json: this._signed(data, { ok: false, refused: reason, nonce: body.nonce }) });
            if (!this._link(n, from.address)) {
                // A hello or an ask from a ring this one hasn't linked: a knock (AT THE DOOR).
                this._knocked(data.id, from, where);
                return refuse(403, 'not linked here');
            }
            // --- IN ORDER, PER RING (Dec 22, working-26) ---
            // Each pair of rings keeps its own exchanges, in order (THE
            // NETWORK SCALE), and a leg is taken only if it was signed after
            // the last one taken from that ring, from that seat. The time is
            // kept in the ring, so it holds across a restart. A copy sent
            // again is refused, and says both times. No clock has to agree
            // with another: each ring's legs are read against its own, and a
            // ring never signs earlier than it last signed (sign1). Until
            // working-26 a signed question was answered whenever it came:
            // 5.6 sent one again thirty days later by Dupin's clock, and Dupin
            // answered it and stored a new memory (5.6's run, Dec 21). A
            // window of minutes was planned first, and would have refused a
            // Pi whose clock is days out on tour (5.6, Dec 22).
            const order = this._orderOf(from, where);
            const last = (n.heardAt || {})[order];
            if (!Number.isFinite(Date.parse(body.at))) return refuse(400, 'it says no time it was signed');
            if (last && !(Date.parse(body.at) > Date.parse(last))) {
                console.log(`\u{1f517} OUT OF ORDER: ${text(from.name) || 'a ring'} (${shortOf(from.address)}…) sent a leg signed at ${body.at}, and the last taken from it was signed at ${last}. Refused.`);
                return refuse(400, `out of order: this leg was signed at ${body.at}, and the last this ring took from yours was signed at ${last}. A copy sent again is refused.`);
            }
            this._heard(data.id, from, where);
            // One exchange between two rings at a time, so each keeps them in
            // the same order: while this ring has its own out with the caller,
            // the caller's waits.
            if (me.out.has(from.address)) return refuse(409, 'busy: an exchange with you is already out');
            const kind = body.kind === 'ask' ? 'ask' : 'hello';
            let answer = null;
            const took = () => { n.heardAt = Object.assign({}, n.heardAt, { [order]: body.at }); };
            if (kind === 'ask') {
                const busy = typeof ctx.busy === 'function' ? ctx.busy() : null;
                if (busy) return refuse(409, `busy: ${busy}`);
                if (typeof ctx.answer !== 'function') return refuse(501, 'it answers no questions');
                took();
                const said = body.words && typeof body.words === 'object' && body.words.by === 'operator'
                    ? { by: 'operator', name: text(body.words.name).replace(/\s+/g, ' ').trim().slice(0, WORDS_NAME_MAX) } : null;
                const asker = { name: text(from.name) || 'a ring', handle: handleOf(from.name), address: from.address, short: shortOf(from.address), host,
                                question: String(body.question || '').slice(0, TEXT_MAX), level: text(from.level),
                                ...(said ? { words: said } : {}),
                                relationship: (this._relFor(n, from.address, where) || {}).weight };
                const got = await ctx.answer(asker);
                if (!got || !got.said) return Object.assign(refuse(502, (got && got.reason) ? `its call failed: ${got.reason}` : 'its call failed'), { changed: true });
                answer = { text: String(got.text || '').slice(0, TEXT_MAX), hedge: got.hedge || {} };
            } else took();
            const m = this._match(n, from.address, body.head, where);
            const reply = { leg: 2, ok: true, kind, nonce: body.nonce, mine: crypto.randomBytes(16).toString('hex'), head: this._tipOf(m) };
            if (answer) reply.answer = answer;
            const leg2 = this._signed(data, reply);
            const hash = exchangeHash(body, leg2);
            me.pending.set(hash, { from, host, kind, m, until: now() + 2 * config.budgets.modelCallMs + 60000, sig: signHash(hash, n.privateKey) });
            for (const [h, x] of me.pending) if (x.until < now()) me.pending.delete(h);
            while (me.pending.size > PENDING_MAX) me.pending.delete(me.pending.keys().next().value);
            // Saved: the time taken from that ring holds across a restart.
            return { status: 200, json: leg2, changed: true };
        }
        if (route === 'confirm') {
            const hash = text(body.exchange);
            const waiting = me.pending.get(hash);
            if (!waiting) {
                // A confirmation sent again: the exchange is kept, and mints nothing more.
                for (const r of n.relationships) {
                    const e = r.chain.find(x => x.hash === hash);
                    if (e && signedBy(hash, body.sig, r.publicKey)) return { status: 200, json: { v: 1, ok: true, again: true, from: n.address, exchange: hash, sig: e.sigs[n.address] } };
                }
                return { status: 404, json: { refused: 'no such exchange is waiting' } };
            }
            if (body.from !== waiting.from.address || !signedBy(hash, body.sig, waiting.from.publicKey)) return { status: 401, json: { refused: "its signature isn't its key's" } };
            me.pending.delete(hash);
            const sigs = { [waiting.from.address]: body.sig, [n.address]: waiting.sig };
            const at = iso(now());
            const rel = this._complete(data, { from: waiting.from, host: waiting.host, kind: waiting.kind, hash, at, sigs, m: waiting.m });
            console.log(`\u{1f517} EXCHANGE: ${waiting.kind === 'ask' ? 'answered' : 'a hello from'} ${rel.name} (${shortOf(rel.address)}…), confirmed by both. Now ${round(rel.weight)}, ${rel.exchanges} exchange${rel.exchanges === 1 ? '' : 's'}.`);
            return { status: 200, json: { v: 1, ok: true, from: n.address, exchange: hash, sig: waiting.sig }, changed: true };
        }
        return { status: 404, json: { refused: 'no such route' } };
    }

    // --- THE CALLER'S SIDE ---
    // One exchange with the ring at a host: the leg, the reply, the
    // confirmation and the countersignature. Returns what happened.
    async _exchange(data, host, kind, question, address = null, words = null) {
        const n = netOf(data);
        const me = this._ring(data.id);
        const link = n.links.find(l => l.host === host) || null;
        const to = (link && link.address) || address || null;
        const hold = this._hold(me, host, to);
        if (!hold) return { reached: true, busy: true, reason: 'an exchange with it is already out' };
        try {
            await this._settle(data, host);
            return await this._once(data, host, kind, question, link, to, hold.mark, words);
        } finally { hold.release(); }
    }
    // A confirmation owed from before: sent again, it is countersigned and
    // kept, or the other never kept it either. Until then the two rings would
    // name different last exchanges, which reads as a split.
    async _settle(data, host) {
        const me = this._ring(data.id);
        const owed = me.owed.get(host);
        if (!owed) return;
        me.owed.delete(host);   // taken while it is sent, so it is kept once
        const res = await this.transport(host, 'confirm', owed.leg3, LEG_MS);
        const back = res && res.json;
        if (back && back.ok && back.exchange === owed.leg3.exchange && signedBy(owed.leg3.exchange, back.sig, owed.from.publicKey)) {
            const rel = this._complete(data, { from: owed.from, host, kind: owed.kind, hash: owed.leg3.exchange, at: iso(now()),
                                                sigs: { [netOf(data).address]: owed.leg3.sig, [owed.from.address]: back.sig }, m: owed.m });
            console.log(`\u{1f517} EXCHANGE: ${owed.kind === 'ask' ? 'asked' : 'a hello to'} ${rel.name} (${shortOf(rel.address)}…), countersigned late. Now ${round(rel.weight)}, ${rel.exchanges} exchange${rel.exchanges === 1 ? '' : 's'}.`);
        } else if (!(res && res.status === 404) && !me.owed.has(host)) me.owed.set(host, owed);   // not reached: still owed
    }
    async _once(data, host, kind, question, link, to, mark = () => {}, words = null) {
        const n = netOf(data);
        const leg1 = this.sign1(data, { kind, to, head: this._headFor(n, to, { seat: (link && link.seat) || null, host }), question, words });
        const wait = kind === 'ask' ? 2 * config.budgets.modelCallMs + 30000 : LEG_MS;
        const res = await this.transport(host, 'exchange', leg1, wait);
        if (!res || !res.status) return { reached: false, reason: `it can't be reached (${(res && res.error) || 'no answer'})` };
        const leg2 = res.json;
        if (!leg2 || !leg2.from) return { reached: false, reason: `it answered ${res.status}, and not as a ring does${leg2 && leg2.refused ? `: ${leg2.refused}` : ''}` };
        const why = this._whyFalse(leg2) || (leg2.nonce !== leg1.nonce ? "its answer isn't to this hello" : null);
        if (why) return { reached: true, reason: `its answer is refused: ${why}` };
        const from = leg2.from;
        if (to && to !== from.address) {
            return { reached: true, other: true, reason: `the ring at ${host} is not the one linked there (${shortOf(to)}…); unlink it and link again to take ${shortOf(from.address)}…` };
        }
        if (link && !link.address) link.address = from.address;
        this._learn(data, link, from);
        mark(from.address);
        const where = { seat: seatOf(from), host };
        this._heard(data.id, from, where);
        if (!leg2.ok) return { reached: true, refused: text(leg2.refused) || 'refused', from };
        const m = this._match(n, from.address, leg2.head, where);
        const leg3 = this.sign3(data, leg1, leg2);
        const res3 = await this.transport(host, 'confirm', leg3, LEG_MS);
        const back = res3 && res3.json;
        const confirmed = !!(back && back.ok && back.exchange === leg3.exchange && signedBy(leg3.exchange, back.sig, from.publicKey));
        // Sent and not answered: the other may have kept it. It is owed, and
        // settled before the next exchange with that host.
        if (!confirmed && !(res3 && res3.status >= 400 && res3.status < 500)) this._ring(data.id).owed.set(host, { leg3, from, kind, m });
        let rel = null;
        if (confirmed) {
            rel = this._complete(data, { from, host, kind, hash: leg3.exchange, at: iso(now()), sigs: { [n.address]: leg3.sig, [from.address]: back.sig }, m });
            console.log(`\u{1f517} EXCHANGE: ${kind === 'ask' ? 'asked' : 'a hello to'} ${rel.name} (${shortOf(rel.address)}…), confirmed by both. Now ${round(rel.weight)}, ${rel.exchanges} exchange${rel.exchanges === 1 ? '' : 's'}.`);
        }
        return { reached: true, ok: true, from, leg2, confirmed, rel };
    }

    /**
     * The operator links a host: the ring there is reached with a hello. A
     * ring that hasn't linked this one refuses, signed, and its address is
     * learned; once it links back, the hello completes. Returns { state,
     * address, name, reason }: linked, waiting, or unreached.
     */
    async link(data, host) {
        this.ensure(data);
        const n = netOf(data);
        host = String(host || '').trim();
        let link = n.links.find(l => l.host === host);
        if (!link) { link = { host, address: null, linked: iso(now()), state: 'unreached' }; n.links.push(link); }
        if (!link.ip) link.ip = await ipOf(host);
        const got = await this._exchange(data, host, 'hello');
        link.tried = iso(now());
        if (!got.reached) { link.state = 'unreached'; return { state: 'unreached', address: link.address, reason: got.reason }; }
        if (got.other || got.busy || /^busy/.test(String(got.refused || ''))) return { state: link.state, address: link.address, reason: got.reason || got.refused };
        if (got.refused) {
            link.state = 'waiting';
            return { state: 'waiting', address: link.address, name: got.from && got.from.name, reason: got.refused };
        }
        if (!got.ok) return { state: link.state, address: link.address, reason: got.reason };
        if (got.confirmed) link.state = 'linked';
        return { state: link.state, address: link.address, name: got.from.name, reason: got.confirmed ? null : 'the hello was answered and never confirmed' };
    }

    /** The operator unlinks a host: its line closes, and its ring is answered no more. */
    unlink(data, host) {
        const n = netOf(data);
        host = String(host || '').trim();
        const link = n.links.find(l => l.host === host);
        if (!link) return { unlinked: false };
        n.links = n.links.filter(l => l !== link);
        const R = this._ring(data.id);
        for (const L of R.lines.values()) if (L.host === host || (link.address && L.address === link.address && !n.links.some(l => l.address === L.address))) L.closed = true;
        return { unlinked: true, address: link.address };
    }

    /**
     * The entity asks a ring what it knows. `handle` is the name the entity
     * used, from the lines; `question` is the operator's ask, whole. Returns
     * { answered, name, answer, hedge, told, confirmed, reason }. What it told
     * is for the caller to write; the line holds it fresh.
     */
    // --- WHOSE WORDS (-an) ---
    // The question a ring passes on is its operator's words: the page asks
    // with what the operator said. Sent bare, the ring asked read them as the
    // asker's own: in the sixth salon "Ask Weller when my new pane will be
    // ready" came to Weller from Nemo, and Weller answered that he knew
    // nothing of "any pane o' yours"; Scheherazade's "my pane" went the same
    // way, and Weller told her Nemo had "been chasin' panes of his own". So
    // the caller says whose words they are, `words` ({ by: 'operator', name }),
    // with the name its ring knows them by (THE SPEAKER, memory.js), and it
    // is signed with the question.
    async ask(data, handle, question, words = null) {
        this.ensure(data);
        const want = String(handle || '').trim().toLowerCase();
        const line = this.lines(data.id).find(l => l.state === 'open' && l.handle.toLowerCase() === want);
        if (!line) return { answered: false, reason: `no ring named ${String(handle || '').trim() || 'that'} is open` };
        const n = netOf(data);
        if (!this._link(n, line.address)) return { answered: false, reason: `${line.name} isn't linked here` };
        const q = String(question || '').slice(0, TEXT_MAX);
        const got = await this._exchange(data, line.host, 'ask', q, line.address, words);
        if (!got.reached || got.other || !got.ok) return { answered: false, name: line.name, reason: got.refused || got.reason || 'no answer came' };
        const answer = got.leg2.answer || {};
        const at = { seat: seatOf(got.from), host: line.host };
        const rel = got.rel || this._relFor(n, got.from.address, at) || {};
        const told = { name: got.from.name, handle: line.handle, address: got.from.address, host: line.host, question: q,
                            answer: String(answer.text || ''), hedge: answer.hedge || {}, heard: now(), at: iso(now()),
                            trusted: rel.trusted || null, exchanges: rel.exchanges || 0, confirmed: got.confirmed };
        const L = this._ring(data.id).lines.get(lineKey(got.from.address, at));
        if (L) L.told = told;
        return { answered: true, name: got.from.name, answer: told.answer, hedge: told.hedge, told, confirmed: got.confirmed };
    }

    /**
     * The heartbeat: each linked ring this one has an address for hears from
     * it every heartbeat, and a link never reached is tried again. Returns
     * whether the ring changed and should be saved.
     */
    async beat(data) {
        this.ensure(data);
        const n = netOf(data);
        const p = config.scales.network;
        const R = this._ring(data.id);
        let changed = false;
        for (const link of [...n.links]) {
            const last = R.beats && R.beats.get(link.host);
            if (last && now() - last < p.heartbeatMs) continue;
            // An exchange with it is out: the heartbeat waits for the next round.
            if (R.inflight.has(link.host)) continue;
            (R.beats || (R.beats = new Map())).set(link.host, now());
            if (!link.address || link.state === 'unreached') {
                // A link the operator is still trying for the first time is left to the operator.
                if (!link.tried) continue;
                const was = JSON.stringify(link);
                await this.link(data, link.host);
                if (JSON.stringify(link) !== was) changed = true;
                continue;
            }
            const hold = this._hold(R, link.host, link.address);
            if (!hold) continue;
            try { await this._settle(data, link.host); } finally { hold.release(); }
            const res = await this.transport(link.host, 'beat', this.signBeat(data), LEG_MS);
            const back = res && res.json;
            if (back && back.ok && !this._whyFalse(back) && back.from.address === link.address) {
                if (this._learn(data, link, back.from)) changed = true;
                this._heard(data.id, back.from, { seat: seatOf(back.from), host: link.host });
            }
        }
        this.lines(data.id);   // let go of lines kept long enough
        return changed;
    }

    /** What the dashboard shows: the ring's address, its links, its lines, its relationships, and who is at its door. */
    view(data) {
        const n = netOf(data);
        return { address: n.address || null, name: nameOf(data), exchanges: n.exchanges, seat: this.seat, knocks: this.knocks(data),
                 links: n.links.map(l => ({ host: l.host, address: l.address, state: l.state, ip: l.ip || null, seat: l.seat || null })),
                 lines: this.lines(data.id).map(l => ({ handle: l.handle, name: l.name, address: l.address, host: l.host, seat: l.seat, state: l.state, level: l.level })),
                 relationships: n.relationships.map(r => ({ name: r.name, address: r.address, host: r.host, seat: r.seat || null, weight: round(r.weight), exchanges: r.exchanges,
                                                           trusted: r.trusted, branch: r.branch, split: r.split || null, latest: r.latest })) };
    }
}

const round = x => Math.round(x * 100) / 100;

// The exchange a leg and its reply make, as both rings hash it.
function exchangeHash(leg1, leg2) {
    return hashOf({ v: 1, kind: leg1.kind, a: { address: leg1.from.address, nonce: leg1.nonce, head: leg1.head || null, at: leg1.at },
                    b: { address: leg2.from.address, nonce: leg2.mine, head: leg2.head || null, at: leg2.at },
                    q: leg1.question ? sha256(String(leg1.question)) : null, r: leg2.answer ? hashOf(leg2.answer) : null });
}

// The wire between nodes: HTTP or HTTPS, to the routes server.js keeps for
// rings. A host and port is reached over http, as before; a URL as it reads.
const ROUTES = { exchange: '/net/exchange', confirm: '/net/confirm', beat: '/net/beat', who: '/net/who' };
const baseOf = host => (isUrl(host) ? String(host).replace(/\/+$/, '') : `http://${host}`);
async function httpTransport(host, route, body, ms = LEG_MS) {
    try {
        const get = route === 'who';
        const res = await fetch(`${baseOf(host)}${ROUTES[route]}`, { method: get ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' },
                                                                     body: get ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(ms) });
        const raw = await res.text();
        let json = null;
        try { json = JSON.parse(raw); } catch (_) { json = null; }
        return { status: res.status, json };
    } catch (e) {
        return { status: 0, json: null, error: (e.cause && (e.cause.code || e.cause.message)) || e.name || e.message };
    }
}

// The node's one network, shared by server.js (which serves it) and mind.js
// (which reads its lines into WORLD).
const network = new Network();
module.exports = network;
module.exports.Network = Network;
module.exports.addressOf = addressOf;
module.exports.whyNotOwn = whyNotOwn;
module.exports.weigh = weigh;
module.exports.FRESH_MS = FRESH_MS;
