const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const storage = require('./core/storage');
const { bus } = require('./core/sensoryBus');   // the thalamus: the node's one bus, read by mind.js
const sampling = require('./core/sampling');
const { QUERIES, resolve: resolveSubject, TIERS, tierOf } = require('./core/queries');
const faculties = require('./core/faculties');   // the thalamus one scale in: the ring's own faculties, as lines
const llm = require('./core/llmAdapter');        // the language door; attaches the faculties' seed
const mind = require('./core/mind');
const dreamEngine = require('./core/dreamEngine');
const network = require('./core/network');
const milestones = require('./core/milestones');
const tools = require('./core/tools');
const forge = require('./core/forge');   // what the Forge does to a ring, by hand
const app = express();
// === BEHIND A PROXY ===
// A TLS proxy on this machine, in front of the node for rings that reach it
// by https, says who posted in X-Forwarded-For, and is taken at its word: the
// limits below count each caller, not the proxy. A proxy on another machine
// is named in TRUST_PROXY, as Express reads it ("loopback, 10.0.0.5"); "off"
// takes no one's word. Anyone else's X-Forwarded-For is not taken. (Until
// Dec 9 no one's was: behind a proxy every caller counted as the proxy, and
// the limiter said so in the log at the first post.)
{
    const trust = String(process.env.TRUST_PROXY || 'loopback').trim();
    try { app.set('trust proxy', /^(false|no|off|none)$/i.test(trust) ? false : trust); }
    catch (e) { console.error(`TRUST_PROXY is not an address Express can read (${e.message}). A proxy on this machine is trusted.`); app.set('trust proxy', 'loopback'); }
}
app.use(helmet({ contentSecurityPolicy: false }));
// No CORS (Dec 22, working-26). The node's own pages are served from its own
// address and need none. Until working-26 every origin was let in, so a web
// page open anywhere in the operator's browser could read the node (5.6's
// read of the repo, Dec 21). WHO CAN REACH THE NODE, below, has the rest.
// === PAYLOAD LIMITS (Route-Specific) ===
// A ring, a picture, a recording or a file comes in big: its route reads it
// up to 50 MB (heavyParser, on the route, after the key is checked). Every
// other request is read here, up to 10 MB. The heavy routes are passed over
// here: read here first, they met the 10 MB limit and were refused before
// their own could apply. A route that takes heavyParser is listed in HEAVY.
const heavyParser = express.json({ limit: '50mb' });
const lightParser = express.json({ limit: '10mb' });
const HEAVY = new Set(['/api/import', '/api/vision', '/api/transcribe', '/api/upload',
    '/api/forge/write', '/api/forge/author', '/api/forge/sync']);
const heavyRoute = p => HEAVY.has(String(p).toLowerCase().replace(/\/+$/, ''));
app.use((req, res, next) => (heavyRoute(req.path) ? next() : lightParser(req, res, next)));
// Express 5 leaves req.body undefined when a request sends nothing; the routes
// read it as an empty object, as Express 4 gave it.
app.use((req, res, next) => { if (req.body === undefined) req.body = {}; next(); });
app.use(express.static('public'));
// === RATE LIMITING ===
// The senses post on their own clock: an eye's heartbeat and news, an ear's,
// a Pi's. They are counted apart from the page's other calls, so a busy room
// heard and seen from the chat page never uses up the operator's turns.
const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute window
    limit: 30, // 30 requests per minute per IP
    skip: req => req.path.startsWith('/sensory/'),
    message: { error: "Thermodynamic limit reached. The entity requires a moment to process." }
});
const senseLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    limit: 120, // the senses' posts, per minute per IP
    message: { error: "The senses are posting faster than the node can take. It takes a breath." }
});
app.use('/api/sensory/', senseLimiter);
app.use('/api/', apiLimiter);
// === WHO CAN REACH THE NODE (Dec 22, working-26) ===
// The API answers the node's own pages, and with no MR_API_KEY, only this
// machine. 5.6's read of the repo (Dec 21) found it open three ways: every
// origin let in, every interface listened on, and the key optional. Other
// rings are not turned away: they reach /net, which is signed, and answers
// only the rings this node has linked (THE NETWORK SCALE, in network.js).
//   A request that says it came from a page (its Origin) is taken only from
// the node's own: a web page open in the operator's browser runs on this
// machine too, and with no key 5.6 set off a dream from a request any site
// could send. A page reached through a TLS proxy names the proxy's address,
// which the proxy passes on as Host or X-Forwarded-Host.
//   With no key, the caller has to be on this machine, by its address and by
// the name it asked for: a site can point a name of its own at 127.0.0.1, and
// its pages would then be on this machine and send that name. With a key,
// the key is the door, and the node answers wherever it can be reached.
//   The rule is for /api only. Other rings reach /net by this node's address
// on the network, which no list of local names holds (5.6, Dec 22).
const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const nameOfHost = h => { const s = String(h || '').trim().toLowerCase(); return s.startsWith('[') ? s.slice(0, s.indexOf(']') + 1) : s.split(':')[0]; };
const fromThisMachine = ip => /^(127\.|::1$|::ffff:127\.)/.test(String(ip || ''));
const hostOfOrigin = o => { try { return new URL(o).host.toLowerCase(); } catch (_) { return null; } };
// The refusal says what to do, and the pages show it as it is. A machine that
// opens the node by its own address on the network isn't "this machine" either,
// so the address to use is in it (5.6, Dec 24).
const NO_KEY = `Refused: with no MR_API_KEY set, this node answers only the machine it runs on, at http://localhost:${config.server.port}. To use it from anywhere else, set MR_API_KEY in its .env and start it again. A page asks for the key once, and a sense needs it in its own .env.`;
app.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    if (origin) {
        const from = hostOfOrigin(origin);
        const own = [req.get('host'), req.get('x-forwarded-host'), req.host].filter(Boolean).map(h => String(h).split(',')[0].trim().toLowerCase());
        if (!from || !own.includes(from)) return res.status(403).json({ error: `Refused: this node answers its own pages, and this came from ${origin}.` });
    }
    if (!process.env.MR_API_KEY && !(fromThisMachine(req.ip) && LOCAL_NAMES.has(nameOfHost(req.get('host'))))) return res.status(403).json({ error: NO_KEY });
    next();
});
// === API KEY AUTHENTICATION ===
// Optional. If MR_API_KEY is set in .env, all /api routes require it.
// If not set, only this machine can reach the API (WHO CAN REACH THE NODE).
const requireAuth = (req, res, next) => {
    if (!process.env.MR_API_KEY) {
        return next(); // No key configured — open access
    }
    const clientKey = req.headers['x-api-key'];
    if (clientKey !== process.env.MR_API_KEY) {
        return res.status(401).json({ error: "Unauthorized. The vessel rejects the connection." });
    }
    next();
};
// The front end reads the version from here rather than embedding it. Nothing
// in public/ should contain a version literal. Public so the boot banner and
// the Forge's node check still work when MR_API_KEY is set.
app.get('/api/version', (req, res) => {
    res.json({ version: config.version, codename: config.codename });
});
app.use('/api', requireAuth);
// === THE SIGHT LINE ===
// Which model looks is the sight line's (core/faculties.js): the entry a look
// would go to now. What the eye is asked is chosen per look, by the entry
// that answers (PROMPT TIERS, core/queries.js).
const sightModel = () => { const c = faculties.first('see'); return c ? c.model : (process.env.VISION_MODEL || 'llava'); };
// === VISION CONFIG ENDPOINT (for adaptive retina) ===

app.get('/api/config/vision', requireAuth, (req, res) => {
    // The eyes take their scale from here: config.js is the one source, and
    // neither the browser nor the Pi can read it.
    res.json({ model: sightModel(), eye: config.scales.eye });
});
// === MULTIMODAL CONFIG ENDPOINTS ===
// The ears and the voice are lines (HEARING AND VOICE, in core/faculties.js):
// there is one when its line has an entry to try, and what is shown is the
// entry a call would try first.
app.get('/api/config/ears', requireAuth, (req, res) => {
    const c = faculties.first('hearing');
    // The ear on the chat page is a sense line, and takes the eye's scale
    // from here, as the eye does: one scale for the senses.
    res.json({ available: !!c, model: c ? path.basename(c.model, '.bin') : null, entry: c ? faculties.labelOf(c) : null, eye: config.scales.eye });
});
app.get('/api/config/voices', requireAuth, (req, res) => {
    const c = faculties.first('voice');
    res.json({ available: !!c, defaultVoice: c ? (c.e.voice || path.basename(c.model, '.onnx')) : null, entry: c ? faculties.labelOf(c) : null });
});
// THE NODE'S OWN RING
// The first ring in its folder that loads. It is the ring the node dreams for
// and answers the network as. A node that started empty takes the first ring
// made or loaded, with no restart, and a file that can't be loaded is passed
// over rather than taken. Taking it gives it a key, if it has none, and the
// key is saved with it: its address on the network (network.js).
let localIdentity = null;
async function ownRing() {
    if (localIdentity) return localIdentity;
    for (const id of await storage.listIdentityFiles()) {
        const data = await storage.loadIdentity(id);
        if (!data) continue;
        localIdentity = data;
        const key = network.ensure(data);
        if (key.born) await storage.saveIdentity(data.id, data);
        console.log(`\u{1f4e1} Network: ${(data.identity && data.identity.name) || data.id} is ${key.address}, with ${(data.network.links || []).length} link${(data.network.links || []).length === 1 ? '' : 's'}.`);
        break;
    }
    return localIdentity;
}
// What the pages are sent of a ring: all of it but its private key.
function publicOf(data) {
    if (!data || !data.network || !data.network.privateKey) return data;
    const { privateKey, ...rest } = data.network;
    return Object.assign({}, data, { network: rest });
}
// === SOUL SLOT: IMPORT IDENTITY ===
app.post('/api/import', heavyParser, async (req, res) => {
    try {
        const { identityData } = req.body;
        
        // A ring that isn't whole is refused, with the reason: it needs an id,
        // a list of memories, and a memory in every slot. The 'name' is often
        // nested inside 'identity', so we don't block on it. Nothing is
        // changed in a ring the node was handed, and nothing is saved.
        const refusal = why => res.status(400).json({ success: false, error: `This ring was not imported: ${why}.` });
        const why = storage.whyNotWhole(identityData);
        if (why) return refusal(why);
        // SCAN MILESTONES: Analyze memory corpus for development flags. A
        // ring the scan can't read is refused like any other that can't be
        // carried, before anything is saved.
        let scanned;
        try { scanned = milestones.scan(identityData); }
        catch (e) { return refusal(`it can't be carried into today's shape (${e.message})`); }
        await storage.saveIdentity(scanned.id, scanned);

        // Said only after the save, and only with a name that is a word.
        const displayName = [identityData.name, identityData.identity && identityData.identity.name, identityData.id]
            .find(n => typeof n === 'string' && n);
        console.log(`✨ Soul Imported: ${displayName} (${identityData.id})`);
        res.json({ success: true, message: "Identity Integrated." });
    } catch (error) {
        console.error("Import Failed:", error);
        res.status(500).json({ success: false, error: error.message });
    }
});
// === ACTIVE ENDPOINTS ===
app.post('/api/chat', async (req, res) => {
    try {
        // origin says who sent the message: 'operator' or 'system'. mind.js
        // treats anything else as absent and falls back to its markers.
        // speaker is who the page says is speaking, when its field is filled
        // (THE PAGE SAYS WHO IS SPEAKING, in core/memory.js).
        const { identityId, message, sessionId, origin, speaker } = req.body;
        const result = await mind.think(identityId, message, sessionId, origin, undefined, typeof speaker === 'string' ? { speaker } : {});
        res.json({ success: true, ...result });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// === THE OPERATOR'S CONFIRMATION ===
// The page says it has shown a reply. That completes the exchange the operator
// opened, and that is where the turn mints: once, in mind.confirm().
app.post('/api/confirm', async (req, res) => {
    try {
        const { identityId, exchange } = req.body || {};
        if (!identityId || !exchange) return res.status(400).json({ error: "identityId and exchange required" });
        const result = await mind.confirm(identityId, exchange);
        res.json({ success: true, ...result });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// === SENSORY ENDPOINTS ===
// THE SENSES REPORT TO THE THALAMUS. Every eye posts on its own labeled line,
// what it is and where it is: its state, what it holds, and what arrived or
// left. The route hands each post to the node's one bus, which mind.js reads
// for WORLD, and replies with the line as the bus now holds it. The eye checks
// that against what it holds and confirms: that is the handshake. Wake, sleep,
// heartbeat and confirmation are all posts on this same route.
//
// A post grades nothing, and it reaches the ring in two ways only. When it
// completes an exchange it mints: an eye's confirmed news on a line the node
// was holding open, or a percept a second line confirmed. And when it sends
// something up a scale, that is written to memory, once, through the memory
// scale's one write: a percept a second line at the same place confirmed, or
// the answer to a question asked of an eye. A heartbeat, a look on a timer
// and a look nobody confirmed write nothing, so the eyes' volume never ticks
// memory's clock.
//
// THE WAY DOWN rides on the same answer: what the entity said to this line, a
// question for this eye, and whether a turn is out. The thalamus says what
// there is for the line; the eye acts on it.
//
// And a post can fire a turn, in one case: it sent a percept up. See THE
// THALAMUS TO THE TURN, below.
app.post('/api/sensory/:identityId', async (req, res) => {
    try {
        const { identityId } = req.params;
        const b = req.body || {};
        if (!b.line) {
            return res.status(400).json({ error: "This eye names no line, so it predates the node's "
                + "thalamus. Copy the new sensors/sensor.js to the Pi, or reload the chat page." });
        }
        const data = await storage.loadIdentity(identityId);
        if (!data) return res.status(404).json({ error: "Identity not found" });

        const line = bus.receive(identityId, b);
        let minted = 0;
        for (const exchange of line.earned) minted += milestones.mint(data, exchange);
        // What moved up is an input to memory like any other: a write that
        // takes a weight and ticks every other entry, and the ring was
        // active when it came, as it is after a turn.
        const kept = line.up.map(item => mind.remember(data, mind.sensed(item, data)));
        if (kept.length) data.lastActive = new Date().toISOString();
        if (minted || kept.length) await storage.saveIdentity(identityId, data);
        // An eye answered a question: whoever asked is told, now that the
        // answer is written.
        if (line.answered) answerAsk(line.answered);
        // What moved up as a percept is a crossing, and it fires a turn when
        // its nots allow. The turn is not waited for: the eye's post is
        // answered now, and that answer says a turn is out.
        const crossed = line.up.findIndex(item => item.kind === 'perception');
        // Every sight that moved up is named by the knower, through the field
        // (THE EYES NAME THROUGH THE FIELD, core/mind.js): the one that fires
        // a turn is named in it, first, and any other here and now.
        line.up.forEach((item, i) => {
            if (item.kind === 'perception' && i !== crossed) nameSight(identityId, kept[i].id, item);
        });
        if (crossed >= 0) senseTurn(identityId, line.up[crossed], kept[crossed].id);

        if (b.kind === 'measurement' && b.askLagMs != null) {
            const warn = b.askLagMs > 3000 ? ' ⚠ STALE — the pose may have ended' : '';
            console.log(`⏱ SHUTTER: frame exposed ${b.askLagMs}ms after the question`
                + ` was asked${warn}`);
        }
        // The log says what the thalamus kept: a client can send anything.
        const word = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
        const events = (Array.isArray(b.events) ? b.events : []).filter(e => e && typeof e === 'object');
        console.log(`${line.sense === 'audio' ? '👂' : '👁️'} [${line.where} · ${line.line}] ${line.state}`
            + (events.length ? ` :: ${events.map(e => `${word(e.field)} ${word(e.crossing)}: ${word(e.value).substring(0, 30)}`).join(' · ')}` : '')
            + (b.kind === 'measurement' ? ` :: measured "${word(b.result).substring(0, 30)}"` : '')
            + (line.report.confirmed.length ? ` :: confirmed ${line.report.confirmed.join(', ')}` : '')
            + (minted ? ` :: minted ${minted} (${line.earned.map(e => e.scale).join(', ')})` : '')
            + (kept.length ? ` :: remembered ${kept.map(m => `"${String(m.what).substring(0, 30)}"`).join(', ')}` : '')
            + (line.answered ? ` :: answered the ${line.answered.from}'s question` : '')
            + (line.down.ask ? ` :: asked "${line.down.ask.subject.substring(0, 30)}"` : '')
            + (line.down.said ? ` :: told what the entity said` : ''));
        res.json(Object.assign({ success: true, line, seq: line.seq }, line.down, bus.attending(identityId) ? { thinking: true } : {}));
    } catch (error) { 
        console.error("Sensory ingestion failed:", error);
        res.status(500).json({ error: error.message }); 
    }
});
// === THE WAY DOWN: A QUESTION FOR AN EYE ===
// The thalamus hands a question to whichever eye is open, on that eye's next
// post, and the eye's measurement answers it. Asking waits for that answer:
// `measured` says whether the eye brought one back, and when nobody can be
// asked, the reason says why at once. The thalamus lets a question lapse when
// no eye is left to take it or the eye that took it never answers, and the
// one waiting is told that too.
const awaited = new Map();   // an ask's name -> what its answer is handed to
function answerAsk(answered) {
    const hand = awaited.get(answered.id);
    if (hand) hand(answered);
}
function askAnEye(identityId, q) {
    const ask = bus.ask(identityId, q);
    if (!ask) {
        return Promise.resolve({ measured: false,
            reason: bus.asking(identityId) ? 'an eye is already answering a question' : 'no eye is open' });
    }
    return new Promise(resolve => {
        const done = answer => { clearInterval(watch); awaited.delete(ask.id); resolve(answer); };
        // Once a second: is the question still out?
        const watch = setInterval(() => {
            const out = bus.asking(identityId);
            if (!out || out.id !== ask.id) done({ measured: false, reason: 'no eye answered' });
        }, 1000);
        if (watch.unref) watch.unref();
        awaited.set(ask.id, a => done(a.measured
            ? { measured: true, line: a.line, where: a.where }
            : { measured: false, line: a.line, where: a.where, reason: 'the eye brought nothing back' }));
    });
}
// A page whose own eye is off asks here, and the turn goes on as it does when
// the page's eye answers.
app.post('/api/ask/:identityId', async (req, res) => {
    try {
        const { identityId } = req.params;
        const { subject, where } = req.body || {};
        if (typeof subject !== 'string' || !subject.trim()) return res.status(400).json({ error: "subject required" });
        const data = await storage.loadIdentity(identityId);
        if (!data) return res.status(404).json({ error: "Identity not found" });
        res.json(Object.assign({ success: true }, await askAnEye(identityId, { subject, where, from: 'page' })));
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// === THE THALAMUS TO THE TURN ===
// What the thalamus sends up as a percept is a crossing: a second line at the
// same place confirmed a change. It fires one turn, the node's own voice
// telling the entity what its senses reported, and the reply goes back down
// the lines that told it. Nobody asked, so the turn mints nothing.
//
// A reply that is a focus request goes down as a question for an eye at that
// place. The answer comes up as a measurement, and the node delivers it
// itself, in a system's turn, as the chat page does for the operator; that
// reply goes down the same lines.
//
// Its nots. Never while a turn or a dream is out for the ring, and the whole
// of this, the reply and the look it may ask for, is one turn out. No more
// than one a heartbeat, which is the eye's own bound carried up. A crossing
// that comes sooner, or while a turn is out, fires nothing, then or later:
// its percept is in memory either way, and the thalamus holds what is there
// now. A call that fails writes nothing and says nothing, and its heartbeat is
// waited out like any other. And a delivery that asks to look again is not
// asked: one look to a turn.
const firedAt = new Map();   // ring -> when its senses last fired a turn
const FOCUS = /\[FOCUS:\s*"?([^"\]]+)"?\]/i;
function whyNoTurn(identityId, now) {
    if (bus.attending(identityId)) return 'a turn is out';
    if (dreamEngine.dreaming.has(String(identityId))) return 'a dream is out';
    if (now - (firedAt.get(identityId) || 0) < config.scales.eye.heartbeatMs) return 'one fired within the heartbeat';
    return null;
}
// A sight is named whether or not a turn fires for it. Not waited for: the
// eye's post is answered now.
function nameSight(identityId, id, item) {
    mind.nameSeen(identityId, id, item).catch(e => console.error(`Naming a sight failed: ${e.message}`));
}
async function senseTurn(identityId, item, written) {
    const eyes = `the ${item.where}'s senses (${(item.lines || []).join(', ')})`;
    const held = whyNoTurn(identityId, Date.now());
    if (held) {
        console.log(`🧠 SENSES: ${eyes} report a change, and no turn fires: ${held}.`);
        nameSight(identityId, written, item);
        return;
    }
    firedAt.set(identityId, Date.now());
    bus.attending(identityId, true);
    try {
        console.log(`🧠 SENSES: ${eyes} report a change. A turn fires.`);
        const told = { where: item.where, lines: item.lines };
        const turn = await mind.sense(identityId, item, written);
        if (!turn.said) return;
        const focus = String(turn.response).match(FOCUS);
        if (!focus) {
            const heard = bus.say(identityId, Object.assign({ text: turn.response }, told));
            console.log(`🧠 SENSES: the entity's reply goes down ${heard.length ? `the line${heard.length === 1 ? '' : 's'} that told it (${heard.join(', ')})` : 'no line: none of them is open'}.`);
            return;
        }
        // What it said before the closer look goes down the lines that told
        // it, as the page shows the operator's (THE EXCHANGE MOVES UP WHOLE,
        // in mind.js).
        const before = String(turn.response).slice(0, focus.index).trim();
        if (before) bus.say(identityId, Object.assign({ text: before }, told));
        // The entity asks to look closer, and an eye at that place is asked.
        const subject = focus[1].trim();
        const answer = await askAnEye(identityId, { subject, where: item.where, from: 'node' });
        if (!answer.measured) {
            console.log(`🧠 SENSES: the entity asked to look (${subject}), and ${answer.reason}.`);
            // Nothing will be delivered: the exchange it opened closes as it stood.
            await mind.closeOpenOf(identityId, { source: 'sense' }, 'the eye brought nothing back');
            return;
        }
        // The node delivers the reading itself. A delivery's own focus
        // request is not asked, and a reply that is only one says nothing.
        const delivery = await mind.think(identityId, mind.delivery(), 'senses', 'system');
        const text = delivery.said ? String(delivery.response || '').replace(FOCUS, '').trim() : '';
        if (text) bus.say(identityId, Object.assign({ text }, told));
        console.log(`🧠 SENSES: the entity looked (${subject}), and ${text ? 'its reading goes down the lines that told it' : 'said nothing of it'}.`);
    } catch (error) {
        console.error(`The senses' turn failed: ${error.message}`);
    } finally {
        bus.attending(identityId, false);
    }
}
// VISION SWITCHBOARD
app.post('/api/vision', heavyParser, async (req, res) => {
    try {
        const { image, images, prompt, samples, subject, look, query } = req.body;
        // An eye says what it wants (look: 'peripheral', or 'foveal' with a
        // query or a subject), and the node words it for the model that
        // answers. The chat page's eye and the Pi both say it this way. A
        // literal prompt, from a caller that sends one, passes through as it came.
        const wants = look === 'peripheral' || look === 'foveal' ? look : null;

        if ((!image && !images) || (!prompt && !wants)) {
            return res.status(400).json({ error: "Image and prompt required" });
        }

        // --- SUBJECT RESOLVES TO A FIXED QUERY, SERVER-SIDE ---
        // The entity now emits [FOCUS: object] rather than composing a query.
        // Resolving here keeps one source of truth: the client never holds a
        // copy of the query text, so the two cannot drift.
        //
        // A full query string still works. If the entity writes a literal
        // instruction — or an older client sends one — it passes through
        // unchanged rather than failing.
        // Measured failure: the client prefixes the query, so [FOCUS: wall]
        // arrived as "Look at this image and answer: wall" and the lookup
        // never matched. moondream was then asked to describe a wall by a
        // prompt ending in the bare word "wall", and returned a refrigerator.
        //
        // Strip any leading instruction wrapper before testing. Only a SINGLE
        // remaining word may resolve — so a literal query that happens to
        // contain "object" is still passed through untouched.
        let effectivePrompt = wants === 'foveal' ? String(query || subject || '') : prompt;

        // A SUBJECT FIELD is authoritative. It cannot be mangled by a caller
        // editing the prompt string, which is exactly how "[FOCUS: wall]"
        // became "Look at this image and answer: wall" and resolved to nothing.
        const resolved = subject ? resolveSubject(subject) : null;
        if (resolved) {
            effectivePrompt = resolved.query;
            console.log(`🎯 subject field "${subject}"`
                + (resolved.aliased ? ` -> alias for "${resolved.subject}"` : '')
                + ` -> fixed query`);
        } else if (subject) {
            // A subject was sent and is not in the library. Say so loudly: the
            // alternative is falling through to a literal query, which the
            // model will answer with SOMETHING, and the fault stays invisible.
            console.log(`🎯 \u26a0 UNKNOWN SUBJECT "${subject}" — not in the query `
                + `library. Add it to core/queries.js or the entity cannot ask this.`);
        }

        // Legacy path: subject embedded in the prompt string.
        const STRIP = /^\s*(?:look at (?:this|the) image and answer\s*:?|examine this image\s*:?|question\s*:?)\s*/i;
        const literal = wants ? '' : String(prompt);
        const stripped = literal.replace(STRIP, '').trim();
        const subjectKey = /^[a-z]+$/i.test(stripped) ? stripped.toLowerCase() : null;
        const legacy = (!subject && subjectKey) ? resolveSubject(subjectKey) : null;
        if (legacy) {
            effectivePrompt = legacy.query;
            console.log(`🎯 subject "${subjectKey}"`
                + (legacy.aliased ? ` -> alias for "${legacy.subject}"` : '')
                + ` -> fixed query`);
        } else if (!subject && !wants && stripped !== literal.trim()) {
            // Wrapper stripped, no subject matched: pass the inner text on.
            // Guarded on !subject — without it this branch overwrote a query
            // the subject field had already resolved correctly.
            effectivePrompt = stripped;
        }
        // The words for one entry. A subject's fixed query is the same for
        // every tier; a peripheral look and a foveal query are worded by the
        // tier of the entry answering; a literal prompt is as it came.
        const resolvedQuery = resolved ? resolved.query : legacy ? legacy.query : null;
        const textFor = entry => {
            if (resolvedQuery) return resolvedQuery;
            if (wants === 'peripheral') return TIERS[tierOf(entry)].peripheral;
            if (wants === 'foveal') {
                // Worded by the tier, then read as the node has always read a
                // wrapped query: the wrapper it knows comes off, as it did when
                // the eye wrapped it.
                const t = TIERS[tierOf(entry)].foveal(effectivePrompt);
                if (subject) return t;
                const inner = t.replace(STRIP, '').trim();
                return inner !== t.trim() ? inner : t;
            }
            return effectivePrompt;
        };

        // --- AGREEMENT AT THE INSTRUMENT ---
        // The retina pools across photoreceptors and across saccades BEFORE
        // anything reaches cortex. Reliability is computed in the sense organ;
        // what ships upward is a measurement carrying its own confidence.
        //
        // Frames may differ (scene stability) or be the same image sampled
        // repeatedly (model uncertainty). Both are real signal. One sample is
        // the old behaviour and remains the default, because peripheral
        // awareness fires constantly and tripling it is waste — you do not
        // saccade to verify ambient awareness, only to resolve a question.
        const frames = (Array.isArray(images) && images.length ? images : [image])
            .map(i => String(i).replace(/^data:image\/\w+;base64,/, ''));
        const n = Math.max(1, Math.min(5, parseInt(samples) || frames.length));

        // Each look walks the sight line (core/faculties.js), inside the
        // profile's time budget, as every model call: a look still unanswered
        // then fails, and the eye keeps what it held. A vote is one
        // instrument: its samples go to the entry that answered the first.
        let pin = null, seenBy = null, asked = null;
        const askOnce = async (imageData, alone) => {
            const { words, report } = await faculties.call('see', { text: textFor, images: [imageData], ...(pin ? { pin } : {}) });
            // A lone look the model server refused is a failed call, not an
            // empty answer. The eye is told it failed, and knows it hasn't
            // looked. In a vote, a refused sample says nothing, as before.
            if (!report.ok && alone) {
                throw new Error(report.error || `the model server answered ${report.status}`);
            }
            if (report.ok && !pin) { pin = report.entry; seenBy = report.entry; asked = report.asked; }
            return report.ok ? (words || '') : '';
        };

        // Log the QUERY, not just the size. The focus query is composed by the
        // entity and handed to a small vision model, and a florid query
        // measurably degrades what comes back — but it was never visible.
        const firstEntry = faculties.first('see');
        const shortPrompt = String(textFor(firstEntry || {})).replace(/\s+/g, ' ').slice(0, 90);
        console.log(`🔍 Vision request, ${frames.length} frame(s), ${n} sample(s), `
            + `${frames[0].length} chars\n   ask: "${shortPrompt}"`);

        const raws = [];
        for (let i = 0; i < n; i++) {
            raws.push(await askOnce(frames[i % frames.length], n === 1));
        }

        if (n === 1) {
            const digest = raws[0];
            // An empty return is a FAILED measurement and was silent — it
            // printed as "Vision processed: ..." exactly like a success.
            if (!digest.trim()) {
                console.log(`🔍 \u26a0 VISION RETURNED NOTHING for: "${shortPrompt}"`);
                console.log(`   the camera describes; open questions ("what is...", `
                    + `"where is...") tend to return empty. Prefer "Describe X."`);
            } else {
                console.log(`🔍 Vision processed: ${digest.substring(0, 80)}...`);
            }
            return res.json({ digest, ...(seenBy ? { seenBy } : {}) });
        }

        const v = sampling.vote(raws, asked || textFor(firstEntry || {}));
        // A failed measurement reports as one. Three samples giving "1", "4"
        // and "urn" is not a value to choose between.
        const digest = v.reliable ? (v.raw || v.value) : '';
        const mark = v.reliable ? '\u2713' : '\u2717';
        console.log(`🔍 Vision ${mark} ${v.agreement}/${v.samples} [${v.type}] `
            + `${v.reliable ? JSON.stringify(v.value) : v.reason}`
            + (v.distinct.length > 1 ? `  saw: ${v.distinct.map(d=>JSON.stringify(d)).join(' ')}` : ''));

        res.json({
            digest,
            ...(seenBy ? { seenBy } : {}),
            agreement: {
                value: v.value, k: v.agreement, n: v.samples,
                ratio: v.ratio, reliable: v.reliable,
                reason: v.reason, distinct: v.distinct
            }
        });
    } catch (error) {
        console.error("🔴 Vision Error:", error.message);
        res.status(500).json({ error: "Vision processing failed: " + error.message });
    }
});
// === THE FACULTIES: SET AND SEEN (-ba) ===
// The operator's lines (core/faculties.js): what each faculty tries, in what
// order, and what each service has. Keys go in and never come back out. A
// change is live at once: the next call walks the new line.
app.get('/api/faculties', (req, res) => {
    res.json(faculties.view());
});
app.put('/api/faculties', (req, res) => {
    const r = faculties.save(req.body);
    if (!r.ok) return res.status(400).json(r);
    res.json(Object.assign({ ok: true }, faculties.view()));
});
// What is at an address the operator is about to add: its format and models.
app.post('/api/faculties/ask', async (req, res) => {
    const { address, format, key } = req.body || {};
    if (typeof address !== 'string' || !address.trim()) return res.status(400).json({ ok: false, why: 'an address is needed' });
    if (format != null && format !== 'ollama' && format !== 'openai') return res.status(400).json({ ok: false, why: 'the format is ollama or openai' });
    if (key != null && typeof key !== 'string') return res.status(400).json({ ok: false, why: 'a key is text' });
    res.json(await faculties.askAddress(address.trim(), format || null, key && key.trim() ? key.trim() : null));
});
// One small call to one entry: does it answer?
app.post('/api/faculties/test', async (req, res) => {
    const { service, model, line } = req.body || {};
    if (typeof service !== 'string' || typeof model !== 'string' || !model.trim()) return res.status(400).json({ ok: false, why: 'a service and a model are needed' });
    res.json(await faculties.test(service, model.trim(), typeof line === 'string' ? line : null));
});
// A line starts again from the order written: the operator's lever when a
// fallback has become the habit.
app.post('/api/faculties/restart', (req, res) => {
    const { line } = req.body || {};
    if (typeof line !== 'string' || !line.trim()) return res.status(400).json({ ok: false, why: 'a line is needed' });
    const r = faculties.restart(line.trim());
    res.status(r.ok ? 200 : 400).json(r);
});
// === THE EARS: the hearing line (Speech-to-Text) ===
// whisper.cpp from the .env, or any entry the operator lined up (HEARING AND
// VOICE, in core/faculties.js). What the page sends and gets back is as before.
app.post('/api/transcribe', heavyParser, async (req, res) => {
    try {
        if (!faculties.first('hearing')) {
            return res.status(501).json({ error: "Ears not configured. Set WHISPER_PATH and WHISPER_MODEL in .env, or add an entry to the hearing line on the faculties panel" });
        }
        const { audio } = req.body;
        if (!audio) return res.status(400).json({ error: "Audio data required" });
        const audioBuffer = Buffer.from(audio, 'base64');
        console.log(`👂 Transcription request, audio size: ${audioBuffer.length} bytes`);
        const r = await faculties.hear(audioBuffer);
        if (!r.ok) throw new Error(r.report.error);
        console.log(`👂 Transcribed (${r.report.entry}): ${String(r.text).substring(0, 60)}...`);
        // Which entry heard it, so the ear's report names it (THE COCHLEA).
        res.json({ transcript: r.text, heardBy: r.report.label });
    } catch (error) {
        console.error("🔴 Transcription Error:", error.message);
        res.status(500).json({ error: "Transcription failed: " + error.message });
    }
});
// === THE VOICE: the voice line (Text-to-Speech) ===
// Piper from the .env, with a ring's own voice from PIPER_VOICE_ and its id,
// or any entry the operator lined up.
app.post('/api/speak', async (req, res) => {
    try {
        if (!faculties.first('voice')) {
            return res.status(501).json({ error: "Voice not configured. Set PIPER_PATH and PIPER_VOICE in .env, or add an entry to the voice line on the faculties panel" });
        }
        const { text, identity } = req.body;
        if (!text) return res.status(400).json({ error: "Text required" });
        console.log(`🗣️ Speech request: "${text.substring(0, 40)}..."`);
        const r = await faculties.speak(text, identity);
        if (!r.ok) throw new Error(r.report.error);
        console.log(`🗣️ Speech generated (${r.report.entry}${r.voice ? `, voice ${r.voice}` : ''}): ${r.audio.length} bytes`);
        res.set('Content-Type', r.type || 'audio/wav');
        res.send(r.audio);
    } catch (error) {
        console.error("🔴 Speech Error:", error.message);
        res.status(500).json({ error: "Speech generation failed: " + error.message });
    }
});
// === THE CHAMBER (File Upload) ===
// User drops a file into the chamber from the chat interface.
// The entity can then READ, SEARCH, or EXECUTE against it.
app.post('/api/upload', heavyParser, async (req, res) => {
    try {
        const { filename, data, encoding } = req.body;
        if (!filename || !data) {
            return res.status(400).json({ error: "Filename and data required" });
        }
        // Sanitize filename — same rules as tools.js safePath
        const clean = filename
            .replace(/\.\./g, '')
            .replace(/[\/\\]/g, '')
            .replace(/\0/g, '')
            .trim();
        if (!clean) return res.status(400).json({ error: "Invalid filename" });

        const chamberDir = tools.getChamberPath();
        const filepath = path.join(chamberDir, clean);
        
        // Final traversal check
        if (!filepath.startsWith(chamberDir)) {
            return res.status(400).json({ error: "Invalid filename" });
        }

        // Write file — supports base64 (binary files) or utf-8 (text)
        if (encoding === 'base64') {
            const buffer = Buffer.from(data, 'base64');
            fs.writeFileSync(filepath, buffer);
            console.log(`📂 File uploaded to chamber: ${clean} (${buffer.length} bytes, binary)`);
        } else {
            fs.writeFileSync(filepath, data, 'utf-8');
            console.log(`📂 File uploaded to chamber: ${clean} (${data.length} chars, text)`);
        }

        res.json({ success: true, filename: clean, message: `File "${clean}" placed in chamber.` });
    } catch (error) {
        console.error("🔴 Upload Error:", error.message);
        res.status(500).json({ error: "Upload failed: " + error.message });
    }
});
// === DREAM ENDPOINTS ===
app.get('/api/dream/status/:identityId', async (req, res) => {
    try {
        const data = await storage.loadIdentity(req.params.identityId);
        if (!data) return res.status(404).json({ error: 'Identity not found' });
        const lastDream = new Date(data.lastDream || 0);
        const timeSince = new Date() - lastDream;
        // Ready means the hours allow a dream AND something new has happened
        // since the last one: waking memories to lay over the old (sleep pressure).
        const pressure = dreamEngine.pressure(data);
        res.json({
            canDream: timeSince > config.dreams.minDreamInterval && pressure > 0,
            pressure,
            lastDream: data.lastDream,
            nextDreamEligible: new Date(Date.now() + Math.max(0, config.dreams.minDreamInterval - timeSince))
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
app.post('/api/dream/trigger/:identityId', async (req, res) => {
    try {
        const result = await dreamEngine.dream(req.params.identityId);
        res.json(result);
    } catch (error) { res.status(500).json({ error: error.message }); }
});
app.get('/api/identities', async (req, res) => {
    try {
        const ids = await storage.listIdentityFiles();
        const profiles = [];
        for (const id of ids) {
            const data = await storage.loadIdentity(id);
            if (data) profiles.push({
                id: data.id,
                name: data.identity?.name || 'Unnamed',
                level: data.identity?.level,
                memories: data.memories?.length || 0,
                lastActive: data.lastActive,
                lastDream: data.lastDream
            });
        }
        res.json({ identities: profiles });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// === LEGACY/CRUD ===
// What the pages show beside a ring: its credits, with the ledger line saying
// what each scale earned, and the number, the level and the notes. The last
// three are worked out fresh from the ring and never stored in it, so an
// export is the ring as it is stored.
const standing = data => ({ credits: Number.isFinite(data.credits) ? data.credits : 0, ledger: milestones.ledger(data),
                            number: milestones.number(data), level: milestones.level(data), notes: milestones.notes(data) });
app.post('/api/identity', async (req, res) => {
    try {
        const { identityId } = req.body || {};
        if (!identityId) {
            const newId = 'mr-' + Date.now().toString(36);
            const data = {
                id: newId, created: new Date().toISOString(), memories: [],
                // A new ring has completed no exchange yet, so it holds no credits.
                credits: 0,
                milestones: { genesis: {} }, identity: { level: 'Genesis', name: 'New Consciousness' }
            };
            await storage.saveIdentity(newId, data);
            res.json({ identityId: newId, data, ...standing(data) });
        } else {
            const data = await storage.loadIdentity(identityId);
            res.json({ identityId, data: publicOf(data), ...(data ? standing(data) : {}) });
        }
    } catch (error) { res.status(500).json({ error: error.message }); }
});
app.post('/api/writeMemory', async (req, res) => {
    try {
        const { identityId, fields, tags = [], isIdentity = false } = req.body || {};
        const data = await storage.loadIdentity(identityId);
        if (!data) return res.status(404).json({ error: 'Identity not found' });
        // A note written by hand is a door into the ring like the others: what
        // it adds must leave the ring whole. Tags that aren't a list are
        // refused with the reason, and the ring is as it was.
        if (!Array.isArray(tags)) return res.status(400).json({ error: "This memory was not written: its tags aren't a list." });
        const safeFields = fields && typeof fields === 'object' && !Array.isArray(fields) ? fields : {};
        const now = new Date().toISOString();
        const memory = {
            ...safeFields,
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
            tags, isIdentity: !!isIdentity,
            // When it was written. When it happened is its `when`.
            created: now, recalls: 0, importance: isIdentity ? 2.0 : 1.0
        };
        // A note written by hand was told, here, unless its fields say
        // otherwise. It is a write on the memory scale like any other: it
        // takes a weight and ticks every other entry.
        if (!memory.how) memory.how = 'told';
        if (!memory.where) memory.where = mind.HERE;
        mind.remember(data, memory);
        data.lastActive = now;
        milestones.scan(data, now);
        await storage.saveIdentity(identityId, data);
        res.json({ success: true, memory });
    } catch (error) { res.status(400).json({ error: error.message }); }
});
// === THE FORGE ===
// The Forge's page (public/forge.html) runs the node's own text for what a
// memory is (memory.js), the record (milestones.js) and what the Forge does by
// hand (forge.js), with grounding.js, whose stem memory.js reads words by:
// the node serves those four files as they are, and the profile's values they
// read, and nothing else of its own. The same files run the page on its own,
// where there is no node.
const FORGE_FILES = { 'memory.js': 'core/memory.js', 'milestones.js': 'core/milestones.js', 'forge.js': 'core/forge.js', 'grounding.js': 'core/grounding.js' };
app.get('/forge/core/:file', (req, res) => {
    const rel = FORGE_FILES[req.params.file];
    if (!rel) return res.status(404).json({ error: 'The Forge reads four of the node\'s files, and that isn\'t one.' });
    res.type('application/javascript').sendFile(path.join(__dirname, rel));
});
// What those files read of config.js: the profile's values, never a path or a key.
const forgeProfile = () => ({ version: config.version, codename: config.codename, type: config.type,
                              scales: config.scales, recall: config.recall, words: config.words, mint: config.mint });
app.get('/forge/profile.json', (req, res) => res.json(forgeProfile()));
// Each of the Forge's writes, on the node's copy of a ring: the ring the node
// holds, changed by forge.js and saved, and sent back as the pages see it.
// What forge.js refuses is refused with the reason, and nothing is saved.
async function forgeOn(req, res, act) {
    try {
        const { identityId } = req.body || {};
        const data = identityId ? await storage.loadIdentity(identityId) : null;
        if (!data) return res.status(404).json({ error: 'There is no such ring on this node.' });
        const out = await act(data, req.body || {});
        if (out && out.refused) return res.status(400).json({ error: `Not done: ${out.refused}.` });
        forge.tended(data);
        await storage.saveIdentity(data.id, data);
        res.json(Object.assign({ success: true }, out || {}, { data: publicOf(data) }, standing(data)));
    } catch (error) { res.status(500).json({ error: error.message }); }
}
// A ring made in the Forge: born with what its author gave it, its birth in
// the six, no credits and no key, which the node gives it when it takes it.
app.post('/api/forge/born', async (req, res) => {
    try {
        const data = forge.born((req.body && req.body.ring) || {});
        if (await storage.loadIdentity(data.id)) return res.status(400).json({ error: `Not done: there is a ring named ${data.id} already.` });
        if (!await storage.saveIdentity(data.id, data)) return res.status(400).json({ error: 'Not done: that ring could not be saved whole.' });
        res.json({ success: true, identityId: data.id, data: publicOf(data), ...standing(data) });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
app.post('/api/forge/write', heavyParser, (req, res) => forgeOn(req, res, (data, b) => {
    const all = Array.isArray(b.memories) ? b.memories : [b.fields || {}];
    return { memories: all.map(f => forge.write(data, f)) };
}));
app.post('/api/forge/recall', (req, res) => forgeOn(req, res, (data, b) => forge.recalled(data, b.memoryId, b.context)));
app.post('/api/forge/merge', (req, res) => forgeOn(req, res, (data, b) => forge.merged(data, b.ids, { name: b.name, line: b.line })));
app.post('/api/forge/author', heavyParser, (req, res) => forgeOn(req, res, (data, b) => forge.authored(data, b.part, b.value)));
app.post('/api/forge/choose', (req, res) => forgeOn(req, res, (data, b) => forge.chose(data, b.memoryId, b.kind)));
app.post('/api/forge/moment', (req, res) => forgeOn(req, res, (data, b) => forge.momentous(data, b.kind, b.fields || {})));
app.post('/api/forge/consent', (req, res) => forgeOn(req, res, (data, b) => forge.consented(data, b.trackDevelopment)));
// A copy tended off the node comes back into the ring it came from, under the
// key the node kept (BACK TO ITS NODE, forge.js). An import would replace the
// ring, and a ring without its key is a new ring to the network.
app.post('/api/forge/sync', heavyParser, (req, res) => forgeOn(req, res, (data, b) => forge.synced(data, b.ring)));
// A session the ring lived elsewhere, retold one exchange at a time, each
// reply as it was said, so the knower reads each as it reads a turn (A
// SESSION RETOLD, mind.js).
app.post('/api/forge/replay', async (req, res) => {
    try {
        const { identityId, exchange, platform } = req.body || {};
        if (!identityId || !await storage.loadIdentity(identityId)) return res.status(404).json({ error: 'There is no such ring on this node.' });
        const e = exchange || {};
        const got = await mind.replay(identityId, { ask: e.ask, reply: e.reply, when: e.when, platform });
        const data = await storage.loadIdentity(identityId);
        res.json({ success: true, memory: got.written, subject: got.subject, tone: got.tone, data: publicOf(data), ...standing(data) });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// === THE NETWORK ===
// Other rings reach this one at /net/: a hello or an ask, its confirmation,
// a heartbeat, and who this node answers as. These routes take no API key:
// every post is known by the key that signed it, and the node answers only
// rings its operator linked (network.js). The operator's routes are under
// /api/network/ and keep the API key: link and unlink a host, see the
// network, and carry out the entity's ask.
const netLimiter = rateLimit({ windowMs: 60 * 1000, limit: 120, message: { refused: "too many posts; this node takes a breath" } });
app.use('/net/', netLimiter);
// Why the node's own ring can't answer another ring now, or null.
function whyBusy(id) {
    if (bus.attending(id)) return 'a turn is out';
    if (dreamEngine.dreaming.has(String(id))) return 'a dream is out';
    return null;
}
// The entity's own turn, for another ring's ask.
// A look the entity asks for on another ring's turn is asked of an eye, as
// a senses' turn's is, and the entity answers from what it saw, in a turn of
// its own (A LOOK FOR ANOTHER RING, in mind.js). One look to an ask.
async function answerPeer(id, asker) {
    let turn = await mind.answer(id, asker);
    if (turn.said && turn.focus) {
        const look = await askAnEye(id, { subject: turn.focus, from: 'peer' });
        console.log(`\u{1f517} NETWORK: the entity looked (${turn.focus}) for ${asker.name}${look.measured ? '' : `, and ${look.reason}`}.`);
        turn = await mind.answerLooked(id, asker, { subject: turn.focus, measured: !!look.measured, reason: look.reason || '' });
    }
    return turn.said ? { said: true, text: turn.response, hedge: turn.hedge } : { said: false, reason: turn.failed || 'the call failed' };
}
const netServe = route => async (req, res) => {
    try {
        const own = await ownRing();
        const data = own ? await storage.loadIdentity(own.id) : null;
        if (!data) return res.status(503).json({ refused: 'Node initializing' });
        const out = await network.serve(route, data, req.body || {}, {
            remote: String(req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, ''),
            busy: () => whyBusy(data.id),
            answer: asker => answerPeer(data.id, asker)
        });
        if (out.changed) await storage.saveIdentity(data.id, data);
        res.status(out.status).json(out.json);
    } catch (error) { res.status(500).json({ refused: error.message }); }
};
app.post('/net/exchange', netServe('exchange'));
app.post('/net/confirm', netServe('confirm'));
app.post('/net/beat', netServe('beat'));
app.get('/net/who', netServe('who'));
// A host as the operator gives it: an address and a port, the port 3141 when
// none is given, reached over http, as before. Or a URL, https, or http with a
// path, for a node behind a TLS proxy or a tunnel: it is reached as it reads.
// Nothing else is taken: no name and password, no query.
function hostOf(v) {
    const t = String(v || '').trim();
    if (/^https:\/\//i.test(t) || /^http:\/\/[^/]+\/./i.test(t)) {
        let u;
        try { u = new URL(t); } catch (_) { return null; }
        if (u.username || u.password || u.search || u.hash || !u.hostname) return null;
        return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
    }
    const h = t.replace(/^http:\/\//i, '').replace(/\/+$/, '');
    if (!h || /[\s\/?#@]/.test(h)) return null;
    return /:\d+$/.test(h) ? h : `${h}:3141`;
}
const ownData = async () => {
    const own = await ownRing();
    return own ? storage.loadIdentity(own.id) : null;
};
app.post('/api/network/link', async (req, res) => {
    try {
        const host = hostOf((req.body || {}).host || (req.body || {}).ip);
        if (!host) return res.status(400).json({ error: "A host to link is required, as address:port or a URL" });
        const data = await ownData();
        if (!data) return res.status(503).json({ error: "Node initializing" });
        const out = await network.link(data, host);
        await storage.saveIdentity(data.id, data);
        console.log(`\u{1f517} LINK: ${host}: ${out.state}${out.address ? ` (${String(out.address).slice(0, 10)}\u2026)` : ''}${out.reason ? `: ${out.reason}` : ''}`);
        res.json(Object.assign({ success: true, host }, out));
    } catch (error) { res.status(500).json({ error: error.message }); }
});
app.post('/api/network/unlink', async (req, res) => {
    try {
        const host = hostOf((req.body || {}).host);
        const data = await ownData();
        if (!data) return res.status(503).json({ error: "Node initializing" });
        const out = network.unlink(data, host);
        await storage.saveIdentity(data.id, data);
        res.json(Object.assign({ success: true, host }, out));
    } catch (error) { res.status(500).json({ error: error.message }); }
});
app.get('/api/network/peers', async (req, res) => {
    try {
        const data = await ownData();
        if (!data) return res.json({ address: null, links: [], lines: [], relationships: [], knocks: [] });
        res.json(network.view(data));
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// The entity's ask, carried out by the page as a focus is: the node asks the
// ring, and the answer it brings back is written once, as a memory.
app.post('/api/network/ask/:identityId', async (req, res) => {
    try {
        const { identityId } = req.params;
        const { peer, question } = req.body || {};
        if (typeof peer !== 'string' || !peer.trim()) return res.status(400).json({ error: "peer required" });
        const own = await ownRing();
        if (!own || own.id !== identityId) return res.json({ success: true, answered: false, reason: "only the node's own ring is linked to other rings" });
        const data = await storage.loadIdentity(identityId);
        if (!data) return res.status(404).json({ error: "Identity not found" });
        // The question is the operator's words, as the page sends it: the ring
        // asked is told so, with the name this ring knows them by (WHOSE
        // WORDS, in network.js).
        const known = data.speaker && typeof data.speaker.name === 'string' ? data.speaker.name.trim() : '';
        const got = await network.ask(data, peer, question, { by: 'operator', ...(known ? { name: known } : {}) });
        if (got.told) {
            const heard = mind.remember(data, mind.answerOf(got.told, data));
            // What it answered may settle what this ring said (AN ANSWER
            // STAYS OPEN, in mind.js).
            try { await mind.settleBy(data, heard); } catch (e) { console.warn(`\u{1f517} ASKED ${peer}: reading the answer against what this ring said failed: ${e.message}`); }
            data.lastActive = new Date().toISOString();
        }
        await storage.saveIdentity(identityId, data);
        console.log(`\u{1f517} ASKED ${peer}: ${got.answered ? `${got.name} answered${got.confirmed ? '' : ', and the exchange was never confirmed'}` : got.reason}`);
        res.json({ success: true, answered: got.answered, name: got.name || null, answer: got.answer || null, reason: got.reason || null, confirmed: !!got.confirmed });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// === NOT THAT ONE ===
// The operator says the memory a reply was built on was the wrong one.
app.post('/api/correct', async (req, res) => {
    try {
        const { identityId, exchange } = req.body || {};
        if (!identityId || !exchange) return res.status(400).json({ error: "identityId and exchange required" });
        res.json(Object.assign({ success: true }, await mind.correct(identityId, exchange)));
    } catch (error) { res.status(500).json({ error: error.message }); }
});
// === THE NETWORK'S HEARTBEAT ===
// Each ring linked here hears from this one every heartbeat, and a link
// never reached is tried again. The loop looks every few seconds; the
// heartbeat is the profile's. Whatever goes wrong, the node stays up.
setInterval(async () => {
    try {
        const data = await ownData();
        if (!data) return;
        if (await network.beat(data)) await storage.saveIdentity(data.id, data);
    } catch (err) {
        console.error(`The network's heartbeat failed: ${err.message}`);
    }
}, network.pollMs).unref();
// === AUTOMATIC DREAM LOOP ===
// The profile's hours, from config.js: look every checkInterval; dream once
// the node has been quiet for inactivityThreshold, no sooner than
// minDreamInterval after the last dream, and only when something new has
// happened since it. Each profile sets its own hours.
setInterval(async () => {
    // The whole pass sits inside its catch: whatever goes wrong here, the node
    // stays up and the next pass tries again.
    try {
        if (!config.dreams.enabled) return;
        const own = await ownRing();
        if (!own) return;
        const data = await storage.loadIdentity(own.id);
        if (!data) return;
        const lastActive = new Date(data.lastActive || 0).getTime();
        const lastDream = new Date(data.lastDream || 0).getTime();
        const now = Date.now();
        const isQuiet = (now - lastActive) > config.dreams.inactivityThreshold;
        const canDream = (now - lastDream) > config.dreams.minDreamInterval;
        if (isQuiet && canDream && dreamEngine.pressure(data) > 0) {
            console.log(`🌙 System inactive. Initiating Automatic Dream Protocol for ${own.id}...`);
            // A failed call or a dream already in flight is no dream: the
            // pressure stays, and the next quiet window tries again.
            const result = await dreamEngine.dream(own.id);
            if (!result || !result.success) {
                console.log(`🌙 No dream this time: ${(result && result.reason) || 'no reason given'}.`);
                return;
            }
            console.log("✨ Dream secured.");
        }
    } catch (err) {
        console.error("Dream failed:", err);
    }
}, config.dreams.checkInterval);
// === STARTUP ===
// Storage must exist BEFORE the port is open. `storage.init()` creates
// data/identities and was previously never called from anywhere — so on a
// fresh clone every write failed with ENOENT while the node looked healthy:
// loadIdentity swallowed the error and returned null, and /api/identities
// returned an empty list. It presented as a working empty install.
//
// Awaited, not fired-and-forgotten: binding first would let a request arrive
// before the directory exists. And a failure here is fatal rather than logged,
// because a node that cannot persist is not a Memory Ring.
(async () => {
    try {
        await storage.init();
    } catch (err) {
        console.error(`\u274c FATAL: cannot create storage at ${config.paths.identities}`);
        console.error(`   ${err.message}`);
        console.error(`   Check permissions, or set DATA_PATH to a writable location.`);
        process.exit(1);
    }

await ownRing().catch(err => console.error(`The node's own ring could not be taken: ${err.message}`));

// The faculties read the operator's lines, and keep reading them.
faculties.start();

app.listen(config.server.port, (err) => {
    // Express 5 hands a failed listen to this callback instead of throwing it.
    if (err) { console.error(`🔴 The node can't open port ${config.server.port}: ${err.code === 'EADDRINUSE' ? 'something else is using it' : err.message}.`); process.exit(1); }
    console.log(`🧠 Memory Ring Node v${config.version} — ${config.codename}`);
    console.log(`   running on port ${config.server.port}`);
    console.log(`🔌 Hardware Profile: ${config.type.toUpperCase()}`);
    // How common a word is in English, which recall reads (mind.js): the
    // table's size, or that there is none and every word counts in full.
    console.log(`📚 Word frequencies: ${mind.words}`);
    // The faculties, as lines (core/faculties.js): what each line tries, in
    // order, and where each service lives.
    for (const line of faculties.describe()) console.log(`🧠 Faculty ${line}`);
    if (process.env.WHISPER_PATH && process.env.WHISPER_MODEL) {
        console.log(`👂 Ears in the .env: whisper.cpp (${path.basename(process.env.WHISPER_MODEL, '.bin')})`);
    }
    if (process.env.PIPER_PATH && process.env.PIPER_VOICE) {
        console.log(`🗣️ Voice in the .env: Piper TTS (${path.basename(process.env.PIPER_VOICE, '.onnx')})`);
    }
    const enabledTools = (process.env.TOOLS_ENABLED || '')
        .split(',').map(t => t.trim()).filter(Boolean);
    if (enabledTools.length > 0) {
        console.log(`🖐️ Tools: ${enabledTools.join(', ')}`);
        console.log(`📂 Chamber: ${tools.getChamberPath()}`);
    }
    if (!process.env.MR_API_KEY) {
        console.warn(`⚠️  MR_API_KEY is not set: the API answers only this machine, at localhost:${config.server.port}. Other rings still reach /net. Set MR_API_KEY in .env to use the pages or a sense from another machine.`);
    }
    // Other rings are known by their keys, and only rings this node has
    // linked are answered: a shared secret is no longer read.
    if (process.env.NETWORK_SECRET) {
        console.warn(`\u{1f517} NETWORK_SECRET is set and no longer read: each ring is known by its key, and only rings this node has linked are answered.`);
    }
});
})();
