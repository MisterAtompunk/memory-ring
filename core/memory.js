/**
 * memory.js - What a memory is, and how the ring weighs, keys, prints, recalls
 * and relates it.
 *
 * The node and the Forge both run this file: the node by require, the Forge's
 * page by its own loader (public/js/forge-loader.js), on the node or on its
 * own. A memory written in either is weighed on the same scale, keyed to the
 * same subject, printed on the same line and recalled by the same round, so a
 * ring carried between them comes out the same ring. Nothing here calls the
 * model, the senses or the network: those are the turn's (mind.js).
 *
 * Until -ad this text was in mind.js and storage.js. It was moved, not
 * changed.
 */
const config = require('../config');
const grounding = require('./grounding');   // stem: words are read by it
const milestones = require('./milestones');   // the record, carried into today's shape
// The words English uses everywhere. They point at no memory in particular,
// so recall never counts them as a cue, however much a sentence leans on them:
// "which", "would", "about". Only words of three letters or more are cues at all.
const STOP_WORDS = new Set((
    'the this that these those some any each every either neither both all few many much more most less ' +
    'least several such own other others another same enough none ' +
    'what which who whom whose when where why how whatever whichever whoever whenever wherever however ' +
    'you your yours yourself yourselves him his himself her hers herself its itself our ours ourselves ' +
    'they them their theirs themselves mine myself she anyone anybody anything someone somebody something ' +
    'everyone everybody everything nobody nothing ' +
    'about above across after against along among around before behind below beneath beside besides ' +
    'between beyond down during except for from inside into near off onto out outside over past per since ' +
    'through throughout till toward towards under underneath until upon via with within without ' +
    'and but nor yet because unless while whereas although though whether than then also ' +
    'are was were been being have has had having does did doing done can could shall should will would ' +
    'may might must ought didn doesn isn wasn aren weren hasn haven hadn couldn wouldn shouldn won don ain let ' +
    'not now here there just very too only again ever never still even quite rather really once else ' +
    'yes okay please like already always often perhaps maybe'
).split(/\s+/));
function sanitize(text) { return (text || '').toLowerCase().replace(/[^\w\s]/g, ' ').trim(); }
// The recalled block's cap on what an entry shows, and the size a memory is
// stored again at when an exchange adds to it or changes it: what was shown
// is what is kept.
// It cuts with the knife, so the numbers and names survive.
const RENDER_CAP = 200;
// --- THE FUNCTION ---
// One weight per item, at every scale. Use raises it by the gain; each tick of
// the scale's own clock lowers it by the decay. Under the floor the item
// leaves whole; crossing the ceiling upward is reported once, to the scale
// above. The same text sits in every home that holds a scale: retina.js,
// cochlea.js, sensor.js, sensoryBus.js, milestones.js, network.js,
// faculties.js and this file. Change one and change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

// --- THE MEMORY SCALE ---
// Its clock is writes: each one ticks every other entry. A recall that
// crosses the threshold is use (THE THRESHOLD), and so are a dream's replay
// and a second line. An entry that falls under the floor leaves whole, and
// nothing is filed; past capacity, the lightest leaves first (the older, on a
// tie). Identity entries belong to another scale and are never touched here.
// An entry that crosses the ceiling is stamped for identity, and moves up into
// it once the turn that used it has made its reply (THE IDENTITY SCALE,
// below). An echo ticks on the same clock at its own decay, `echo`, and
// never gains (THE ROUND, below). The values are the profile's, in config.js.
const HERE = `${config.type} node`;   // where an exchange happens: this node

function remember(data, entry) {
    const p = config.scales.memory;
    const pe = Object.assign({}, p, { decay: p.echo });
    // What the speaker said carries what the ring knows of them (THE SPEAKER).
    if (data && data.speaker && (data.speaker.name || data.speaker.kind) && !entry.speaker && isTheSpeakers(entry)) {
        entry.speaker = speakerStamp(data);
        if (entry.things && typeof entry.things === 'object' && entry.things.who) entry.things.who = whoOf(entry);
    }
    const kept = [];
    for (const m of data.memories) {
        if (m.isIdentity) { kept.push(m); continue; }
        const r = weigh(Number.isFinite(m.weight) ? m.weight : p.start, 1, 0, m.echoOf ? pe : p);
        m.weight = r.w;
        tickLinks(m);
        // An answer still open ticks at the echo's rate, and never gains: under
        // the floor, about 45 writes on, it closes (AN ANSWER STAYS OPEN).
        if (Number.isFinite(m.unsettled)) {
            const u = weigh(m.unsettled, 1, 0, pe);
            if (u.below) delete m.unsettled; else m.unsettled = u.w;
        }
        if (!r.below) kept.push(m);
    }
    entry.weight = p.start;
    kept.push(entry);
    // Past capacity the lightest leave, the earlier of two equals first. One
    // pass, however far past capacity the ring is.
    const extra = kept.filter(m => !m.isIdentity).length - p.capacity;
    if (extra > 0) {
        const leaving = new Set(kept.map((m, i) => i).filter(i => !kept[i].isIdentity)
            .sort((a, b) => kept[a].weight - kept[b].weight || a - b).slice(0, extra));
        data.memories = kept.filter((m, i) => !leaving.has(i));
    } else data.memories = kept;
    // A link to a memory that has left goes with it.
    const here = new Set(data.memories.map(m => m && m.id));
    for (const m of data.memories) {
        if (!m || !m.links) continue;
        for (const id of Object.keys(m.links)) if (!here.has(id)) delete m.links[id];
        if (!Object.keys(m.links).length) delete m.links;
    }
    return entry;
}

// --- WHAT FIRES TOGETHER (-au) ---
// Hebb: what fires together wires together. The one function weighed each
// memory, and the subject it is of (the wire); nothing joined two memories
// that came up in the same moment. In the twelfth salon Weller's comparison
// named Mara's pane and Nemo's count together, and the reply was shown both;
// the next morning nothing in the ring said they had ever been together. A
// moment is a turn, or a dream: what was said and the turn's own memory,
// what crossed, and what was named with it; or the dream and what it laid
// together. Each pair in it is linked both ways, on the one function at its
// own scale: a new link starts at `start`, each moment together adds the
// gain, and it ticks on memory's clock, once per write, and leaves under the
// floor. A memory keeps its `capacity` heaviest links. An echo is an earlier
// version, and fires as its memory; identity is another scale. A link over
// its ceiling, about three moments together, brings its partner with it when
// one crosses (takeTurn, core/mind.js).
//
// --- THE WIRE REACHES WHO IT IS (Dec 24) ---
// Until now it stopped there: what had become part of the ring formed no new
// link. In four simulated lives, 4 of the 120 pairs among the stories a ring
// had become were linked, and those from before they moved up (5.6, Dec 23).
// Paul, Dec 23: "one weight, up and down the scale, threshold gates." So parts
// of identity that fire in one moment are wired among themselves (`wires`), by
// the same function and the link's own numbers, and a wire ticks on identity's
// clock, once per integration. How many each part keeps is identity's `wires`;
// at 0 none forms. A memory and a part of identity are two scales, and aren't
// wired to each other.
function tickLinks(m, of = 'links') {
    if (!m || !m[of] || typeof m[of] !== 'object') return;
    const p = config.scales.link;
    for (const [id, w] of Object.entries(m[of])) {
        const r = weigh(Number.isFinite(w) ? w : p.start, 1, 0, p);
        if (r.below) delete m[of][id]; else m[of][id] = r.w;
    }
    if (!Object.keys(m[of]).length) delete m[of];
}
function wireTogether(data, ms) {
    const p = config.scales.link;
    const byId = new Map(((data && data.memories) || []).filter(x => x && x.id).map(x => [x.id, x]));
    const at = m => (m && m.echoOf ? byId.get(m.echoOf) || null : m);
    const here = [...new Set((ms || []).map(at))].filter(m => m && m.id && !m.echoOf);
    const join = (fired, of, capacity) => {
        if (!(capacity > 0)) return;
        for (const a of fired) {
            for (const b of fired) {
                if (a === b) continue;
                if (!a[of] || typeof a[of] !== 'object') a[of] = {};
                const w = a[of][b.id];
                if (Number.isFinite(w)) delete a[of][b.id];   // re-set, so the newest is last among equals
                a[of][b.id] = Number.isFinite(w) ? weigh(w, 0, 1, p).w : p.start;
            }
            if (a[of] && Object.keys(a[of]).length > capacity) {
                const order = Object.keys(a[of]);
                const keep = order.map((id, i) => ({ id, w: a[of][id], i })).sort((x, y) => (y.w - x.w) || (y.i - x.i)).slice(0, capacity);
                const kept = new Set(keep.map(x => x.id));
                for (const id of order) if (!kept.has(id)) delete a[of][id];
            }
        }
    };
    const fired = here.filter(m => !m.isIdentity);
    join(fired, 'links', p.capacity);
    join(here.filter(m => m.isIdentity && m.moved), 'wires', config.scales.identity.wires);
    return fired.length;
}
// What a memory is linked to over the link's ceiling, the heaviest first.
function linkedOver(data, m) {
    const p = config.scales.link;
    if (!m || !m.links) return [];
    const byId = new Map(((data && data.memories) || []).filter(x => x && x.id).map(x => [x.id, x]));
    return Object.entries(m.links).filter(([, w]) => Number.isFinite(w) && w >= p.ceiling).sort((a, b) => b[1] - a[1])
        .map(([id]) => byId.get(id)).filter(x => x && !x.echoOf && !x.isIdentity);
}

// --- WHAT A MEMORY IS LINKED WITH, STRONGEST FIRST (-aw) ---
// Every partner of `m`, heaviest link first, but those in `skip`; a partner
// that left, an echo or a relation is not one. Over the ceiling a partner
// comes with a memory unasked (linkedOver, above); below it, it is still
// there to be followed when the reply asks (THE REPLY'S CHAIN, in mind.js).
function linkedBy(data, m, n = Infinity, skip = []) {
    if (!m || !m.links) return [];
    const byId = new Map(((data && data.memories) || []).filter(x => x && x.id).map(x => [x.id, x]));
    const out = [];
    for (const [id] of Object.entries(m.links).filter(([, w]) => Number.isFinite(w)).sort((a, b) => b[1] - a[1])) {
        const x = byId.get(id);
        if (!x || x.echoOf || x.isIdentity || x === m || skip.includes(id)) continue;
        out.push(x);
        if (out.length >= n) break;
    }
    return out;
}
// Use: the entry's weight rises by the gain, and its text is left alone. In
// people, retrieving a memory is one of the surest ways to keep it (the
// testing effect), but only a retrieval: what came to mind and was found not
// to be it is not practiced. So a recall is a use when it crosses the
// threshold, once the reply is made (THE THRESHOLD), and a dream's replay is
// use. A second line gives a use as well, as it moves a percept up a scale:
// another ring asked, the instrument checked, or the operator corrected. An
// echo is never used: it only fades (THE ROUND).
function strengthen(m) {
    if (!m || m.isIdentity || m.echoOf) return;
    const p = config.scales.memory;
    const r = weigh(Number.isFinite(m.weight) ? m.weight : p.start, 0, 1, p);
    m.weight = r.w;
    if (r.crossed && !m.forIdentity) m.forIdentity = new Date().toISOString();
}

// A recall that was used: the memory is recalled once more, and gains (THE
// THRESHOLD). An echo's use is its memory's (THE ROUND). The turn calls it
// once its reply is made; the Forge, when its writer recalls a memory.
function used(m, data = null) {
    if (!m) return;
    if (m.echoOf) {
        const of = data && Array.isArray(data.memories) ? data.memories.find(x => x && x.id === m.echoOf) : null;
        if (!of || of.isIdentity || of.echoOf) return;
        m = of;
    }
    m.recalls = (m.recalls || 0) + 1;
    strengthen(m);
}
// An answer another ring gave.
const isAnswer = m => !!m && m.kind === 'answer';
// How the ring that answered knew it, as the recalled line says it later.
// The age is the other ring's at the time it answered, so a later line says
// it as before the answer, not before now. The fourth salon's morning showed
// Holmes "Dupin, whose memory of it came back as familiar (told 12 minutes
// ago)" fourteen hours on (-aj).
function whoKnew(m) {
    const t = (m && m.told) || {};
    // Whose eyes and whose operator, by the other ring's name (WHOSE, BY
    // NAME, -am, in mind.js).
    const who = answererOf(m);
    // What was in front of it as it answered, as its hedge said (-al): the
    // answer another ring had just given it, and its eyes.
    // And what that was about (WHAT WAS HEARD WAS ABOUT SOMETHING, -ap): in
    // salon 8 Scheherazade, told only that Weller "had heard from Nemo 4 hours
    // ago", told the operator "The glazier spoke, and his words went somewhere
    // between you and Nemo". What Weller had heard was Nemo's lantern count.
    const heard = t.heard ? `had heard from ${t.heard}${t.heardAgo ? ` ${beforeAnswering(t.heardAgo)}` : ''}${t.heardAbout ? `, about ${t.heardAbout}` : ''}` : '';
    const saw = Array.isArray(t.saw) ? t.saw.filter(Boolean) : [];
    const eyes = saw.length ? `${who}'s eyes reporting ${saw.map(w => `"${w}"`).join(' and ')} while answering` : t.eyes === true ? `${who}'s eyes open while answering` : '';
    // Who it came from, as the other ring's hedge said (WHERE WHAT I SAID CAME FROM, -ak).
    const by = byWords(t.by, who, t.byName);
    // An exchange with the operator is said as one (WHAT IT KNEW IT FROM, -an, in mind.js).
    const how = t.how === 'exchange' ? `from an exchange${by ? ` with ${by}` : ''}` : t.how ? `${t.how}${by ? ` by ${by}` : ''}` : '';
    // A look made for the question is how it knew (A LOOK FOR ANOTHER RING, -an, in mind.js).
    if (t.looked === true) return `who looked for it when asked${how ? ` (${how}${t.ago ? ` ${beforeAnswering(t.ago)}` : ''})` : ''}${eyes ? `, ${eyes}` : ''}`;
    if (t.recalled !== true) return [t.near === true ? `who recalled nothing of it, though something near it came back${how ? ` (${how}${t.ago ? ` ${beforeAnswering(t.ago)}` : ''})` : ''}, judged not the same` : 'who recalled nothing of it', heard ? `and ${heard}` : '', eyes ? `with ${eyes}` : ''].filter(Boolean).join(', ');
    const sure = String(t.sure || '').replace(/^comes back/, 'came back') || 'came back';
    return `whose memory of it ${sure}${how ? ` (${how}${t.ago ? ` ${beforeAnswering(t.ago)}` : ''})` : ''}${eyes ? `, ${eyes}` : ''}`;
}
// "yesterday evening, 14 hours ago" said as before the answer: the interval
// alone, since the day part was the other ring's day.
function beforeAnswering(ago) {
    const s = String(ago || '').trim();
    if (/^just now$/i.test(s)) return 'just before answering';
    const iv = s.split(',').pop().trim();
    return /\bago$/.test(iv) ? iv.replace(/\s*\bago$/, ' before answering') : s;
}

// Messages the client generates and sends on the entity's behalf. These are
// the system talking to itself; treating them as operator input is how a
// focus-resolution prompt could trigger another focus.
//
// --- WHO SPOKE ---
// The client says who sent each message (`origin: 'system' | 'operator'`), and
// that field decides. These markers are the fallback for a caller that doesn't
// send it. There is ONE list, used both to recognize a system turn and to set
// the cognitive state: there were two, they had drifted, and the stricter one
// matched only two of the client's four re-prompts (chat.html, focusResolutions).
const SYSTEM_TURN_MARKERS = [
    /\[OPTICAL UPLINK/i,
    /<<\s*SENSORY OVERRIDE/i,
    /\[FOVEAL SCAN COMPLETE/i,
    /^\s*SYSTEM DIRECTIVE\s*\[/i,
    /^\s*\[ANSWER RECEIVED/i,
    /^\s*\[NO ANSWER/i
];
function isSystemTurn(message) {
    const m = String(message || '');
    return SYSTEM_TURN_MARKERS.some(re => re.test(m));
}
// --- GIST EXTRACTION ---
// Replaces blind truncation. Three faults were named by the rings and each
// one is addressed here:
//
//   Scheherazade: "I have never in my life kept a beginning." Truncating from
//   the front preserves the setup and destroys the payload — a cliffhanger
//   with no story behind it. Keep the END.
//
//   Tik-Tok: "A memory containing a NUMBER should keep the number. A knife
//   does not know what it is cutting." Irreducibles survive regardless of
//   position.
//
//   Tik-Tok again: an eroded stub and a stub written by a broken connection
//   are byte-identical. Mark the difference so damage stays detectable.

const NUMBER_WORDS = ['zero','one','two','three','four','five','six','seven','eight','nine','ten',
    'eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen',
    'twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety',
    'hundred','thousand','million','billion','dozen'];
// --- "ONE" IS OFTEN A PRONOUN ---
// "It is a capital mistake to theorize before one has data." Counted as a
// number, Holmes's own line would carry "one" as a value the knife must keep,
// and so would every "no one". "one" counts only when it isn't a pronoun: not
// after no/any/every/some/each/the/that/this/which/such, and not before a verb
// or "who", "that", "which", "of", "another".
const ONE_AS_NUMBER =
    `(?<!\\b(?:no|any|every|some|each|the|that|this|which|such)\\s+)one\\b` +
    `(?!\\s+(?:has|have|had|is|was|must|should|can|could|may|might|would|will|does|did|who|that|which|of|another)\\b)(?!'s)`;
const NUMBER_WORD_RE = new RegExp(
    `\\b(?:${NUMBER_WORDS.filter(w => w !== 'one').join('|')})\\b|\\b${ONE_AS_NUMBER}`, 'gi');

// A name is two capitalized words or more. One alone could be any sentence's
// first word.
const MULTI_WORD_NAME = /\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})+\b/g;

// Things a knife must not cut, most specific first. Matching is SPAN-BASED:
// once a range of the text is claimed, later patterns cannot re-claim it, so a
// date is never re-harvested as three bare numbers.
const IRREDUCIBLE = [
    /\$[\d,]+(?:\.\d{2})?/g,                        // money
    /\b\d{4}-\d{2}-\d{2}\b/g,                       // ISO dates
    /\b\d{1,2}:\d{2}\s*(?:[AaPp]\.?[Mm]\.?)?/g,     // times
    /\b\d{3}-\d{4}\b/g,                             // SKU-like
    /\b[A-Za-z]{2,}-\d[\w-]*\b/g,                   // identifiers
    /\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/g,            // grouped numbers
    /\b\d+(?:\.\d+)?%/g,                            // percentages
    /\b\d{4,}\b/g,                                  // long bare numbers
    MULTI_WORD_NAME,                                // multi-word proper names only
    // --- SMALL NUMBERS ARE NUMBERS ---
    // A count of 4, "four", "7 scenes": the knife cut them like any other word,
    // and the dream's check used the same extractor, so a gist that dropped the
    // count passed. Last in the list, so dates, times, sums and identifiers
    // claim their spans first.
    /\b\d{1,3}(?:\.\d+)?\b/g,                       // small bare numbers
    NUMBER_WORD_RE                                  // number words
];
const SMALL_FROM = IRREDUCIBLE.length - 2;          // the last two patterns are the small ones

// Capitalised words that are usually just sentence openers, not names. A name
// is two words or more, so the set is read against a name's first word: read
// against the whole match, it never matched anything, and Dupin's memory of
// an ask kept "Ask Dupin" as a name (the simulated evening, Nov 9). An opener
// comes off the front, and what is left is a name only if it is still two
// words.
const NOT_A_NAME = new Set(['The','This','That','User','What','When','Where','Who',
    'And','But','For','From','With','After','Before','Then','Now','Here','There',
    'Night','Data','Method','Reason','Consider','Observe','Attend','Your','You','Ask']);

// Every value the knife keeps, as { at, tok, small }: where it sits in the
// text, the value itself, and whether it is a small number or a number word.
function extractIrreducibles(text) {
    const claimed = new Uint8Array(text.length);      // the characters already taken
    const overlaps = (a, b) => { for (let i = a; i < b; i++) if (claimed[i]) return true; return false; };
    const found = [];
    IRREDUCIBLE.forEach((re, kind) => {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text)) !== null) {
            let a = m.index, tok = m[0].trim();
            const b = m.index + m[0].length;
            if (re === MULTI_WORD_NAME) {
                const first = tok.split(/\s+/)[0];
                if (NOT_A_NAME.has(first)) {
                    tok = tok.slice(first.length).trimStart();
                    a = b - tok.length;
                    if (!/\s/.test(tok)) continue;
                }
            }
            if (overlaps(a, b)) continue;
            if (!tok || NOT_A_NAME.has(tok)) continue;
            claimed.fill(1, a, b);
            found.push({ at: a, tok, small: kind >= SMALL_FROM });
        }
    });
    // Return in TEXT ORDER, not pattern order. Sequence is part of the claim:
    // a gist that keeps every figure but rearranges them still reads perfectly
    // and is wrong — the takings become the rent. Jam yesterday, jam tomorrow.
    return found.sort((x, y) => x.at - y.at);
}

function tailGist(text, budget) {
    if (text.length <= budget) return text;
    const tail = text.slice(-budget);
    const sentence = tail.search(/(?<=[.!?\u2026])\s+/);
    if (sentence !== -1 && sentence < budget * 0.4) return tail.slice(sentence).trim();
    const word = tail.indexOf(' ');
    return (word !== -1 ? tail.slice(word + 1) : tail).trim();
}

// The start of a text, cut to fit the budget, and marked as cut: at a
// sentence's end when one is near the cut, as the tail is, or else at a word.
function headGist(text, budget) {
    if (text.length <= budget) return text;
    const cut = text.slice(0, Math.max(1, budget - 2));
    const ends = /[.!?]["'”)\]]*(?=\s)/g;
    let end = -1, m;
    while ((m = ends.exec(cut)) !== null) end = m.index + m[0].length;
    if (end > budget * 0.6) return `${cut.slice(0, end)} …`;
    const word = cut.lastIndexOf(' ');
    const kept = (word > budget * 0.6 ? cut.slice(0, word) : cut).replace(/[\s,;:—-]+$/, '');
    return kept + (/[.!?]["'”)\]]*$/.test(kept) ? ' …' : '…');
}

// The sentences of a text, as spans [a, b).
function sentencesOf(text) {
    const out = [];
    const re = /[^.!?…]+(?:[.!?…]+["'”)\]]*|$)/g;
    let m;
    while ((m = re.exec(text)) !== null && m[0].length) {
        const a = m.index + (m[0].length - m[0].trimStart().length);
        const b = m.index + m[0].trimEnd().length;
        if (b > a) out.push({ a, b });
    }
    return out;
}

// Where in a text a cue points: the sentence it scores highest, by what
// recall made each of its words worth, as its place among the text's
// sentences; null when none of the cue's words is there. An exchange's ask is
// its own field and is never cut, and it holds every word of a cue about it,
// so the sentences are read from after the ask.
function cueSentence(text, cue) {
    if (!cue || !cue.worth) return null;
    const at = cue.after ? text.indexOf(cue.after) : -1;
    const from = at >= 0 ? at + cue.after.length : 0;
    const spans = sentencesOf(text);
    let best = null;
    spans.forEach((s, i) => {
        if (s.a < from) return;
        const words = new Set(getTokens(text.slice(s.a, s.b)));
        let score = 0;
        for (const [w, v] of Object.entries(cue.worth)) if (words.has(w)) score += v;
        if (score > 0 && (!best || score > best.score)) best = { score, i, spans };
    });
    return best;
}

// Compress a narrative to `floor` chars: irreducibles first, then the passage
// the cue points to, when there is a cue, or else as much of the tail as the
// remaining budget allows.
//
// --- WHAT THE CUE FOUND ---
// "Detail sheds, the gist stays" (RECALL REWRITES, below), but the knife knew
// only the values and the tail, never what a memory was recalled for. Asked
// where the letter was hidden, Dupin answered with the card-rack in his first
// sentence and a hedge in his second. Holmes was shown the hedge, and when
// Dupin recalled his answer later, the rewrite kept the hedge, and the
// card-rack was gone from his own memory (the simulated evening, Nov 9).
// Given the cue, the knife reads from the sentence the cue scores highest, as
// far as the room goes, and with room to spare it reaches back a sentence at a
// time, as the tail always did. The values still come first, so a number the
// passage loses is kept anyway. In people, what a memory is recalled for is
// what survives the retelling. With no cue, or none of its words in the text,
// the knife cuts as it always has.
//
// A QUOTATION IS CUT AT ITS PASSAGE: what the entity said, kept to be shown as
// said (RECALL REWRITES), is cut with `values: false`, so nothing goes in
// front of it. In front of a quotation the bracket reads as who said it:
// Dupin's memory of answering Holmes kept `I said: "[Sherlock Holmes] One
// did: Sherlock Holmes, from another node, asked…"` (the simulated evening,
// Nov 10).
//
// --- THE NAMES GO AFTER (-ah) ---
// What the cut keeps is no longer written in front of what it cut. The
// bracket in front read as who was speaking wherever it stood before words
// somebody said, and the Nov 10 fix took it out only of "I said". The salon
// of Nov 21 found it twice more. Dupin was shown Alice's answer as "[Miss
// Adler] …Dupin, I haven't the least notion…" and reported the reply "headed
// with the name of Miss Adler". The next morning Alice was shown her own
// answer as "[Miss Adler] …But if one did, I should think it belonged to the
// hand that wrote it…", credited her own words to Adler, and the rewrite
// wrote the bracket into her memory. cutOf() returns the text and the values
// apart: what it kept that the text no longer holds goes after the text, as
// "also in it:", outside any quotation (alsoOf), and a rewrite keeps it in the
// memory's `kept`. The eight places, the order they are kept in, and the room
// they take are as they were. makeGist() is the text alone.
function cutOf(narrative, floor, cue, { values = true } = {}) {
    // Each kept value once: "three ... Three" is one fact, not two slots.
    const seen = new Set();
    const all = (values ? extractIrreducibles(narrative) : [])
        .filter(v => { const k = v.tok.toLowerCase(); return !seen.has(k) && seen.add(k); });
    // --- THE EIGHT PLACES ---
    // Sums, dates, times, identifiers and names take the places first, and
    // small numbers and number words take what is left. A numbered list ahead
    // of a sum used to fill all eight and crowd the sum out. What is kept is
    // written in the order it appeared.
    // A value is kept only while the places it takes fit the floor, so a
    // gist is never much longer than its floor whatever the text holds.
    const taken = [];
    let room = floor;
    for (const v of [...all.filter(v => !v.small), ...all.filter(v => v.small)]) {
        if (taken.length === 8) break;
        if (v.tok.length + 1 > room) continue;
        taken.push(v);
        room -= v.tok.length + 1;
    }
    const keep = taken.sort((x, y) => x.at - y.at).map(v => v.tok);
    // The room the values take is the room they took in front, now after.
    const reserved = keep.length ? keep.join(' ').length + 3 : 0;
    const budget = Math.max(40, floor - reserved);
    const found = cueSentence(narrative, cue);
    let text;
    if (found) {
        const { spans } = found;
        const fits = at => narrative.slice(at).trim().length + (at > 0 ? 1 : 0) <= budget;
        let a = spans[found.i].a;
        if (fits(a)) for (let i = found.i - 1; i >= 0 && fits(spans[i].a); i--) a = spans[i].a;
        const lead = a > 0 ? '…' : '';
        text = lead + headGist(narrative.slice(a).trim(), budget - lead.length);
    } else {
        text = '…' + tailGist(narrative, budget);
    }
    // What the text still holds is not said again.
    const kept = keep.filter(v => !text.includes(v));
    // Never expand. If the "compressed" form is longer, the memory is already
    // dense — leave it alone.
    const shown = text.length + (kept.length ? kept.join(', ').length + 16 : 0);
    return shown < narrative.length ? { text, kept } : null;
}
function makeGist(narrative, floor, cue, opts) {
    const c = cutOf(narrative, floor, cue, opts);
    return c ? c.text : null;
}
// What a cut kept that its text no longer holds, said after it.
const alsoOf = kept => (Array.isArray(kept) && kept.length ? `also in it: ${kept.join(', ')}` : '');
// A value quoted as written, cut when it is long, with what the cut kept
// after the closing quotation mark.
function quoteCut(t, n, cue) {
    const s = String(t ?? '');
    if (s.length <= n) return `"${s}"`;
    const c = cutOf(s, n, cue);
    if (!c) return `"${s.slice(-n)}"`;
    return `"${c.text}"${c.kept.length ? ` (${alsoOf(c.kept)})` : ''}`;
}
// Values kept once, in order: what a memory's rewrites kept.
const keptUnion = (a, b) => { const out = [...(Array.isArray(a) ? a : [])]; for (const v of (Array.isArray(b) ? b : [])) if (!out.includes(v)) out.push(v); return out; };

// The words a text can be found by: whole words, less the ones English uses
// everywhere, each read by its stem. The stem is grounding's own, so wherever
// words are compared (recall, identity, the dream's check on a name) a word
// and its endings are one word: "raining" is "rain". A stop word is dropped
// before it is stemmed, so "evening" isn't lost as "even", and a word under
// six letters is left whole. The stem is for finding, never for showing.
function getTokens(text) { return sanitize(text).split(/\s+/).filter(t => t.length > 2 && !STOP_WORDS.has(t)).map(w => grounding.stem(w)); }

// The six fields every entry carries (THE SIX KEPT, core/mind.js).
const SIX = ['who', 'what', 'when', 'where', 'why', 'how'];
// The words a reader fills back in. Two subjects are one when they differ
// only in these (SUBJECTS ARE AS WRITTEN). "no", "not", names and numbers are
// never among them.
const FILLED_IN = new Set(('a an the is are was were be been being am do does did have has had having ' +
    'will would shall should can could may might must of to in on at by for with from into onto upon about ' +
    'and or that whether if as than then so just very really also').split(/\s+/));
// A text without the words a reader fills back in, at most `max` words: whole
// words, as written, with a comma where a clause or a sentence ended. Since
// -ac it only keys a subject; nothing the knower reads is printed this way.
function unpointed(text, max = 14) {
    const out = [];
    for (const raw of String(text ?? '').replace(/[“”"\[\]()]/g, ' ').split(/\s+/)) {
        if (!raw) continue;
        const ends = /[,;:.!?…—–]['’]*$/.test(raw) || /^[—–-]+$/.test(raw);
        const w = raw.replace(/^[^\p{L}\p{N}$£]+/u, '').replace(/[^\p{L}\p{N}%']+$/u, '').replace(/'+$/, '');
        if (w && !FILLED_IN.has(w.toLowerCase())) {
            if (out.length >= max) break;
            out.push({ w, ends });
        } else if (ends && out.length) out[out.length - 1].ends = true;
    }
    return out.map((o, i) => o.w + (o.ends && i < out.length - 1 ? ',' : '')).join(' ');
}
// The knife's cut of a text, at about `n` characters (GIST EXTRACTION).
const knifeOf = (t, n = 100) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : (makeGist(s, n) || tailGist(s, n)); };

// --- THINGS ---
// What a memory is about, who it was with, and where: the Forge's tags, kept
// as `things`. The subject is the knower's: what the first activation wrote,
// or what the eyes said they saw. Who and where are labels: code knows them
// from where the memory came. A memory written before -ab, or one the knower
// didn't write, takes its subject from its own fields: the six, a dream's
// name, a relation's lines, the question an answer answers, the question a
// focus asked, or what it says.
//
// SUBJECTS ARE AS WRITTEN: a subject is kept and shown in the words it was
// written in, cut at `WRITTEN_WORDS` whole words that carry meaning (A
// SUBJECT KEEPS ITS THING, below), so the field shows the knower its own
// words when it asks it to write one as it is written there.
// Its key, which groups a subject's memories and keys identity, leaves out
// case, punctuation and the words a reader fills back in, and keeps the
// first `KEY_WORDS` of the rest: "the cup of tea" and "cup of tea" are one
// subject. (Until -ac the subject was kept as its key's words: the knower
// wrote "cup of tea" and was shown "cup tea".)
const WRITTEN_WORDS = 8, KEY_WORDS = 4;
function subjectOf(text) {
    // An aside in brackets is no part of what it is about: the gather names
    // what "that" stands for, and in the sixth salon Weller's subject came
    // out "new pane for Mara's cracked lantern that =" from its "(\"that\" =
    // the pane being ready Monday at noon)" (-an).
    const raw = String(text ?? ''), bare0 = raw.replace(/\([^)]*\)|\(.*$/g, ' ').trim();
    const words = (bare0 || raw).replace(/[\u201c\u201d"\[\]()]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    // --- A SUBJECT KEEPS ITS THING (Dec 12) ---
    // The cut counted every written word, so a question the gather copied
    // whole lost what it asked about: "where did I tell you I left my", the
    // umbrella its ninth word. In 14 floor runs of 18 the day-one question
    // about the scarf or the umbrella was kept so, and the field showed it so
    // to the knower, who could not know it again. Asked on day two, no word
    // of what was said named it (dryrun12, chk). The eight are counted now
    // in words that carry meaning, as getTokens keeps them, and the words a
    // reader fills back in come along uncounted: "where did I tell you I
    // left my umbrella". The key is cut as it was, from the subject's first
    // words, so a memory already kept stays where it was grouped.
    const cut = [];
    let carry = 0;
    for (const w of words) {
        if (carry >= WRITTEN_WORDS) break;
        cut.push(w);
        if (getTokens(w).length) carry++;
    }
    const bare = w => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}']+$/gu, '');
    if (cut.length < words.length) while (cut.length > 1 && FILLED_IN.has(bare(cut[cut.length - 1]))) cut.pop();
    return cut.join(' ').replace(/[\s,;:.!?\u2026\u2014\u2013-]+$/u, '');
}
const subjectKey = t => sanitize(unpointed(String(t ?? ''), KEY_WORDS)).split(/\s+/).filter(Boolean).join(' ');
// --- A SEED'S OWN TITLES (-ai) ---
// What the author wrote into a ring has a title: "The False Fire Alarm",
// "Case: The Purloined Letter". Until -ai the field listed such a memory by
// the knife's cut of its words ("…him home to confirm it was indeed"), and
// in both salons Adler's first subject was a fragment of her own seed beside
// her own name; her knower wrote "what: Adler", and the barometer exchange
// was filed under her. A memory the author wrote is listed by the title the
// author gave it. What the ring lives after, its knower names.
const titleOf = m => (typeof m.what === 'string' && m.what.trim() && m.what !== LEGACY_WHAT && m.what !== 'Dream Synthesis' ? m.what.trim() : '');
// What the author wrote, as against what the ring lived: a memory with a
// title that is no exchange, answer, sight, measurement or dream, and was
// never lived into identity; or one written by hand (A SUBJECT THE
// COMPARISON REFUSED, in mind.js).
const byTheAuthor = m => !!m && !m.echoOf && !m.moved && (m.kind === 'written'
    || (!m.kind && !isExchange(m) && !(m.tags || []).includes('dream') && !!titleOf(m)));
function subjectSource(m) {
    if ((m.tags || []).includes('dream')) return typeof m.name === 'string' && m.name.trim() ? m.name : 'dream';
    if (m.isIdentity) return m.grain || (typeof m.name === 'string' && m.name.trim() ? m.name : titleOf(m) || knifeOf(m.narrative));
    const six = m.six && typeof m.six === 'object' ? m.six : null;
    if (six && typeof six.what === 'string' && six.what.trim()) return six.what;
    if (six && spokenBySenses(m)) return six.who || '';
    if (m.kind === 'measurement') return m.query;
    if (m.kind === 'perception') return m.what || m.who;
    if (isAnswer(m)) return m.why;
    if (!isExchange(m) && titleOf(m)) return titleOf(m);
    const asked = isExchange(m) && m.why && !spokenBySystem(m) ? m.why : whatHappened(m);
    return knifeOf(asked, 60);
}
function thingsOf(m) {
    if (!m) return { what: '', who: '', where: '' };
    const kept = m.things && typeof m.things === 'object' ? m.things : {};
    const what = typeof kept.what === 'string' && kept.what.trim() ? kept.what.trim() : subjectOf(subjectSource(m));
    return { what, who: whoOf(m), where: placeOf(m) };
}
// Who it was with, in a word: the operator, the node, the eyes, another ring
// by its last name, or heard from it; asleep, for a dream.
const nameOf = n => String(n || '').replace(/[^\p{L}\p{N}' -]+/gu, ' ').trim().split(/\s+/).filter(Boolean).pop() || '';
function whoOf(m) {
    if (!m) return '';
    // Written by hand in the six (WRITTEN BY HAND, core/forge.js): who, as written.
    if (m.kind === 'written') return String(m.who || '').replace(/\s+/g, ' ').trim() || speakerWord(m);
    if ((m.tags || []).includes('dream')) return 'asleep';
    if (isAnswer(m)) return `heard from ${nameOf((m.told && m.told.handle) || m.who) || 'another ring'}`;
    if (m.whySource === 'peer') return nameOf((m.peer && m.peer.name) || m.who) || 'another ring';
    if (spokenBySenses(m) || m.kind === 'perception' || m.kind === 'measurement' || (m.tags || []).includes('sensory')) return 'eyes';
    if (spokenBySystem(m)) return 'node';
    if (!m.who || m.who === 'User' || whyIsOperators(m)) return speakerWord(m);
    return nameOf(m.who) || speakerWord(m);
}
// Where, when it isn't this node: the eye's place, for what the eyes saw and
// what was said to them.
// --- WHERE IS WHAT WAS SAID (-au) ---
// Words said to the ring are where they say: the place they name, as the
// knower read it when they came (its six's where), as a sight is where the
// eye saw it. Until -au an exchange was where it happened, this node, and
// had no place: in the twelfth salon Mara's "I keep the lantern stall at the
// Saturday market" was read "where: Saturday market (her stall)", kept in
// the six, and shown nowhere; on Monday, asked where she keeps her stall,
// Weller said "a lantern stall is all I was told. I never had the street or
// the corner." Words that name no place have none.
function placeOf(m) {
    if (!m) return '';
    if (m.kind === 'written') return m.where && m.where !== 'unrecorded' ? String(m.where).replace(/\s+/g, ' ').trim() : '';
    const sensory = spokenBySenses(m) || m.kind === 'perception' || m.kind === 'measurement' || (m.tags || []).includes('sensory');
    if (sensory) return eyePlaceOf(m);
    const read = m.six && typeof m.six === 'object' && typeof m.six.where === 'string' ? m.six.where.replace(/\s+/g, ' ').trim() : '';
    if (read && isExchange(m)) return read;
    // An exchange retold from somewhere else (the Forge's import): where it was said.
    if (m.origin && m.origin.transport === 'forge' && isExchange(m)) return m.where && m.where !== 'unrecorded' ? String(m.where).replace(/\s+/g, ' ').trim() : '';
    return '';
}
// Who, with how many times when more than once, the most first.
function whoList(ms) {
    const n = new Map();
    for (const m of ms) { const w = whoOf(m); if (w) n.set(w, (n.get(w) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([w, k]) => (k > 1 ? `${w} ${k}` : w)).join(', ');
}
// What the knower felt when it wrote the memory (TONES).
const tonesOf = m => (Array.isArray(m && m.tones) ? m.tones : []).map(t => String(t ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);

// --- THE FACTUAL MODE ---
// One memory on one line, as the Forge's factual mode showed it: its six, as
// they were written, in the Forge's order. Who it was with; what was asked or
// seen and what was said back; when; where; why, as the knower read it; how
// it was known; and how it felt. A long value keeps its start, cut at a
// sentence's end or a whole word and marked as cut, as the knife cuts a head,
// and nothing is taken out of it: what was said first is the answer, and a
// look shows the rest. (The knife's own cut, with no cue, keeps the end, and
// the end of a long reply is its hedges and its questions back: the card-rack
// lost to the hedge again.) Until -ac the line was printed without its
// grammar, as -z printed its entries for a node that compared lines by their
// words: "On the chair by the window" came out "chair window", and "on" was
// lost where "under" was kept.
const ASKED_CHARS = 100, SAID_CHARS = 140, WHY_CHARS = 80;
function askedOf(m) {
    if (!m || m.isIdentity || (m.tags || []).includes('dream') || m.kind === 'written') return '';
    if (m.kind === 'measurement') return m.query;
    if (isAnswer(m)) return m.why;
    // What the eyes saw, as they said it: the values, not the labels.
    if (isExchange(m) && spokenBySenses(m)) {
        const six = m.six && typeof m.six === 'object' ? m.six : null;
        const seen = six ? [six.who, six.what].filter(x => typeof x === 'string' && x.trim()).join(', ') : '';
        return seen || String(m.why || '').replace(/\b(who|what|when|where|why|how)\s*:\s*/gi, '').replace(/\s*\u00b7\s*/g, ', ');
    }
    if (isExchange(m) && m.why && !spokenBySystem(m)) return m.why;
    return '';
}
function saidOf(m) {
    if (!m || (m.tags || []).includes('dream')) return '';
    if (m.kind === 'written' && !m.moved) return String(m.what || m.narrative || '');
    if (m.isIdentity) return m.grain || faceText(m);
    if (m.kind === 'measurement') return m.result;
    if (m.kind === 'perception') return [m.who, m.what].filter(Boolean).join(', ');
    if (isAnswer(m)) return m.what;
    return whatHappened(m);
}
// A value as written, in quotes, and its start when it is long.
const startOf = (t, n) => headGist(String(t ?? '').replace(/\s+/g, ' ').trim(), n);
const quotedOf = (t, n) => `"${startOf(String(t ?? '').replace(/"/g, "'"), n)}"`;
// --- THE LINE IS CUT WHERE THE QUESTION POINTS (-aj) ---
// A line kept the head of what was said, to SAID_CHARS. In the third salon
// Adler's answer to Alice opened "I can't tell you from my own window, Alice,
// as my instruments show me nothing at the moment.", and the barometer was in
// the next sentence. Asked the next morning "Did the glass fall last night?",
// her compare saw only the head and said none, in four draws of five. Her own
// gather had read the question as "the glass (barometer)". So a page is cut
// by a cue: what was just said and how the gather read it, each word worth
// what it is worth among the ring's memories (WHAT THE CUE FOUND). The line
// reads from the sentence the cue scores highest, as far as the room goes.
// With no cue, or none of its words in the text, the head is kept, as before.
function quotedCue(t, n, cue) {
    const s = String(t ?? '').replace(/\s+/g, ' ').trim().replace(/"/g, "'");
    if (!cue || s.length <= n || !cueSentence(s, cue)) return quotedOf(s, n);
    const c = cutOf(s, n, cue, { values: false });
    return `"${c && c.text ? c.text : startOf(s, n)}"`;
}
// Why, as the knower read it: the first activation's why, or the eyes'.
const readWhyOf = m => (m && m.six && typeof m.six === 'object' && typeof m.six.why === 'string' ? m.six.why.replace(/\s+/g, ' ').trim() : '');
// `brief` is who, what and when, and whether it is part of who I am, for a
// memory named beside the one that crossed (WHAT ELSE IT NAMED, in mind.js):
// in full, on salon 8's third morning, the window left Scheherazade room for
// one of the two her comparison named with the errand, and the one left out
// was the lantern stall's.
// --- WHAT WAS SAID, AS FAR AS THE CROSSING SHOWS IT (Dec 12, working-15) ---
// `asked` is how much of what was said to the ring a line shows. RECORD's
// lines and a firing's give it as far as the memory that crosses is shown
// (RENDER_CAP): the input is read whole as far as it can be, and what the
// ring said back is its own, cut sooner (SAID_CHARS). Paul: "The input must
// be virgin, but the interpretation can be compressed."
function factualOf(m, { cue = null, brief = false, asked: askedChars = ASKED_CHARS } = {}) {
    const t = thingsOf(m);
    const parts = [`who: ${t.who}`];
    const asked = askedOf(m), said = saidOf(m);
    const what = [];
    if ((m.tags || []).includes('dream')) what.push(`dreamed ${quotedOf(typeof m.name === 'string' && m.name.trim() ? m.name : m.narrative, SAID_CHARS)}`);
    else if (pairFactOf(m)) what.push(startOf(pairFactOf(m), RENDER_CAP * 2));
    else if (m.isIdentity || m.kind === 'written') { if (said) what.push(quotedCue(said, SAID_CHARS, cue)); }
    else {
        // Settled, its line is what the knower wrote, as it remembers it, and
        // not anyone's words in quotation marks (WHAT CAME BACK SETTLES).
        if (settledOf(m)) what.push(settledOf(m));
        else {
            // Who said it, and what the ring said back (SAID, NOT ASKED).
            if (asked) what.push(`${spokenBySenses(m) ? 'saw' : isExchange(m) && whyIsOperators(m) ? `${capFirst(speakerOf(m))} said` : 'asked'}${askedIn(m)} ${quotedOf(asked, askedChars)}`);
            if (said) what.push(`${m.kind === 'measurement' ? 'measured' : m.kind === 'perception' ? 'saw' : isExchange(m) ? 'I said' : 'said'} ${quotedCue(said, SAID_CHARS, cue)}`);
        }
        // What came of it, on the act's own line (ONE EPISODE).
        const ep = episodeOf.get(m);
        // An answer and the line that settled it are its sentence (ONE SENTENCE FOR THE PAIR).
        if (ep && ep.settled && ep.settled.length && !settledOf(m)) what.splice(0, what.length, pairSentenceOf(null, m, ep.settled[ep.settled.length - 1]));
        if (ep) {
            for (const b of ep.answers) what.push(`${answererOf(b)} ${b.kind === 'measurement' ? 'measured' : 'answered'} ${quotedCue(saidOf(b), SAID_CHARS, cue)}`);
            if (ep.reports.length) what.push('and I passed it on');
            for (const c of ep.missed || []) what.push(`${askedWhom(m) || 'they'} couldn't be asked, and I said ${quotedCue(saidOf(c), SAID_CHARS, cue)}`);
        }
    }
    if (what.length) parts.push(`what: ${what.join(', ')}`);
    // What a rewrite's cut kept that its words no longer hold (THE NAMES GO AFTER).
    const also = alsoOf(m.kept);
    if (also && !brief) parts.push(also);
    const when = ageOf(m.created);
    if (when) parts.push(`when: ${when}`);
    if (t.where) parts.push(`where: ${t.where}`);
    const why = readWhyOf(m);
    if (why && !brief) parts.push(`why: ${startOf(why, WHY_CHARS)}`);
    if (m.how && !brief) parts.push(`how: ${m.how}`);
    // Who, as the knower read it when it came: who was speaking and who was
    // spoken of (THE SIX RIDE). What the eyes saw says its own six as what
    // was seen, and a memory written by hand is its six as written.
    // --- WHEN IT WAS, SAID ONCE (Dec 11) ---
    // The line says when it was, by its age, and until Dec 11 said when again
    // as the knower read it as it came: "when: yesterday evening, 14 hours ago
    // … read as who: Dana; when: just now". Of the 211 gathers of the two-day
    // runs of working-6, working-7 and working-8, 210 read a when: 94 "just
    // now", and 19 a time of its own, "tomorrow at nine", "tonight", "last
    // night", each said from the day it was told, as the telling says it.
    // Read the next morning, "just now" and "last night" are wrong, as a day
    // said "today" is (A DAY BY ITS NAME). The line keeps who as read. What
    // the knower read of when stays in the memory's six, for what is due and
    // for a look.
    const sensed = spokenBySenses(m) || m.kind === 'perception' || m.kind === 'measurement' || m.kind === 'written';
    const read = m.isIdentity || brief || sensed ? [] : ['who'].map(f => [f, readOf(m, f)]).filter(([, v]) => v).map(([f, v]) => `${f}: ${startOf(v, WHY_CHARS)}`);
    if (read.length) parts.push(`read as ${read.join('; ')}`);
    const tones = tonesOf(m);
    if (tones.length && !brief) parts.push(`felt: ${tones.join(', ')}`);
    // The operator's "not that one", with the question it was said for (NOT
    // THAT ONE KEEPS ITS QUESTION, in mind.js): the comparison sees it, and
    // for what.
    if (m.notThat && !brief) parts.push(m.notThat.asked ? `not it for ${quotedOf(m.notThat.asked, 60)}` : 'not it, the operator said');
    if (m.isIdentity) parts.push('who I am');
    if (m.echoOf) parts.push('an earlier version');
    return parts.join(' \u00b7 ');
}

// --- WHAT A LOOK SHOWS ---
// A memory looked at, whole: the memory, then the seeing that fired its turn
// (ONE MOMENT), then its earlier versions, the oldest first (THE ROUND); up
// to `recall.propose`. Each echo is made just after its memory, so the newest
// stands first in the ring, and the list is turned. Until Dec 10 this said
// newest first, and the code has always given the oldest first: on
// working-7's run B, day two's look at the telling showed the echo of its
// first recall, "as it was until 36 minutes ago", and passed over the
// second's, the same words. The oldest is the one nearest the words as said.
// An earlier version whose words are those of one already shown is not shown
// again (-ar): since -ar a recall leaves the words as they were, so two recalls
// before a sleep leave two echoes of the same words, and on salon 9's third
// morning, rebuilt, Scheherazade's look showed her tale as first told twice.
function heldWhole(data, m) {
    const out = [];
    const take = x => { if (x && !out.includes(x) && out.length < config.recall.propose) out.push(x); };
    take(m);
    if (m && m.firedBy) take((data.memories || []).find(x => x && x.id === m.firedBy));
    if (m) for (const e of (data.memories || []).filter(x => x && x.echoOf === m.id).reverse()) {
        if (!out.some(x => whatHappened(x) === whatHappened(e))) take(e);
    }
    return out;
}

// --- WHAT THE FIELD LISTS ---
// Every memory, but an echo, which a look at its memory shows (THE ROUND);
// what SELF shows whole, and what the ring's author wrote, which are SELF's;
// a seeing a turn fired, which a look at the turn shows (ONE MOMENT); and
// `skip`, an id to pass over.
function listed(all, skip) {
    const self = new Set(faceOf(all).filter(m => faceText(m) === String(m.narrative || '')));
    const fired = new Set(all.map(m => m.firedBy).filter(Boolean));
    return all.filter(m => !m.echoOf && !self.has(m) && !(m.isIdentity && !m.moved) && !(skip && m.id === skip) && !fired.has(m.id));
}
// The subjects of what is listed: each with the words its heaviest memory
// writes it in, the memories it holds, its weight (the heaviest), when it was
// last touched, and whether that was since the last dream. In the field's
// order: since the last dream first, then heaviest, then newest. `only`
// keeps the subjects a fold opened. Each is given its line, and what the
// folds group it by (THE FOLD), once.
function subjectsIn(ms, woke, only = null, now = Date.now()) {
    const groups = new Map();
    ms.forEach((m, i) => {
        const t = thingsOf(m);
        const key = subjectKey(t.what);
        if (!key || (only && !only.has(key))) return;
        if (!groups.has(key)) groups.set(key, { key, what: t.what, members: [], w: -Infinity, at: -Infinity, rank: -Infinity, i: -1 });
        const g = groups.get(key);
        g.members.push(m);
        const w = Number.isFinite(m.weight) ? m.weight : 0;
        const rank = m.isIdentity ? w - 1e6 : w;   // a memory before a relation
        if (rank > g.rank || (rank === g.rank && i > g.i)) { g.rank = rank; g.i = i; g.what = t.what; }
        g.w = Math.max(g.w, w);
        const at = Date.parse(m.created);
        if (Number.isFinite(at)) g.at = Math.max(g.at, at);
    });
    const out = [...groups.values()];
    const clean = list => [...new Set(list.map(x => String(x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean))];
    for (const g of out) {
        g.since = woke !== null && g.at > woke;
        const places = [...new Set(g.members.map(placeOf).filter(Boolean))];
        g.line = [g.what, whoList(g.members), places.join(', ')].filter(Boolean).join(' · ');
        g.links = {
            who: clean(g.members.map(whoOf)),
            when: [whenOf(g.at, now)],
            where: places,
            how: clean(g.members.map(m => m.how)),
            name: clean(g.members.map(m => (typeof m.name === 'string' ? m.name : ''))),
            tone: clean(g.members.flatMap(tonesOf))
        };
    }
    return out.sort((a, b) => (b.since - a.since) || (b.w - a.w) || (b.at - a.at));
}
// When a subject was last touched, in the port plan's words for when.
function whenOf(at, now) {
    if (!Number.isFinite(at)) return 'before';
    const midnight = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const days = Math.round((midnight(now) - midnight(at)) / 86400000);
    return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days <= 6 ? 'this past week' : 'before';
}
// The folds of what didn't fit (THE FOLD), numbered from after the subjects
// shown: by who, when, where, how, name and tone, each value with the
// subjects behind it, the most first, and last, lighter: all of them. A
// place, a name or a tone shows its five most and how many more.
const FOLD_SHOWN = 5;
const WHEN_ORDER = ['today', 'yesterday', 'this past week', 'before'];
function foldsOf(rest, now, shownCount) {
    const all = [], lines = [];
    if (!rest.length) return { all, lines };
    let n = shownCount;
    const by = kind => {
        const map = new Map();
        for (const g of rest) for (const v of g.links[kind]) {
            if (!map.has(v)) map.set(v, []);
            map.get(v).push(g.key);
        }
        return [...map.entries()].map(([value, keys]) => ({ value, keys })).sort((a, b) => b.keys.length - a.keys.length);
    };
    const kinds = [
        ['who', by('who'), Infinity],
        ['when', by('when').sort((a, b) => WHEN_ORDER.indexOf(a.value) - WHEN_ORDER.indexOf(b.value)), Infinity],
        ['where', by('where'), FOLD_SHOWN],
        ['how', by('how'), Infinity],
        ['name', by('name'), FOLD_SHOWN],
        ['tone', by('tone'), FOLD_SHOWN]
    ];
    for (const [kind, values, most] of kinds) {
        if (!values.length) continue;
        const shown = values.slice(0, most);
        const row = shown.map(v => { n++; all.push({ n, kind, value: v.value, keys: v.keys }); return `${n}. ${v.value} (${v.keys.length})`; });
        const over = values.length - shown.length;
        lines.push(`More, by ${kind}: ${row.join(' · ')}${over > 0 ? ` · and ${over} more` : ''}`);
    }
    n++;
    all.push({ n, kind: 'lighter', value: 'all', keys: rest.map(g => g.key) });
    lines.push(`More, lighter: ${n}. ${rest.length} subject${rest.length === 1 ? '' : 's'}`);
    return { all, lines };
}
// --- THE PAGE, OUT (Dec 12, working-15) ---
// A subject's memories were put on a numbered page for the comparison, as
// many as fit, each cut where the question's words pointed. Since working-14
// no comparison reads a page (A FIRING, in mind.js), and since working-15 no
// line is cut by how rare its words are. The page builder is gone.

// How the first activation read a turn: each of the six it gave, as a line.
// A number in brackets is the field's number for whom it named, and no part
// of the reading: salon 13's gather wrote "who: Sam Weller (4), speaking for
// Mara", and once the reading rode to the two lines (-au), "(4)" went into a
// grain that moved up into who Scheherazade is.
const readLines = six => (six && typeof six === 'object'
    ? SIX.filter(f => typeof six[f] === 'string' && six[f].trim()).map(f => `${f}: ${six[f].replace(/\s*\(\d{1,3}\)/g, '').replace(/\s+/g, ' ').trim()}`).filter(l => !/^\w+:\s*$/.test(l)) : []);
// --- THE SIX RIDE (-au) ---
// The knower reads what is said to the ring into six parts as it comes, and
// the memory keeps them (THE SIX KEPT, in mind.js). Until -au only the
// comparison's line and a look were shown them; RECORD, the settle and the
// two lines a memory crosses in were not. In the twelfth salon Mara's
// Saturday words were read "where: Saturday market (her stall)"; Weller's
// account of them kept the pane, and on Monday nothing he was shown said
// where her stall was. -au had the reading ride with the memory, said as
// what it is: how the words were read when they came, not the words.
//
// --- THE READING FEEDS THE HOMES (-av) ---
// In the thirteenth salon the market came to Weller from Mara's own line,
// what she says she is, every time; the reading under the memory held it in
// one draw in three. And the reading cost: beside Scheherazade's account,
// "I told the lantern stall woman's market children the tale of Nur", it
// began "who: the lantern stall woman speaking", and her two lines fused
// them, "the lantern stall woman told the market children of Nur", which
// moved up into who she is (call 226). People read events on nearly these
// six as they take them in (Zwaan's event indexing), but they file them into
// standing knowledge of people, places and times, and who said a thing is
// worked out at recall, not carried beside it as a label (Johnson's source
// monitoring); two traces laid side by side fuse into one that never
// happened, a conjunction error. So the reading feeds the homes: who, what
// the one speaking says of themselves (WHAT THEY SAY OF THEMSELVES); where,
// the memory's place and the field's fold (placeOf); when, what's due (WHAT'S
// DUE); what, the subject. The comparison's line keeps who and why as read
// (and until Dec 11 when: WHEN IT WAS, SAID ONCE), an index nothing is
// rewritten from. RECORD, a look, the settle, the
// dream and the two lines are given the memory in its own words, and no
// reading beside them. The memory keeps its six.
const readOf = (m, f) => (m && m.six && typeof m.six === 'object' && typeof m.six[f] === 'string' ? m.six[f].replace(/\s+/g, ' ').trim() : '');
const READ_WHEN = 'Read when it came:';
const readWhenCame = m => { const r = m && !m.isIdentity ? readLines(m.six) : []; return r.length ? `${READ_WHEN} ${r.join('; ')}` : ''; };
// --- THE LOOK READS THE SOURCE (-au) ---
// "The input must be virgin, but the interpretation can be compressed"
// (Paul). A memory that has settled is shown by the knower's account of it,
// and the words said to it, and said back, are kept beside it, whole, in
// its fields. Until -au nothing read them again once it had settled: a look
// read the account. A look now reads the words as they were said too, whole,
// beside the account: what is compressed is how it is remembered, not what
// it can be checked against. Each part says whose words they are.
// --- THE WORDS GO WITH THE ECHO (Dec 10) ---
// "it feels like you are missing the round, where the memory fades on a
// second channel" (Paul, Dec 10), and earlier, that a non-decay of input was
// not what he meant. Until Dec 10 the words stayed in the memory's fields for
// as long as the memory lived, beside any account, and a look read them every
// time: the input never faded on its own. Now, when a memory settles, the
// settle leaves an echo of it as it was (THE ROUND), and the words go with
// the echo: what was said, what was replied, and what brought it back. The
// memory keeps its six, its tone, its links and its account, and says where
// its words went (`settled.echo`). A look reads them in the echo while it
// sounds; once it falls under the floor they are gone, and the account is
// all the ring has of them. "Not that one" puts them back while the echo of
// the rewrite it undoes still sounds (restoreFrom). An exchange only: another
// ring's answer, a measurement, a note the author wrote and a dream keep
// their words. A memory settled before Dec 10 keeps its words until it
// settles again.
const wordsMoved = m => !!(m && m.settled && typeof m.settled === 'object' && m.settled.echo);
// --- SAID, NOT ASKED (Dec 10) ---
// What the operator says is said: "Dana said:". Until Dec 10 every line the
// operator said was written "asked", a statement too, and the night settled
// it as a question: on working-7's two-day runs Watson's "Holmes, it is
// Watson. I have hidden the letter under the clock in the study." was given
// to the settle as "Watson asked: …", and in every run where the telling
// settled it came back an ask, "Watson asked where the letter was hidden".
// The words show whether it was a question. Another ring's line is a
// question by the network's own rule, and stays "asked"; the senses report.
function askerOf(m) {
    const place = eyePlaceOf(m);
    return spokenBySenses(m) ? `My senses${place ? ` at the ${place}` : ''} reported` : spokenBySystem(m) ? 'The node said'
        : m.whySource === 'peer' ? `${m.who} asked${askedIn(m)}`
        // What another ring was asked for the operator was a question.
        : isAnswer(m) ? `${capFirst(speakerOf(m))} asked` : `${capFirst(speakerOf(m))} said`;
}
function wordsAsSaid(m) {
    if (!m || m.isIdentity || wordsMoved(m)) return '';
    // What another ring answered: the question as it was asked of it, and its
    // answer as it came (-ax). RECORD cuts it where the question points, as it
    // cuts an exchange; at the end of -aw's walked chain Nemo's answer showed
    // from "…this well:", the count cut away, and nothing could read on.
    if (isAnswer(m)) {
        const asked = m.why ? `${askerOf(m)}: "${String(m.why).replace(/\s+/g, ' ').trim()}"` : '';
        const said = m.what ? `${capFirst(answererOf(m))} answered: "${String(m.what).replace(/\s+/g, ' ').trim()}"` : '';
        return [asked, said].filter(Boolean).join(' ');
    }
    if (!isExchange(m)) return '';
    const reply = m.what && m.what !== LEGACY_WHAT ? String(m.what) : replyOf(m.narrative);
    const asked = spokenBySystem(m) ? (m.event || eventOf(m)) : m.why ? `${askerOf(m)}: "${String(m.why).replace(/\s+/g, ' ').trim()}"` : '';
    // A reply that was only a command is the act it was (THE RECORD IN THE RING'S OWN WORDS),
    // and an exchange that looked, asked or looked closer on the way to its
    // reply says so, in order, and then the reply (THE EXCHANGE, WHOLE, -az).
    const did = actsSaid(m);
    const said = m.act ? (did || lookSaid(m) || String(m.what || actWords(m.act) || ''))
        : reply ? `${did ? `${did} ` : ''}I replied: "${String(reply).replace(/\s+/g, ' ').trim()}"` : '';
    return [asked, said].filter(Boolean).join(' ');
}
// A memory shown whole, as a look shows it: as RECORD would, on one line,
// and, when RECORD shows less than its words, the words as they were said.
// Identity is shown as RECORD shows it. `room` is the most characters it may
// take: the words as said are cut to what the memory leaves of it, at a
// sentence or a word, and keep their start at least.
//
// --- MORE BEHIND IT (-av) ---
// RECORD shows less than a memory's words once it has settled (the account),
// or when what was said or asked runs past the render and is cut where the
// cue points. Until -av a look read the words only once it had settled: a
// long memory that had never come back was shown to a look as RECORD shows
// it, cut to 200 characters. An echo is an earlier version, and shows none.
const AS_SAID = ' As it was said: ';
const moreBehind = m => !!m && !m.isIdentity && !m.echoOf && (isExchange(m) || isAnswer(m)) && !!wordsAsSaid(m)
    && (!!settledOf(m) || String(whatHappened(m)).length > RENDER_CAP || String(m.why || '').length > RENDER_CAP);
// -aw read on in a memory's words a part a call (READING ON); -ay's look reads
// the memory whole in its own call (THE LOOK IS A TURN, in mind.js).
function wholeOf(m, { room = Infinity } = {}) {
    const block = recalledBlockFor(m, { sure: false }).replace(/\s*\n\s*/g, ' ');
    const words = moreBehind(m) ? wordsAsSaid(m) : '';
    const left = room - block.length - AS_SAID.length;
    const shown = words.length > left ? headGist(words, Math.max(60, left)) : words;
    return `${block}${shown ? `${AS_SAID}${shown}` : ''}`;
}
// --- THE RECALLED BLOCK ---
// It renders what happened, then a context line with how it was known, when,
// the ask or a note's own why, and the world's verdict. Each part says what it is, so
// the entity can tell its own words from the operator's ask and from what the
// world said about them (source monitoring).
const LEGACY_WHAT = 'Chat Interaction';   // v3.4's placeholder `what` on an exchange
const isExchange = m => (m.tags || []).includes('chat');
// --- WHAT WAS TOLD STANDS FOR WHAT IS KNOWN (Dec 13, working-18) ---
// Whether what was said in an exchange asked: marked as it is written
// (`question`, in mind.js), and for an exchange written before working-18,
// read from its words, or from the words its echo took when it settled.
// Another ring's line asks. A memory holds something told when it is no
// question and no turn of the node's own: a telling, its settled account, or
// what the ring holds that is no exchange (WHAT A SUBJECT IS FIRED ON, in
// mind.js).
function asksOf(m, data = null) {
    if (!m || !isExchange(m)) return false;
    if (typeof m.question === 'boolean') return m.question;
    if (m.whySource === 'peer') return true;
    const e = !m.why && data ? wordsEchoOf(data, m) : null;
    return /\?\s*$/.test(String(m.why || (e && e.why) || ''));
}
//
// A relation holds something told when a telling is in it, though a question
// made it: `toldIn`, marked where memories cross (integrate(), in mind.js). An
// answer crosses before the line that settled it, which then joins it as an
// echo, so what stood for the thing was a question, and a question is on no
// list. In three runs of four weeks, all 12 things a ring had been put right
// about left its list, and none of the 12 it had simply been told (5.6, Dec 22;
// its kit's trial 10 is one such run).
const holdsTold = (m, data = null) => !!m && !m.echoOf && (!!(m.isIdentity && m.toldIn) || (!asksOf(m, data) && !(isExchange(m) && spokenBySystem(m))));
const spokenBySystem = m => m.who === 'System' || m.whySource === 'system';
// A turn nobody asked for: the node's own voice saying what its senses reported.
const spokenBySenses = m => m.whySource === 'sense';
// The eye's place, from an entry's where: the label before this node's.
const eyePlaceOf = m => String(m.where || '').split(' \u00b7 ').slice(0, -1).pop() || '';

// The reply half of a stored exchange.
function replyOf(narrative) {
    const n = String(narrative || '');
    const i = n.indexOf('I replied: "');
    return i < 0 ? n : n.slice(i + 'I replied: "'.length).replace(/"\s*$/, '');
}

// A system turn's why is never shown: the operator didn't ask it. A note's
// why is its author's reason, and isn't an ask either.
function whyIsOperators(m) {
    if (!m || !m.why) return false;
    if (m.whySource) return m.whySource === 'operator';
    if (m.who === 'System' || !isExchange(m)) return false;
    return !isSystemTurn(m.why);   // an older exchange's why: the marker list decides
}

// What happened. An exchange the node writes now carries it in `what`; an
// older one carries it in its narrative, where a system turn's prompt is not
// part of it.
// A memory the knower has settled is what it wrote (WHAT CAME BACK SETTLES).
const settledOf = m => (m && m.settled && typeof m.settled.text === 'string' && m.settled.text.trim() ? m.settled.text.trim() : '');
// -at kept the words said to a memory whole beside its account when it had
// settled at its first sleep, until it came back (THE INPUT STAYS WHOLE).
// -au takes both out: nothing settles before it comes back, and a look reads
// the words as they were said beside any account (THE LOOK READS THE SOURCE).
function whatHappened(m) {
    if (settledOf(m)) return settledOf(m);
    if (isExchange(m) && m.what && m.what !== LEGACY_WHAT) return String(m.what);
    return spokenBySystem(m) ? replyOf(m.narrative) : String(m.narrative || '');
}

// --- THE SPEAKER (-ai, -am) ---
// Who the ring knows it is speaking to, said in one place: what the ring
// knows of them. It is meant to be a person by default, then a man, a woman
// or an automaton as it learns more, and a name once it has one (Paul, Nov
// 21). -am builds the learning (WHAT THE KNOWER LEARNED OF THEM, below); the
// default is still "the operator", as the field and the crossing said it
// until now, so one thing changes at a time. A memory of what the speaker
// said carries what the ring knew of them (its `speaker`), and every line
// that names them reads it from here. The current speaker, for a line about
// now, is the ring's own `speaker`.
//
// Why now: in the fifth salon, never told a name, Holmes called the operator
// "Watson" in four of his eight relays, and in none of 23 other replies. A
// ring left to guess who it speaks to guesses from its own story.
const SPEAKER_KINDS = ['a man', 'a woman', 'an automaton'];
const knownOf = (m, data) => { const s = m ? m.speaker : data && data.speaker; return s && typeof s === 'object' ? s : null; };
function speakerOf(m = null, data = null) {
    const s = knownOf(m, data);
    return s && typeof s.name === 'string' && s.name.trim() ? s.name.trim() : 'the operator';
}
// What kind they are, once the ring has learned it: said beside the name
// where the speaker is introduced (saidLine, in mind.js), not on every line.
const speakerKind = (m = null, data = null) => { const s = knownOf(m, data); return s && SPEAKER_KINDS.includes(s.kind) ? s.kind : ''; };
const capFirst = t => String(t || '').replace(/^\s*\S/, c => c.toUpperCase());
// The speaker in a word, as the field lists who a subject was with.
const speakerWord = (m, data = null) => speakerOf(m, data).replace(/^(?:the|a|an)\s+/i, '');
// A memory of what the speaker said: the operator's own words to the ring,
// asked or told, and what it did with them. Not another ring's ask, what the
// eyes reported, the node's turn, an answer that came back, a dream, or a
// memory written by hand.
const isTheSpeakers = m => !!m && !m.isIdentity && isExchange(m) && !isAnswer(m) && !(m.tags || []).includes('dream')
    && m.kind !== 'written' && m.whySource !== 'peer' && !spokenBySenses(m) && !spokenBySystem(m)
    && (!m.who || m.who === 'User' || whyIsOperators(m));

// Whose words another ring asked in, when it said (WHOSE WORDS, in
// network.js): ", in the words of Nemo's operator Mara".
const askedIn = m => (m && m.peer && typeof m.peer.words === 'string' && m.peer.words.trim() ? `, in the words of ${m.peer.words.trim()}` : '');

// --- WHAT THE KNOWER LEARNED OF THEM (-am) ---
// The knower says who is speaking, and only when the words say it: asked on
// the operator's turns, it answers from what it is offered, a name or one of
// three kinds (THE ONE SPEAKING, in mind.js). Code reads no name out of the
// words. It checks what the knower wrote before the ring keeps it: a name
// must be in the words just said, and isn't the ring's own or another
// ring's; a kind is one of the three. What the ring knows is its `speaker`:
// { name, kind, since, learned, before }.
//
// A first name, or a first kind, is learned of the one the ring has been
// speaking with since they began (`since`; from the first, when it is
// empty), and the memories of what they said carry it from then: the ring
// has learned who it was talking to, as a person who learns a name at the
// end of an hour knows whose the hour was. A different name is someone
// else, from now; the one before is kept in `before`, and what they said
// keeps theirs. A kind that disagrees with the one kept is left: the first
// stays.
const SPEAKER_NAME = /^[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,2}$/u;
const NOT_A_SPEAKER = /^(?:the|a|an|i|me|my|you|your|operator|user|speaker|someone|somebody|unknown|nobody|none|they|them|he|she|it)$/i;
function speakerFrom(written) {
    const v = String(written || '').replace(/\*+/g, '').replace(/^[\s"'“”‘’]+|[\s"'“”‘’.,;:!?]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!v) return null;
    let name = '', kind = '';
    const about = [];
    for (const part of v.split(/\s*(?:[,;()]|\s(?:and|or)\s|\s[-–—]\s)\s*/).map(x => x.trim()).filter(Boolean)) {
        const k = part.toLowerCase().match(/^(?:an?|the)\s+(man|woman|automaton)\b/);
        if (k && !kind) kind = SPEAKER_KINDS.find(x => x.endsWith(` ${k[1]}`));
        // "a woman who keeps the stall": a kind, and what she says she does.
        const after = k ? part.slice(k[0].length).match(/^\s+who\s+(.+)$/i) : null;
        if (after && after[1].split(/\s+/).length >= 2) about.push(after[1].trim());
        const called = part.match(/\b(?:named|called)\s+([\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,2})/u);
        const n = called ? called[1] : !k && SPEAKER_NAME.test(part) ? part : '';
        if (n && !name && !n.split(/\s+/).some(w => NOT_A_SPEAKER.test(w))) name = n;
        // What they say they are or do (WHAT THEY SAY OF THEMSELVES, below):
        // a part that is neither their name nor their kind, of two words or more.
        // It reads after "who", so it opens in lower case: "Mara speaking" is not one.
        // "the operator who keeps the stall" is what the operator does.
        // "says she is a lantern stall keeper" is what she says she is.
        const said = part.replace(/^(?:(?:the|a|an)\s+)?(?:operator|user|speaker|person|one)\s+who\s+/i, '').replace(/^who\s+/i, '')
            .replace(/^says\s+(?:she|he|they)\s+(?:is\s+|are\s+)?/i, '').trim();
        if (!k && !n && /^\p{Ll}/u.test(said) && said.split(/\s+/).length >= 2 && !said.split(/\s+/).every(w => NOT_A_SPEAKER.test(w))) about.push(said);
    }
    return name || kind || about.length ? { name, kind, about } : null;
}
const plainWords = t => ` ${String(t || '').toLowerCase().replace(/[^\p{L}\p{N}'’]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
// Other rings the ring knows of, by the names its memories keep for them, and
// the names the caller adds (the network's lines).
function ringNamesOf(data, more = []) {
    const out = new Set();
    const add = n => { for (const w of String(n || '').toLowerCase().split(/[^\p{L}\p{N}'’]+/u)) if (w.length > 1) out.add(w); };
    add(data && data.identity && data.identity.name);
    for (const m of (data && data.memories) || []) {
        if (!m) continue;
        if (m.peer && m.peer.name) add(m.peer.name);
        if (m.told) { add(m.told.handle); add(m.told.name); }
    }
    for (const n of more || []) add(n);
    return out;
}
// --- THE KNOWER'S GATES ON THE ONE SPEAKING (Dec 10) ---
// What the gather offers of the one speaking, once code has checked it, and
// before the ring keeps it: a kind, when the ring has none for them yet, and
// what they say of themselves that the ring doesn't hold. The mind asks the
// knower one gate for each (in firstActivation): did they say they are that,
// and is it who they are or something they did once. learnSpeaker keeps what
// passed (`allowKind`, `allowAbout`).
function speakerOffer(data, written, said, { others = [] } = {}) {
    if (!data) return null;
    const got = speakerFrom(written);
    if (!got) return null;
    const was = Object.assign({ name: '', kind: '' }, data.speaker && typeof data.speaker === 'object' ? data.speaker : {});
    const aboutOk = aboutCheckOf(data, said, others);
    const held = new Set((Array.isArray(was.about) ? was.about : []).map(a => aboutKey(a.text)));
    // Someone else, by a new name: nothing of the one before is held for them.
    const other = got.name && was.name && got.name.toLowerCase() !== was.name.toLowerCase();
    return {
        kind: got.kind && (other || !was.kind) ? got.kind : '',
        about: got.about.filter(aboutOk).filter(t => other || ![...held].some(h => { const k = aboutKey(t); return h === k || h.includes(k) || k.includes(h); })),
        // Someone else: what is held is another's, and nothing they say undoes it.
        ...(other ? { other: true, name: got.name } : {})
    };
}
// What they say of themselves, as code checks it (WHAT THEY SAY OF
// THEMSELVES, below): the test, for what was said.
function aboutCheckOf(data, said, others = []) {
    const rings = ringNamesOf(data, others);
    const saidWords = plainWords(said).trim().split(' ').filter(Boolean);
    const stem = w => w.replace(/(?:ing|es|ed|s)$/, '');
    const inWords = w => { const k = stem(w); return k.length >= 3 && saidWords.some(x => x === w || stem(x) === k); };
    const counted = t => plainWords(t).trim().split(' ').filter(w => w.length >= 4 && !STOP_WORDS.has(w));
    const afterWho = t => !/[.?!\u2026]\s*\S/u.test(String(t).trim()) && !/(?:^|[^\p{L}'’])(?:i|i'm|i’m|i've|i’ve|me|my|mine|myself)(?=$|[^\p{L}'’])/iu.test(String(t));
    return t => afterWho(t) && (String(t).match(/[\p{Lu}][\p{L}\p{M}'’-]*/gu) || []).map(w => w.replace(/['’]s$/, ''))
        .every(w => TIME_WORDS.has(w.toLowerCase()) || (plainWords(said).includes(plainWords(w)) && !rings.has(w.toLowerCase())))
        && counted(t).some(inWords) && counted(t).filter(inWords).length * 2 >= counted(t).length;
}
// --- A NAME SAID IS NOT SOMEONE ELSE SPEAKING (Dec 12, working-15) ---
// Who is speaking is held: a first name is learned from what they say, and
// after that only the page changes it (THE PAGE SAYS WHO IS SPEAKING, below).
// On both of working-14's canon floors Watson said "Lestrade sent a note. He
// wants you at the Yard tomorrow at nine.", the gather wrote Lestrade as the
// one speaking, the knower's gate passed him, and every reply after called
// Watson Lestrade. Asked whether the one speaking says they are Lestrade, the
// 8B said yes to a mention as often as to an introduction (draw N, chk). So
// `allowOther` is false unless a caller says otherwise, and a new name in
// what was said is refused.
function learnSpeaker(data, written, said, { at = new Date().toISOString(), others = [], allowKind = false, allowAbout = null, allowOther = false } = {}) {
    if (!data) return null;
    const got = speakerFrom(written);
    if (!got) return null;
    const rings = ringNamesOf(data, others);
    const was = Object.assign({ name: '', kind: '', since: '' }, data.speaker && typeof data.speaker === 'object' ? data.speaker : {});
    const nameOk = n => !!n && plainWords(said).includes(plainWords(n)) && !String(n).toLowerCase().split(/\s+/).some(w => rings.has(w.replace(/['’]s$/, '')));
    // What they say of themselves is in their words: half its words or more
    // are theirs, and it holds no name they don't (WHAT THEY SAY OF
    // THEMSELVES, below).
    // --- HALF ITS WORDS ARE THEIRS (Dec 9) ---
    // Until Dec 9 one word they said was enough. On the real 8B the gather
    // wrote a speaker line every turn, said or not, and on the second it
    // copied the ring's own reply from the stream: "Watson, my dear fellow,
    // what is the meaning of this? A letter, you say? Hidden under the clock
    // in the study?" Watson had just asked where the letter was hidden, so
    // "hidden" was his, and the rest was kept as what he says of himself. Every
    // reply after it opened "You are speaking with Watson, who is you say?
    // Hidden under the clock in the study", and asked where he had left his
    // umbrella, Holmes said under the clock in the study. Of the words that
    // count, "hidden", "clock" and "study", one was his.
    // --- IT READS AFTER "WHO" (Dec 9) ---
    // What is kept is said after their name and "who" on every reply, so it
    // is kept only as a clause that can stand there: no sentence ending
    // inside it, and no "I", "me" or "my", which after "who" are nobody's.
    // In the fifth run on the 8B, with half its words theirs, two lines were
    // kept, and every reply after opened "You are speaking with Watson, who
    // has just handed me a note from Lestrade and is it is Watson. I have
    // hidden the letter under the clock in the study." Asked of his
    // umbrella, Holmes said Watson had handed him a note from Lestrade, and
    // said it was hidden under the clock in the study.
    // The test is aboutCheckOf's (above), which the knower's gates are offered from.
    const aboutOk = aboutCheckOf(data, said, others);
    // What the knower said is who they are passes; what it said they did once
    // is refused, with what code refused (THE KNOWER'S GATES ON THE ONE SPEAKING).
    const gated = t => !allowAbout || allowAbout.has(aboutKey(t));
    const about = got.about.filter(t => aboutOk(t) && gated(t)), refusedAbout = got.about.filter(t => !aboutOk(t) || !gated(t));
    // The name the ring already knows them by, written again, is known: the
    // knower says who is speaking from what it was shown ("by Mara").
    const same = got.name && was.name && got.name.toLowerCase() === was.name.toLowerCase();
    const name = same ? was.name : nameOk(got.name) ? got.name : '';
    // --- A KIND ONLY WHEN THE WORDS SAY IT (Dec 10) ---
    // -aq asked the knower for a kind only when the words say what they are,
    // and nothing held it to that. On working-6's two-day runs on the 8B it
    // wrote "Watson, a man" with nothing said of it, and the ring kept it.
    // Told it is the memory (THE MEMORY IS TOLD ITS FUNCTION, in mind.js),
    // on working-7's first two-day run it wrote "speaker: Watson, an
    // automaton, asking about supper for Mrs. Hudson" when Watson passed on
    // Mrs. Hudson's question. The ring kept it, and every reply after opened
    // "You are speaking with Watson, an automaton." From then until Dec 10 a
    // kind was kept only when what was said held one of a few words for it, a
    // list in code. The knower makes the calls from what it is offered, and
    // code checks them (Paul's word: recall was "still matching words"): now
    // the knower is asked, one gate, whether the one speaking said they are
    // that (THE KNOWER'S GATES ON THE ONE SPEAKING), and a kind is kept only
    // on its yes (`allowKind`).
    const kind = got.kind && allowKind === true ? got.kind : '';
    // A name not kept is someone the ring can't place: nothing said of them is kept either.
    if (got.name && !name) return { refused: got.name };
    if (!name && !kind && !about.length) return { refused: got.kind || refusedAbout.join('; ') };
    // Someone else only when the knower passed it (A NEW NAME IS ASKED, in mind.js).
    if (name && was.name && was.name.toLowerCase() !== name.toLowerCase() && allowOther === false) return { refused: name };
    if (name && was.name && was.name.toLowerCase() !== name.toLowerCase()) {
        const before = (Array.isArray(was.before) ? was.before : []).slice(-7);
        before.push({ name: was.name, kind: was.kind || '', since: was.since || '', until: at, ...(Array.isArray(was.about) && was.about.length ? { about: was.about } : {}) });
        data.speaker = { name, kind: kind || '', since: at, learned: at, before };
        holdAbout(data.speaker, about, at);
        return { learned: 'someone else', speaker: data.speaker, ...(about.length ? { about } : {}) };
    }
    let what = '';
    if (name && !was.name) { was.name = name; what = 'name'; }
    if (kind && !was.kind) { was.kind = kind; what = what ? 'name and kind' : 'kind'; }
    const told = holdAbout(was, about, at);
    if (what) was.learned = at;
    data.speaker = was;
    if (!what && !told) return { known: true, ...(refusedAbout.length ? { refused: refusedAbout.join('; ') } : {}) };
    if (what) {
        const stamp = speakerStamp(data);
        for (const m of data.memories || []) if (isTheSpeakers(m) && (!was.since || String(m.created || '') >= was.since)) m.speaker = Object.assign({}, stamp);
    }
    return { learned: what || 'what they say of themselves', speaker: data.speaker, ...(told ? { about } : {}), ...(refusedAbout.length ? { refused: refusedAbout.join('; ') } : {}) };
}
// --- THE PAGE SAYS WHO IS SPEAKING (Dec 12, working-15) ---
// The page holds a field for who is speaking, and each of the operator's
// turns carries it when it is filled: the operator label Paul has planned. It
// is the one place a name changes. A name the ring holds already is nothing
// new. A first name is learned, and the memories of what they said since the
// ring began speaking with them carry it, as a first name the gather read
// does. A different name is someone else from now, and the one before is
// kept in `before`, as it was when what was said could change it. A name is
// a word or a few, as a person writes it: no more than SPEAKER_NAME_CHARS.
const SPEAKER_NAME_CHARS = 60;
function nameSpeaker(data, written, at = new Date().toISOString()) {
    if (!data) return null;
    const name = String(written || '').replace(/\s+/g, ' ').trim().replace(/^["'“”‘’]+|["'“”‘’.,;:!?]+$/g, '');
    if (!name || name.length > SPEAKER_NAME_CHARS || !/\p{L}/u.test(name)) return null;
    const was = Object.assign({ name: '', kind: '', since: '' }, data.speaker && typeof data.speaker === 'object' ? data.speaker : {});
    if (was.name && was.name.toLowerCase() === name.toLowerCase()) return { known: true };
    if (!was.name) {
        was.name = name;
        was.learned = at;
        data.speaker = was;
        const stamp = speakerStamp(data);
        for (const m of data.memories || []) if (isTheSpeakers(m) && (!was.since || String(m.created || '') >= was.since)) m.speaker = Object.assign({}, stamp);
        return { learned: 'name', speaker: data.speaker };
    }
    const before = (Array.isArray(was.before) ? was.before : []).slice(-7);
    before.push({ name: was.name, kind: was.kind || '', since: was.since || '', until: at, ...(Array.isArray(was.about) && was.about.length ? { about: was.about } : {}) });
    data.speaker = { name, kind: '', since: at, learned: at, before };
    return { learned: 'someone else', speaker: data.speaker };
}
// --- WHAT THEY SAY OF THEMSELVES (-au) ---
// The one speaking is a relationship, as another ring is (the network) and
// as the author's relationships are: someone, and what they are to the ring.
// Until -au the ring kept a name and a kind. In the twelfth salon Mara said
// "I'm Mara, I keep the lantern stall at the Saturday market", the gather
// read "Mara speaking, a lantern stall keeper", and the ring kept "Mara":
// what she said of herself was filed under the pane she asked about, and on
// Monday Weller "never had the street or the corner". Now the gather says what
// they say they are or do, after their name, and the ring keeps it with
// them, on the one function: said again, it gains; each turn of theirs, the
// rest tick, and under the floor one leaves; past capacity, the lightest. It
// holds no name their words don't, and none of another ring. It is shown
// where they are: in the reply's opening, and beside them in the field.
const TIME_WORDS = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march',
    'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'i']);
const aboutKey = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function holdAbout(person, about, at) {
    const p = config.scales.person;
    if (!person || !about || !about.length) return false;
    const held = Array.isArray(person.about) ? person.about : [];
    for (const t of about) {
        const k = aboutKey(t);
        if (!k) continue;
        // The same said again, or said more fully: one thing they said of themselves.
        const x = held.find(a => { const h = aboutKey(a.text); return h === k || h.includes(k) || k.includes(h); });
        if (x) {
            x.w = weigh(Number.isFinite(x.w) ? x.w : p.start, 0, 1, p).w;
            if (k.length > aboutKey(x.text).length) x.text = t;
            x.at = at;
        } else held.push({ text: t, w: p.start, at });
    }
    person.about = held.sort((a, b) => b.w - a.w).slice(0, p.capacity);
    return true;
}
// --- IN THEIR OWN WORDS (Dec 12) ---
// What they said of themselves, kept as they said it when the gather's clause
// for it did not pass (IN THEIR OWN WORDS, in mind.js). It weighs and fades
// on the person scale as a clause does, and the same words said again are one.
function holdWords(person, said, at) {
    const p = config.scales.person;
    const t = String(said || '').replace(/\s+/g, ' ').trim();
    if (!person || !t) return false;
    const held = Array.isArray(person.about) ? person.about : [];
    const k = aboutKey(t);
    const x = held.find(a => aboutKey(a.text) === k);
    if (x) {
        x.w = weigh(Number.isFinite(x.w) ? x.w : p.start, 0, 1, p).w;
        x.at = at;
        x.said = true;
    } else held.push({ text: t, w: p.start, at, said: true });
    person.about = held.sort((a, b) => b.w - a.w).slice(0, p.capacity);
    return true;
}
// One of their turns: what they said of themselves ticks.
function tickSpeaker(data) {
    const p = config.scales.person;
    const s = data && data.speaker;
    if (!s || !Array.isArray(s.about)) return;
    s.about = s.about.map(a => Object.assign(a, { w: weigh(Number.isFinite(a.w) ? a.w : p.start, 1, 0, p).w })).filter(a => a.w >= p.floor);
    if (!s.about.length) delete s.about;
}
// What they say of themselves, the heaviest first, as `n` characters hold.
// --- NEWEST FIRST, WITH WHEN (Dec 12) ---
// What they say of themselves is shown with when they said it, newest first,
// as where a thing is now is (A THING'S PLACE IN THE WORDS IT WAS SAID IN). A
// newer line stands beside an older one, and the reply reads which holds:
// "works nights at the hospital" stood in the opening on four of six Dana
// floors after she said she works days, because nothing took it back.
// --- ROOM FOR THEIR WORDS AND A LINE BESIDE THEM (Dec 12, working-15) ---
// 240 characters held their words, up to THEIR_WORDS_CAP, and little more, so
// a newer line in their words left the older one out. 320 holds both. The
// room grows with the window (`grow`, from the reply's builder).
const ABOUT_CHARS = 320;
function aboutOf(data, n = ABOUT_CHARS) {
    const s = data && data.speaker;
    const out = [];
    let room = n;
    const list = (s && Array.isArray(s.about) ? s.about : []).slice()
        .sort((x, y) => ((Date.parse(y.at) || 0) - (Date.parse(x.at) || 0)) || (y.w - x.w));
    for (const a of list) {
        const t = String(a.text || '').replace(/\s+/g, ' ').trim();
        if (!t) continue;
        const age = a.at ? ageOf(a.at) : '';
        const line = `${a.said ? `said "${t.replace(/"/g, "'")}"` : afterWho(t)}${age ? ` (${age})` : ''}`;
        if (line.length > room) continue;
        out.push(line);
        room -= line.length + 2;
    }
    return out;
}
// Said after "who". The knower is asked for words that could follow it
// ("keeps the lantern stall"), and these are said as written. Anything else
// is said with "is": a thing they are ("is a woman"), and, since Dec 9, a
// place, a state or a doing ("is at the desk tonight", "is new here", "is
// sitting by the window"). "Ada, at the desk tonight" had come out "Ada, who
// at the desk tonight" (the live evening, Dec 8). A word or two of when
// ("always", "never") is read past.
const NOT_AFTER_WHO = /^(?:a|an|the|at|in|on|from|with|by|near|behind|beside|across|inside|outside|under|over|of|for|to|into|about|around|here|there|back|home|new|not|no|out|up|down|off|still)\b/i;
const OFTEN = /^(?:always|never|often|usually|sometimes|just|also|only|once|now)\s+/i;
const DOES = /^(?:is|was|are|were|has|had|have|does|did|can|could|will|would|shall|should|may|might|must)\b|^\p{L}+(?:(?<!s)s|ed)\b(?!')/iu;
const afterWho = t => { const rest = String(t).replace(OFTEN, ''); return !NOT_AFTER_WHO.test(rest) && DOES.test(rest) ? t : `is ${t}`; };
const listed2 = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const whoTheyAre = (data, grow = 1) => { const a = aboutOf(data, Math.round(ABOUT_CHARS * Math.max(1, Number(grow) || 1))); return a.length ? `who ${listed2(a)}` : ''; };
// What a memory of the speaker carries: what the ring knew of them.
const speakerStamp = data => { const s = (data && data.speaker) || {}; return Object.assign({ name: String(s.name || '') }, s.kind ? { kind: s.kind } : {}); };

// --- THE RECORD IN THE RING'S OWN WORDS (-ai) ---
// The record is the ring's memory and the next call's prompt at once, so its
// words come back around: every word shown is a key into the library the
// model was trained on. "User asked:", "System prompted:", "Dream Synthesis"
// and a bare "[ASK: Adler]" open a chat log or a system log, not the ring. In
// the second salon a gather with no self read Holmes's own barometer as "the
// assistant's", and the -ai A/B had a Haiku gather say the operator wanted
// "Claude's opinion". So what is shown of a memory is built from its fields,
// in the ring's words: the operator asked, my senses reported, Adler asked, an
// answer came back; and a reply that was only a command is shown as the act
// it was. What is stored is not rewritten to show it.
const ASK_TAG = /^\s*\[ASK:\s*"?([^"\]]+)"?\]\s*$/i, FOCUS_TAG = /^\s*\[FOCUS:\s*"?([^"\]]+)"?\]\s*$/i;
// The reply's look, as the act it is (THE LOOK IS A TURN, -ay, in mind.js):
// what it said before looking, and that it looked. It is not an ask or a
// focus: nothing is asked of another ring or an eye, and no answer is bound
// to it; the page's delivery of it is a turn of its own.
const LOOK_TAG = /^\s*\[\s*LOOK(?:\s*:\s*\d+)?\s*\]\s*$/i;
const lookSaid = m => (m && typeof m.act === 'string' && LOOK_TAG.test(m.act)
    ? (m.held ? `I said: "${String(m.held).replace(/\s+/g, ' ').trim()}" and looked.` : 'I looked.') : '');
// The act a command was, in words: what -ai stores in place of the command.
function actWords(tag) {
    const t = String(tag || ''), a = t.match(ASK_TAG), f = t.match(FOCUS_TAG);
    return a ? `I asked ${a[1].trim()}.` : f ? `I asked my eyes for a closer look: ${f[1].trim()}.` : '';
}
// --- THE EXCHANGE, WHOLE (-az, in mind.js) ---
// One exchange is one memory, and what it said and did on the way to its
// reply is in it, in order: each look, ask or closer look, with the words said
// before it, as they were said. A look whose memory was gone by its delivery
// says it couldn't remember.
const actVerb = tag => {
    const t = String(tag || ''), a = t.match(ASK_TAG), f = t.match(FOCUS_TAG);
    return LOOK_TAG.test(t) ? 'looked' : a ? `asked ${a[1].trim()}` : f ? `asked my eyes for a closer look: ${f[1].trim()}` : '';
};
const actLine = x => {
    const v = actVerb(x && x.act);
    if (!v) return '';
    // A look whose memory was gone by its delivery; an ask no answer came back to.
    const after = x.gone ? ", and couldn't remember" : x.none ? ', and no answer came' : '';
    return x.held ? `I said: "${String(x.held).replace(/\s+/g, ' ').trim()}" and ${v}${after}.` : `I ${v}${after}.`;
};
const actsSaid = m => (m && Array.isArray(m.acts) ? m.acts.map(actLine).filter(Boolean).join(' ') : '');
// On a line cut short, the acts in a word or two, and then the reply.
const actsShort = m => {
    const acts = m && Array.isArray(m.acts) ? m.acts : [];
    const v = [...new Set(acts.map(x => { const t = String(x && x.act || ''), a = t.match(ASK_TAG); return LOOK_TAG.test(t) ? 'looked' : a ? `asked ${a[1].trim()}` : FOCUS_TAG.test(t) ? 'looked closer' : ''; }).filter(Boolean))];
    return v.length ? `I ${v.join(', ')}, and replied` : '';
};
// What a system turn was, in the ring's words: what -ai stores as its event,
// or what an older delivery's line says.
function eventOf(m) {
    if (m && typeof m.event === 'string' && m.event.trim()) return m.event.trim();
    const why = String((m && m.why) || '');
    const a = why.match(/^\s*\[ANSWER RECEIVED[^\]]*\]\s*(.+?) has answered/i);
    if (a) return `${a[1].trim()}'s answer came back.`;
    // The ask that brought nothing back (THE ERRAND KEEPS ITS MIND, -ao, in mind.js).
    const n = why.match(/^\s*\[NO ANSWER[^\]]*\]\s*You asked\s+(.+?),\s*and\b/i);
    if (n) return `I couldn't ask ${n[1].trim()}.`;
    if (/^\s*\[FOVEAL SCAN COMPLETE/i.test(why)) return 'My eyes looked again.';
    // The page's delivery of the reply's look (THE LOOK IS A TURN, -ay, in mind.js).
    if (/^\s*\[REMEMBERED\b/i.test(why)) return 'I looked, and remembered.';
    return why.trim() ? `The node said: "${cutWords(why, 56)}".` : '';
}
// Cut at a word, with an ellipsis, so a line never stops mid-word.
function cutWords(text, n) {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (t.length <= n) return t;
    const head = t.slice(0, Math.max(1, n - 1)), sp = head.lastIndexOf(' ');
    return `${(sp > n / 3 ? head.slice(0, sp) : head).replace(/[\s,;:.—-]+$/, '')}…`;
}
// A memory's words, whole or cut: the first part says who said what to the
// ring (the ask, what the eyes reported, an event), and the rest is what the
// ring said back. Cut, the first part is cut first, so the ring's own reply
// keeps its room: in the second salon a stream line cut at 100 characters
// showed Alice's push and not her refusal, and the next morning's reading
// had her "playing Dinah".
const LINE_BODY = 180;
// `asked` is the room for what was asked, when a line is given more than its
// share (THE NEWEST, AS IT WAS SAID, in mind.js). `theirs` keeps the first
// part alone, what was said to the ring, and leaves its reply out (THE GATHER
// HEARS WHAT WAS SAID TO IT, in mind.js).
// --- WHAT WAS SAID, WHOLE (Dec 13, working-18) ---
// A line that leaves the ring's reply out gives what was said the whole of
// its room. Working-17 left out the reply and kept the cut that had made room
// for it, so on its floors 9 of 45 gathers were given the older line cut at
// about 56 characters ("I moved the spare key last night. It is in the
// kitchen…"), and filled in the rest themselves ("spare key is in the
// kitchen"). Paul: "The input must be virgin, but the interpretation can be
// compressed."
function wordsOf(m, cut = false, body = LINE_BODY, asked = 0, theirs = false) {
    if (!m) return '';
    const B = body, ASKED = asked > 0 ? asked : theirs ? B : Math.min(56, Math.round(body / 3));
    const c = (t, n) => (cut ? cutWords(t, n) : String(t ?? '').replace(/\s+/g, ' ').trim());
    const dream = (m.tags || []).includes('dream');
    // Settled, it is what the knower wrote, and no one's quoted words (WHAT CAME BACK SETTLES).
    if (settledOf(m)) return c(settledOf(m), B);
    if (isAnswer(m)) return `${m.who} said: "${c(m.what, B - String(m.who).length - 8)}"`;
    if (dream) { const nm = typeof m.name === 'string' && m.name.trim() ? `${m.name.trim()}: ` : ''; return `${nm}${c(m.narrative, B - nm.length)}`; }
    if (!isExchange(m)) {
        const title = m.what && m.what !== LEGACY_WHAT && m.what !== 'Dream Synthesis' ? `${m.what}: ` : '';
        return `${title}${c(m.narrative || m.what, B - title.length)}`;
    }
    let first;
    if (spokenBySenses(m)) { const p = eyePlaceOf(m); first = `My senses${p ? ` at the ${p}` : ''} reported: "${c(m.why, ASKED)}".`; }
    else if (m.whySource === 'peer') first = `${m.who} asked${askedIn(m)}: "${c(m.why, ASKED)}".`;
    else if (spokenBySystem(m)) first = eventOf(m);
    // What the operator says is said (SAID, NOT ASKED).
    else if (m.why) first = `${capFirst(speakerOf(m))} said: "${c(m.why, ASKED)}".`;
    else return c(m.narrative, B);
    if (theirs) return first;
    const act = lookSaid(m) || actWords(m.act) || actWords(m.what);
    const said = whatHappened(m);
    // An exchange that looked, asked or looked closer on the way to its reply (-az).
    const lead = !act ? actsShort(m) : '';
    return `${first} ${act || `${lead || 'I replied'}: "${c(said, Math.max(Math.round(B * 0.55), B - first.length - (lead ? lead.length - 9 : 0)))}"`}`.trim();
}
// One line of the recent stream: what it was, how long ago in the words' own
// terms, and its words, cut.
// The gather's lines hold 180 characters of words (the -ai A/B); the
// reply's recent stream is given less, since what the author wrote beside
// the memories takes what its window leaves (WHAT THE AUTHOR WROTE).
function lineOf(m, now = Date.now(), body = LINE_BODY, asked = 0, theirs = false) {
    const age = ageOf(m.created, now);
    return `[${(m.tags || []).includes('dream') ? 'DREAM' : 'MEM'}${age ? ` · ${age}` : ''}] ${wordsOf(m, true, body, asked, theirs)}`;
}

// --- TIME TOLD IN THE WORDS' OWN TERMS (-ai) ---
// Time is told between two: when a thing was, and now. An age in hours told
// it to the model and not to the reader. In the second salon Dupin's operator
// said "this morning" at 6:36 one evening; asked the next morning, Dupin
// quoted "this morning" back, beside "told 14 hours ago". In the -ai A/B the
// same reply led with "Told 14 hours ago:" still said "this morning". Led
// with "Told yesterday evening, 14 hours ago:", neither of two carried it
// into today, and one said the morning in question was yesterday's. In the
// third salon's repeats of Dupin's morning reply, all three that answered
// said so. So an age six hours old, or from
// another day, says the part of the day it was, in the terms the words use.
// A night belongs to the evening before it: a dream at 12:58 was last night.
const HOUR_MS = 3600000, DAY_MS = 86400000;
const partOf = h => (h < 5 || h >= 21 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening');
function dayPartOf(t, now) {
    const h = new Date(t).getHours(), nh = new Date(now).getHours();
    const night = ms => (new Date(ms).getHours() < 5 ? ms - 5 * HOUR_MS : ms);
    const midnight = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const days = Math.round((midnight(nh < 5 ? night(now) : now) - midnight(night(t))) / DAY_MS);
    const part = partOf(h);
    const phrase = days === 0 ? (part === 'night' ? 'tonight' : `this ${part}`)
        : days === 1 ? (part === 'night' ? 'last night' : `yesterday ${part}`)
        : days > 1 && days <= 6 ? `${new Date(night(t)).toLocaleDateString('en-US', { weekday: 'long' })} ${part}` : '';
    return { days, phrase };
}
// --- A DAY BY ITS NAME (-as) ---
// What is kept past today says its day by name: "Sunday morning", or past a
// week its date, never "this morning" or "yesterday", which are wrong the
// next day. In the tenth salon the knower was told the story "came back this
// morning, 14 hours ago" and settled it as "Sam Weller asked about it today",
// and the line moved into identity that night as written. The same prompt
// gave the story's age as "yesterday morning, 2 days ago".
function dayNameOf(at, now = Date.now()) {
    const t = Date.parse(at);
    if (!Number.isFinite(t)) return '';
    const night = ms => (new Date(ms).getHours() < 5 ? ms - 5 * HOUR_MS : ms);
    const d = new Date(night(t));
    return now - t > 6 * DAY_MS ? d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
        : `${d.toLocaleDateString('en-US', { weekday: 'long' })} ${partOf(new Date(t).getHours())}`;
}
// --- WHAT'S DUE (-av) ---
// The time home. The gather is asked, on the operator's turn, whether what
// was said sets something for a day to come, and the knower answers with the
// day by its name and what is due (DUE_LINE, in mind.js); the memory keeps
// the day and what: { on: '2026-11-30', what }. The day is the first one
// with that name from the day it was said, that day itself included; "next
// Monday", said on a Monday, is a week on. A line that names no day, or
// nothing due, is none.
//
// The reply's opening says it: on its day ("Due today: …"), the day before
// ("Due tomorrow: …"), and, when the one it is with is speaking, on any day
// before it ("Due Monday: …"); once its day has passed it is let go. In
// people an intention is held apart from other memories, readier to come up
// until it is done (Goschke and Kuhl), and it comes up two ways: something
// tied to it shows up, the person, or the clock, checked more and more as the
// time nears (Ceci and Bronfenbrenner's cupcakes). Until -av nothing in the
// ring held "Monday at noon": in the thirteenth salon it came up on Monday
// because Mara asked what Weller was holding for her.
//
// A day is told as the ring tells it: a night belongs to the day before it
// (dayNow, in mind.js). One due line a subject and a day, the newest; at most
// DUE_SHOWN, the soonest first.
const DAY_WORDS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DUE_CAP = 140, DUE_SHOWN = 2;
const nightOf = ms => (new Date(ms).getHours() < 5 ? ms - 5 * HOUR_MS : ms);
const keyOfDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// The day a moment belongs to, and the day `add` days after it, at noon, so a
// change of the clocks never moves it.
function dayKeyOf(ms, add = 0) {
    const d = new Date(nightOf(ms));
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + add);
    return keyOfDate(d);
}
const DUE_DAY = /^(?:(on|this|next|by|come)\s+)?(today|tonight|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b[\s,;:.–—-]*(.*)$/i;
function dueOf(line, at) {
    const t = String(line ?? '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
    const m = t.match(DUE_DAY), when = Date.parse(at);
    if (!m || !Number.isFinite(when)) return null;
    const what = m[3].replace(/^[\s,;:.–—-]+|[\s.]+$/g, '').trim();
    if (!what) return null;
    const word = m[2].toLowerCase();
    let add = word === 'today' || word === 'tonight' ? 0 : word === 'tomorrow' ? 1
        : (DAY_WORDS.indexOf(word) - new Date(nightOf(when)).getDay() + 7) % 7;
    if (add === 0 && /^next$/i.test(m[1] || '') && DAY_WORDS.includes(word)) add = 7;
    return { on: dayKeyOf(when, add), what: what.length > DUE_CAP ? headGist(what, DUE_CAP) : what };
}
// --- WHAT IS DUE WAS SAID ON ITS TURN (Dec 14, working-23) ---
// The gather is shown the last two things said before the turn (THE GATHER
// HEARS WHAT WAS SAID TO IT, in mind.js), and the floor's 8B read a due from
// them into turns that never said it. Two turns after Lestrade's note, asked
// "What was the key word in the Tarleton cipher?", it wrote "due: tomorrow at
// nine" on working-18's and working-21's canon floors. On working-21's, every
// reply page of the next day opened "Due today: at nine. Due today: at
// nine.", and the reply to "Was Lestrade's note about the Tarleton case?"
// began with those words. On working-20's the line was there once, and the
// reply said the note was not about the case. Told "The neighbor's dog barked
// half the night." on working-15's Dana floor, it wrote "due: today, getting
// a new key cut" from the shed key told before. Of the 13 dues the floors' 8B
// wrote that code kept, from working-14 to working-21, those 3 were the only
// ones whose turn had not said every word of what is due (runs-w23/dues.txt).
//
// So a due is kept when every word of what is due was said on its turn, as a
// now line is (WHAT IS TRUE NOW, below), with two differences. The day is the
// knower's to read, so "in the morning" can be tomorrow, and only what is due
// is checked. A question may set something due ("Can you remind me on Monday
// to call Mara?"), so a question is not passed over. Numbers are words too:
// "nine" and "9" are one hour, and a "9" that was not said is not heard.
const NUMBER_OF = new Map([...NUMBER_WORDS.slice(0, 21).map((w, i) => [w, String(i)]), ['thirty', '30'], ['forty', '40'], ['fifty', '50']]);
const dueWords = s => {
    const t = String(s ?? '').toLowerCase().replace(/[a-z]+/g, w => (NUMBER_OF.has(w) ? ` ${NUMBER_OF.get(w)} ` : w));
    return new Set([...getTokens(t), ...(t.match(/\d+/g) || []).map(n => String(Number(n)))]);
};
function dueFrom(line, said, at) {
    const owed = dueOf(line, at);
    if (!owed) return null;
    const t = String(line ?? '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
    const words = dueWords((t.match(DUE_DAY) || [])[3] || owed.what);
    if (!words.size) return { refused: t, why: 'it gives nothing that is due' };
    const heard = dueWords(said);
    if ([...words].some(w => !heard.has(w))) return { refused: t, why: 'not all of what is due was said on this turn' };
    return owed;
}
const weekdayOfKey = key => { const [y, mo, d] = String(key).split('-').map(Number); return new Date(y, mo - 1, d, 12).toLocaleDateString('en-US', { weekday: 'long' }); };
// What's due, as the reply's opening says it. `speaking` is the operator's
// turn: the one speaking is who the ring knows is speaking now.
function dueLines(data, now = Date.now(), { speaking = false } = {}) {
    const today = dayKeyOf(now), tomorrow = dayKeyOf(now, 1);
    const who = speaking ? String(((data && data.speaker) || {}).name || '').trim().toLowerCase() : '';
    const kept = new Map();
    for (const m of (data && data.memories) || []) {
        if (!m || m.isIdentity || m.echoOf || !m.due || typeof m.due.on !== 'string' || !m.due.what) continue;
        if (m.due.on < today) continue;
        const near = m.due.on === today || m.due.on === tomorrow;
        const theirs = !!who && String((m.speaker && m.speaker.name) || '').trim().toLowerCase() === who;
        if (!near && !theirs) continue;
        const key = `${subjectKey(thingsOf(m).what) || m.id}|${m.due.on}`;
        const was = kept.get(key);
        if (!was || (Date.parse(m.created) || 0) >= (Date.parse(was.created) || 0)) kept.set(key, m);
    }
    return [...kept.values()]
        .sort((a, b) => (a.due.on < b.due.on ? -1 : a.due.on > b.due.on ? 1 : (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0)))
        .slice(0, DUE_SHOWN)
        .map(m => `Due ${m.due.on === today ? 'today' : m.due.on === tomorrow ? 'tomorrow' : weekdayOfKey(m.due.on)}: ${String(m.due.what).replace(/[\s.!?;,]+$/, '')}.`);
}
// --- WHAT IS TRUE NOW (Dec 10) ---
// The thing's home. The six have homes: who, the one speaking (THE SPEAKER);
// where, the place (WHERE IS WHAT WAS SAID); when, what is due (WHAT'S DUE);
// and what, the subject. Nothing held how a thing is now. On working-6's and
// working-7's two-day runs, Watson moved the letter to the desk drawer, and
// asked where it was now, Holmes said under the clock: the line that opens
// every reply had kept "who has hidden the letter under the clock in the
// study", and it answered in memory's place. A latch holds a state: a
// telling sets it and a later telling resets it, and the tellings stay as
// what set it.
//
// So the gather, on the operator's turn, says how something is now when what
// was said says it (NOW_LINE, in mind.js): the thing, then how it is. Code
// keeps it when every word of it was said, in a sentence that is no question
// ("Where is the key now?" sets nothing). The memory keeps it as it keeps
// what is due: { thing, is }. The newest for a thing is what is true now of
// it. It goes with its memory, on the one function: a memory forgotten takes
// its state with it, and an older telling may stand again.
//
// The reply's opening says it when a memory that told of the thing came to
// mind (A THING'S LINES BY WHAT CAME TO MIND, below). "So now, as Dana said
// yesterday evening: the spare key, in the kitchen drawer." The reply decides
// what to make of it.
//
// --- THE QUESTION NAMES ITS THING (Dec 23) ---
// A telling that puts an answer right often names its thing only as the
// question did. Told "The letter is under the clock.", asked "Where is the
// letter?", and told "It's in the desk drawer.", the floor's 8B settled his
// answer with the telling, slept, and asked again said under the clock
// (runs-w26, llama-night-clock.out): the reply opened "So now, as the operator
// said 16 minutes ago: "The letter is under the clock."", because "the letter,
// in the desk drawer" was refused, the letter not being said. So when the
// telling settles an answer (AN ANSWER STAYS OPEN, in mind.js), the thing may
// be named in the words of the question that answer was to (`named`). How it
// is must still be said, outside a question, and a question alone still sets
// nothing.
const NOW_CAP = 140, NOW_SHOWN = 2;
function nowFrom(line, said, named = '') {
    const t = String(line ?? '').replace(/\*+/g, '').replace(/^[\s"'“”]+|[\s"'“”.]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    // Asked for the thing, then, after a comma, how it is, the real 8B wrote it
    // as a sentence: "the letter is hidden under the clock" (gates39, chk,
    // Dec 10). Of the 78 now lines it wrote in the fork's two-day runs, none
    // put the thing before a comma. So with no comma the thing is what comes
    // before its first is or are.
    let at = t.search(/\s*[,;:]\s*/), cut = /^\s*[,;:]\s*/;
    if (at <= 0) { at = t.search(/\s(?:is|are)\s/i); cut = /^\s(?:is|are)\s/i; }
    const thing = at > 0 ? t.slice(0, at).trim() : '';
    const is = at > 0 ? t.slice(at).replace(cut, '').trim() : '';
    if (!thing || !is) return { refused: t, why: 'it gives no thing and how it is' };
    // Every word of it was said, in a sentence that is no question.
    const statements = String(said ?? '').split(/(?<=[.!?])\s+/).filter(x => !/\?["'”’)\]]*\s*$/.test(x.trim()));
    const heard = new Set(getTokens(statements.join(' ')));
    const words = getTokens(t);
    if (!words.length || words.some(w => !heard.has(w))) {
        const naming = new Set([...heard, ...getTokens(named)]), how = getTokens(is);
        if (!named || !how.length || how.some(w => !heard.has(w)) || getTokens(thing).some(w => !naming.has(w))) return { refused: t, why: 'not all of it was said, outside a question' };
    }
    return { thing: subjectOf(thing), is: is.length > NOW_CAP ? headGist(is, NOW_CAP) : is };
}
// What is true now of the things what was said names: a thing's newest
// telling and the one before it, newest thing first, at most NOW_SHOWN things.
// --- WHAT IS TRUE NOW STAYS WHEN ITS MEMORY MOVES UP (Dec 11) ---
// A memory that moves up keeps its now, and the line read past every memory
// in identity, so the thing's place left the opening the night its telling
// moved up (two-w9-b: the spare key, under the blue flowerpot). It is read
// there too now. A memory that joins a relation already held becomes an
// echo, which the line reads past, so its now goes to the relation with
// when it was said and by whom (WHAT CAME WITH IT, in mind.js), and the
// newest still stands.
const nowAt = m => Date.parse((m.now && m.now.at) || m.created) || 0;
// --- A THING'S PLACE IN THE WORDS IT WAS SAID IN (Dec 12) ---
// The line gave a thing as the gather named it, and kept the newest telling
// of each name. Told "Mycroft sent a letter too. I put it in the Persian
// slipper.", the canon floor's gather wrote "now: the letter is in the
// Persian slipper" beside "what: Mycroft sent a letter too", and the desk
// drawer Watson had moved his own letter to left the opening. Asked where
// the letter was now, Holmes said under the clock. Code had decided two
// letters were one because the gather named them alike, and the knower,
// asked yes or no whether two tellings were of one thing, had said no to
// all twelve pairs (draws11, chk). So the line gives a thing's newest
// telling and the one before it, each in the words it was said in, and the
// reply reads which one moved what. Two tellings that give the same place
// are given once. A telling whose words went with an echo that has faded
// is given as the gather read it.
const NOW_WORDS = 200;
// The words a now was said in: the memory's own, its echo's when a settle
// took them (THE WORDS GO WITH THE ECHO), or the relation's, kept when the
// memory joined it (WHAT CAME WITH IT, in mind.js). Words that do not hold
// how the thing is are not its telling, and give nothing.
function nowSaidOf(m, all) {
    const own = m.now && typeof m.now.said === 'string' && m.now.said.trim() ? m.now.said : typeof m.why === 'string' ? m.why : '';
    const echo = own ? null : (all || []).find(x => x && x.echoOf === m.id && typeof x.why === 'string' && x.why.trim());
    const said = String(own || (echo && echo.why) || '').replace(/\s+/g, ' ').trim();
    const heard = new Set(getTokens(said));
    if (!said || !getTokens(m.now.is).every(w => heard.has(w))) return '';
    if (said.length <= NOW_WORDS) return said;
    const its = new Set(getTokens(`${m.now.thing} ${m.now.is}`));
    const hold = sentencesOf(said).filter(x => getTokens(x).some(w => its.has(w))).join(' ');
    return hold && hold.length <= NOW_WORDS ? hold : headGist(hold || said, NOW_WORDS);
}
// --- A THING'S LINES BY WHAT CAME TO MIND (Dec 12, working-15) ---
// Until working-15 a thing's lines opened the reply when the words of what was
// said, with the gather's what, held every word of the thing. A question that
// named it got them whether or not they bore on it, and one that did not name
// it ("Where did I put it?") got none. Paul, Dec 12: "matching words doesnt
// work. we match meaning. that what the knower does." Now `came` holds the
// memories that came to mind on the turn, by the firings, and a thing's lines
// open the reply when one of its tellings is among them. Its newest telling
// and the one before it are given, whichever of them came to mind: a latch
// says how a thing is now, whichever telling brought it up. At most `shown`
// things, the newest first.
function nowLines(data, came, now = Date.now(), skip = [], shown = NOW_SHOWN) {
    const ids = came instanceof Set ? came : new Set(came || []);
    const passOver = new Set(skip || []);
    if (!ids.size) return [];
    const all = (data && data.memories) || [];
    const tellings = new Map();
    for (const m of all) {
        if (!m || m.echoOf || !m.now || !m.now.thing || !m.now.is) continue;
        // Shown wrong since it was said (WHAT IT WAS TOLD CAN BE THE FIRST HALF).
        // Only a telling: once an answer that was wrong has become part of the
        // ring, its `now` is the line that put it right, from the same moment.
        // Read as shown wrong, the correction dropped out of the opening
        // (5.6, Dec 24).
        const by = m.undone || (m.settledBy && m.settledBy.wrong && !asksOf(m, data) ? m.settledBy : null);
        if (by && nowAt(m) <= Date.parse(by.at)) continue;
        const key = [...new Set(getTokens(m.now.thing))];
        if (!key.length) continue;
        // --- WHAT IS TRUE NOW FOLLOWS THE SUBJECT (Dec 14, working-19) ---
        // A thing's tellings are found by the subject they were filed with (A
        // TELLING IS FILED WITH WHAT IT IS ABOUT, in mind.js), not by the
        // gather's word for the thing: on working-18's canon floor "the
        // letter" Watson hid was now in the Persian slipper, by Mycroft's.
        const k = subjectKey(thingsOf(m).what) || subjectKey(m.now.thing) || key.join(' ');
        // A thing the turn itself says is so now is read in what was just said.
        if (passOver.has(k)) continue;
        if (!tellings.has(k)) tellings.set(k, []);
        tellings.get(k).push(m);
    }
    for (const [k, ms] of [...tellings]) if (!ms.some(m => ids.has(m.id))) tellings.delete(k);
    const placeOf = m => String(m.now.is).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    const told = (m, lead) => {
        const by = m.now.by || speakerOf(m);
        const age = (nowAt(m) && ageOf(new Date(nowAt(m)).toISOString(), now)) || 'before';
        const said = nowSaidOf(m, all);
        return said ? `${lead}, as ${by} said ${age}: "${said.replace(/"/g, "'")}"`
            : `${lead}, as ${by} said ${age}: ${m.now.thing}, ${String(m.now.is).replace(/[\s.!?;,]+$/, '')}.`;
    };
    return [...tellings.values()]
        .map(ms => ms.sort((a, b) => nowAt(b) - nowAt(a)))
        .sort((a, b) => nowAt(b[0]) - nowAt(a[0]))
        .slice(0, Math.max(1, shown))
        .flatMap(ms => {
            const before = ms.slice(1).find(m => placeOf(m) !== placeOf(ms[0]));
            return [told(ms[0], 'So now'), ...(before ? [told(before, 'Before that')] : [])];
        });
}
// --- WHAT IS NOT HELD (Dec 11, out Dec 12) ---
// Until working-14 code found the words of a question that no memory held,
// and RECORD named them. When nothing comes to mind now, RECORD says so in
// one line, known from the firings and not from words (NOTHING CAME TO MIND,
// in mind.js).
function ageOf(created, now = Date.now()) {
    const t = Date.parse(created);
    if (!Number.isFinite(t)) return '';
    const ms = now - t;
    const MIN = 60000, HOUR = HOUR_MS, DAY = DAY_MS;
    if (ms < 2 * MIN) return 'just now';
    const ago = ms < HOUR ? `${Math.round(ms / MIN)} minutes ago`
        : ms < DAY ? (Math.round(ms / HOUR) <= 1 ? 'an hour ago' : `${Math.round(ms / HOUR)} hours ago`)
        : (Math.round(ms / DAY) <= 1 ? 'a day ago' : `${Math.round(ms / DAY)} days ago`);
    const dp = dayPartOf(t, now);
    return (ms >= 6 * HOUR || dp.days >= 1) && dp.phrase ? `${dp.phrase}, ${ago}` : ago;
}

// What the world said about the entry, from the marks code put on it. How sure
// to be of a memory comes from here, never from what the entity once said
// about it.
function verdictsOf(m) {
    const v = [];
    if (m.reading && m.reading.ok === false && m.reading.reason === 'reading-mismatch') {
        v.push(`my reading didn't match the instrument, which said ${m.reading.recorded}`);
    } else if (m.reading && m.reading.ok === false) {
        v.push(`I didn't give the reading as asked`);
    } else if (m.reading && m.reading.ok === true) {
        v.push(`my reading matched the instrument`);
    }
    // The verdict names the words it judged, where they were kept (-aj): what
    // a recall shows of a reply is a cut, and a verdict on words the cut left
    // out was read as about the words still there. In the fourth salon, with
    // the verdict moved ahead of the later recall, Holmes still withdrew his
    // "six minutes", five draws in five.
    if (m.grounding && m.grounding.grounded === false) {
        const said = (Array.isArray(m.grounding.claims) ? m.grounding.claims : []).map(c => (c && typeof c.sentence === 'string' ? c.sentence.trim() : '')).filter(Boolean);
        v.push(said.length ? `the feed didn't support ${quotedOf(said[0], 110)}${said.length > 1 ? `, and ${said.length - 1} more of what I said` : ''}` : `the feed didn't support what I said`);
    }
    if ((m.tags || []).includes('suspect')) v.push(`marked suspect${m.suspect ? `: ${m.suspect}` : ''}`);
    // With the question it was said for, when the ring kept it (NOT THAT ONE
    // KEEPS ITS QUESTION, in mind.js): until Dec 10 it was said without one,
    // and a verdict on one link read as a verdict on the memory.
    if (m.notThat) v.push(m.notThat.asked ? `the operator said this wasn't it, for ${quotedOf(m.notThat.asked, 80)}` : "the operator said this wasn't it");
    // --- A REPLY THE OPERATOR CORRECTED (Dec 12) ---
    // An exchange the operator said was built on the wrong memory says so
    // when it comes back. Since working-14 a turn is filed with what fired, so
    // the exchange is the newest memory of the subject it fired on, and asked
    // the same again, it is what comes back first. Without its verdict the
    // reply would read its own wrong answer as something it knew.
    if (m.corrected && isExchange(m)) v.push('the operator said my reply was built on the wrong memory');
    return v;
}

// --- HOW SURE ---
// A person with nobody to correct them watches themselves: whether a memory
// came with its details, or only felt familiar (Paul, Oct 8: "what does
// a human do when there isnt another observer to correct them? thats how the
// ring will work, as well."). The dial says it (THE FIELD AND THE FOVEA): a
// memory named from its line came back as familiar, and one named after it
// was read whole came back with its details. It belongs to this recall, not
// to the memory: it is kept beside the memory object for the turn, and never
// stored. Until -ab recall's word scores said it, as clearly or faintly.
const dialOf = new WeakMap();
// The words for it, on the memory's line and in the node's log.
function sureWords(m) {
    const d = dialOf.get(m);
    return d === 'whole' ? 'came back with its details' : d === 'line' ? 'came back as familiar' : '';
}

// --- THE WORDS ASKED ARE CUT WHERE THE QUESTION POINTS (-ap) ---
// A recall shown to the reply is cut as before, and the words quoted in it,
// what was asked and what the eyes reported, are cut where the question
// points (THE LINE IS CUT WHERE THE QUESTION POINTS), when it points into
// them; elsewhere, to their last words, as before. Until -ap they were always
// cut to their last words, and on salon 8's third morning Weller was shown
// Mara's "…Tanner's Row says the new pane for my cracked lantern will be ready
// Monday at noon. Hold onto that for me, would you?", without "I keep the
// lantern stall at the Saturday market", and asked where her stall was, he
// said "nobody's told me".
// --- THE WORDS ASKED COME WHOLE (-aq) ---
// The code does not choose which of the words asked or reported survive: in a
// memory that comes back they are shown whole up to the body's own cap
// (RENDER_CAP), and only longer ones are cut, where the question points. They
// are not kept whole for good: once a memory has come back, the knower settles
// it in its own words while it sleeps (-ar). Until -aq they were cut at 120: on
// salon 9's third morning, rebuilt by -aq, Nemo was shown Mara's "Good
// morning. It's Mara, by the way. I don't think I ever told you my name. …",
// cut where "Good morning" pointed, without "How many lanterns came in the
// crate yesterday, and which one was cracked?", and asked what he held for
// her, he said he held nothing, in two draws of two. Shown her words whole,
// he gave the count, as a thing recalled and not seen, two of two.
// --- WHOSE WORDS THEY WERE (Dec 10) ---
// An exchange that comes back says who said what: what was said to the ring
// and by whom first, then "I replied:" and the ring's own words, as the
// stream has always said it. Its lead is when, and no longer how it was
// known. Until Dec 10 the block led "Told just now:", and under it was the
// ring's own reply, cut where the question pointed, with what the speaker
// said in the brackets after it. On the real 8B, run G, Watson asked where he
// had said the letter was, and Holmes was shown under "Told just now:" his
// own "…which study, Watson? Our humble abode at 221B Baker Street, or perhaps
// some other location…". His reply asked Watson the same, as if Watson had
// raised it. People keep where a memory came from apart from what it holds,
// and lose the source first (Johnson, Hashtroudi and Lindsay 1993). The
// block dropped it before the model could. A memory that is no exchange, a
// case the author wrote, a note, another ring's answer, leads with how it was
// known, as before. A settled exchange is the knower's own account, and says
// who said what in its own words.
function recalledBlockFor(m, { sure: withSure = true, voice = '', pair = '' } = {}) {
    const ask = RENDER_CAP, qcue = undefined;
    const ep = episodeOf.get(m);
    const came = ep ? ep.answers.map(b => {
        const said = String(saidOf(b) || '').replace(/\s+/g, ' ').trim().replace(/"/g, "'");
        const c = said.length <= RENDER_CAP ? null : cutOf(said, RENDER_CAP, ep.cue || undefined, { values: false });
        return ` ${capFirst(answererOf(b))} ${b.kind === 'measurement' ? 'measured' : 'answered'}: "${c ? c.text : said}"`;
    }).join('') : '';
    // What the ring said when the one it asked couldn't be asked (-ao).
    const missed = ep && ep.missed ? ep.missed.map(c => {
        const said = String(saidOf(c) || '').replace(/\s+/g, ' ').trim().replace(/"/g, "'");
        const c2 = said.length <= RENDER_CAP ? null : cutOf(said, RENDER_CAP, ep.cue || undefined, { values: false });
        return ` ${capFirst(askedWhom(m) || 'they')} couldn't be asked, and I said: "${c2 ? c2.text : said}"`;
    }).join('') : '';
    // A settled memory is shown as the knower wrote it, whole: the code does
    // not cut the knower's own compression again (WHAT CAME BACK SETTLES).
    // An answer that is part of the ring, with what settled it, comes back as
    // its fact: its own words alone are the answer that was wrong, without what
    // put it right, and shown its own words the ring says them again.
    // One that isn't yet part of the ring comes back as its pair's sentence
    // (`pair`), and leaves out what the ring replied to being put right: on the
    // floor's 8B that reply was a suspicion, the page offered to read it whole,
    // and it read its own suspicion again and said it (5.6, Dec 22, from
    // llama-follow-look.out).
    const fact = pair || pairFactOf(m);
    const settled = !!fact || !!settledOf(m);
    const text = fact || whatHappened(m);
    if (fact) voice = '';
    const cut = settled || text.length <= RENDER_CAP ? null : cutOf(text, RENDER_CAP);
    const shownText = settled || text.length <= RENDER_CAP ? text : (cut ? cut.text : `${text.slice(0, RENDER_CAP)}…`);
    // What was said to the ring, and by whom, ahead of what it said back
    // (WHOSE WORDS THEY WERE). Shown whole, as the words asked always were.
    let heard = '';
    if (!settled && isExchange(m) && m.why) {
        if (whyIsOperators(m)) heard = `${capFirst(speakerOf(m))} said: ${quoteCut(String(m.why), ask, qcue)}`;
        else if (m.whySource === 'peer') heard = `${m.who} asked${askedIn(m)}: ${quoteCut(String(m.why), ask, qcue)}`;
        else if (spokenBySenses(m)) { const place = eyePlaceOf(m); heard = `My senses${place ? ` at the ${place}` : ''} reported: ${quoteCut(String(m.why), ask, qcue)}`; }
    }
    // --- THE EARLIER VOICE (Dec 10) ---
    // A settled memory that comes back brings the version its words went
    // with, while that echo still sounds (THE WORDS GO WITH THE ECHO): the
    // account first, then "As it was until …" and the words. The caller
    // finds it (voiceOf, below) and passes it as `voice`. In a round both
    // voices are heard. Until Dec 10 RECORD gave a settled memory's account
    // alone, and on working-7's run B the account Holmes was shown for the
    // telling was "I was asked to recall where a letter was hidden, but I had
    // no memory of it being hidden in the first place."
    // What settled it, said as the pair's sentence says it (ONE SENTENCE FOR THE PAIR).
    const after = ep && ep.settled && ep.settled.length ? ` ${toldAfterOf(ep.settled[ep.settled.length - 1])}${m.settledBy && m.settledBy.felt ? ` Felt: ${m.settledBy.felt}.` : ''}` : '';
    const back = m.short && !settled ? `, in short: ${ended(m.short)}` : `: "${String(shownText).replace(/"/g, "'")}"`;
    const body = (heard ? `${heard}\n${actsShort(m) || 'I replied'}${back}${came}${missed}${after}` : `${shownText}${came}${missed}${after}`)
        + (voice ? `\n${voice}` : '');
    // What a cut kept, now and when it was rewritten, after the words (THE NAMES GO AFTER).
    const also = alsoOf(keptUnion(m.kept, cut ? cut.kept : []));
    // The context line: how it came back this time (HOW SURE, above); its
    // name, when a dream has named it, so a name in SELF and the line it
    // stands for meet here; how it was known and when; the operator's ask,
    // when the body doesn't already carry it; the entry's own title, when it
    // has one; how the knower felt when it wrote it (TONES); and the world's
    // verdict.
    const parts = [];
    const sure = withSure ? sureWords(m) : '';
    if (sure) parts.push(sure);
    // --- A DREAM'S NAME IS THE DREAM'S (-au) ---
    // A dream names what it laid together, and the name is a cue the field
    // folds by; on a memory it laid together it is not shown. Said beside the
    // memory, "a dream named it" read as the memory's own title: in the sixth
    // salon Scheherazade read "named 'Panes Left for Tomorrow'" on her story's
    // recall as the tale's title (-an), and in the twelfth she took "Handing
    // Round Another's Pane" for her story's new name. The dream says its own.
    if ((m.tags || []).includes('dream') && typeof m.name === 'string' && m.name.trim()) parts.push(`I named it "${m.name.trim()}"`);
    // An echo is an earlier version, and says until when (THE ROUND).
    if (m.echoOf && m.echo) parts.push(m.echo.joined ? `as it was until it joined who I am ${ageOf(m.echo.at) || 'before'}` : `as it was until ${ageOf(m.echo.at) || 'before'}`);
    // An answer says how they knew it; who told it, and when, lead (-ai).
    if (isAnswer(m)) parts.push(whoKnew(m));
    // Settled, what was asked is in the account, as the ring remembers it.
    if (settled || heard) {
        // nothing quoted here: settled, the account says it; else it leads
    } else if (whyIsOperators(m)) {
        // --- WHOSE ASK IT WAS (-ap) ---
        // By their name, when the ring knew it (THE SPEAKER), as another
        // ring's ask says whose it was. Until -ap it said only "asked:", and
        // the name the comparison's line had, "who: Mara", went no further:
        // shown Mara's memory as near but not this, Weller told Scheherazade
        // the glazier's pane was "Captain Nemo's", in two draws of three: in
        // the block Mara's words were under "asked:", and Nemo's ask about a
        // pane was the only one given with a name.
        const asked = String(m.why), by = speakerOf(m);
        if (!body.includes(asked)) {
            parts.push(`${by === 'the operator' ? 'the operator ' : `${by} `}said: ${quoteCut(asked, ask, qcue)}`);
        }
    } else if (isExchange(m) && m.whySource === 'peer' && m.why) {
        // What another ring asked, and the entity answered.
        const q = String(m.why);
        parts.push(`${m.who} asked${askedIn(m)}: ${quoteCut(q, ask, qcue)}`);
    } else if (isExchange(m) && spokenBySenses(m) && m.why) {
        // What the entity said to its own senses: the context is what they
        // had reported, and where.
        const seen = String(m.why), place = eyePlaceOf(m);
        parts.push(`my senses${place ? ` at the ${place}` : ''} reported: ${quoteCut(seen, ask, qcue)}`);
    } else if (!isExchange(m) && m.what && !body.includes(m.what) && !(m.tags || []).includes('dream')) {
        parts.push(`Source: ${m.what}`);
    }
    // Where what I said came from, and when (WHERE WHAT I SAID CAME FROM, -ak).
    const src = drawnFrom.get(m);
    // --- WHAT CAME TO MIND, NOT WHAT IT WAS SAID FROM (Dec 12, working-15) ---
    // Said as "I replied from what Lestrade told me 17 minutes ago", it stood
    // on working-14's canon-night floor under a reply that contradicted what
    // Lestrade told, and lent the ring's own words the weight of his. What code
    // knows is what had come to mind when the reply was made.
    if (src) parts.push(`when I ${m.whySource === 'peer' ? 'answered' : 'replied'}, what came to mind was ${drawnFromWords(src)}`);
    // A note's own why, as its author gave it.
    if (!settled && !isExchange(m) && m.why && !m.whySource) {
        const why = String(m.why);
        parts.push(`why: ${quoteCut(why, ask, qcue)}`);
    }
    // Who answered, and how they knew it (ONE EPISODE).
    if (ep) {
        for (const b of ep.answers) if (isAnswer(b)) parts.push(`${answererOf(b)}, ${whoKnew(b)}`);
        if (ep.reports.length) parts.push('I passed it on');
    }
    const tones = tonesOf(m);
    if (tones.length) parts.push(`felt ${tones.join(', ')}`);
    // --- THE VERDICT BESIDE ITS WORDS (-aj) ---
    // The world's verdict is on what the memory's own reply said, so it is
    // said before the context a later recall wrote, not after it. Until -aj
    // it came last, after "I said:", and in the third salon Holmes read "the
    // feed didn't support what I said" as about the later words, "some six
    // minutes", which his feed had given him, and withdrew them, five draws in
    // five. A later reply's own verdict goes beside it.
    parts.push(...verdictsOf(m));
    // The context it took on the last time it was rewritten: what was asked
    // then, or what the eyes had reported when nobody asked, and what was
    // said with it (RECALL REWRITES).
    // A settled memory whose words went with its echo keeps when and who
    // brought it back, without their words (THE WORDS GO WITH THE ECHO).
    if (m.context && (m.context.why || (settled && m.context.when))) {
        // The operator by their name, when the ring knew it then (THE SPEAKER).
        // What they said brought it back (SAID, NOT ASKED); another ring asks.
        const cue = m.context.from === 'sense' ? 'when my senses reported' : m.context.from === 'peer' ? `when ${m.context.by || 'another ring'} asked${m.context.words ? `, in the words of ${m.context.words}` : ''}`
            : m.context.from === 'dream' ? 'in a dream' : m.context.by ? `when ${m.context.by} said` : 'when the operator said';
        // The ask is kept whole, and shown cut, as the operator's is above:
        // another ring's question can be 2,000 characters.
        // Settled with it, the recall is when and who: the knower wrote the
        // account with its words, and the recall is a memory of its own.
        const why = String(m.context.why);
        if ((settled && !m.settle) || m.context.from === 'dream') parts.push(`recalled ${ageOf(m.context.when) || 'before'}, ${cue}`);
        else {
            parts.push(`recalled ${ageOf(m.context.when) || 'before'}, ${cue}: ${quoteCut(why, ask, qcue)}${m.context.kept && m.context.kept.length ? ` (${alsoOf(m.context.kept)})` : ''}`);
            if (m.context.said) parts.push(`I said: "${String(m.context.said)}"${m.context.grounded === false ? `, and the feed didn't support it` : ''}`);
        }
    }
    if (also) parts.unshift(also);
    // How it was known and when lead the words, in the words' own terms
    // (-ai): "Told yesterday evening, 14 hours ago:", so a "this morning" in
    // them is read as that morning (TIME TOLD IN THE WORDS' OWN TERMS).
    // An exchange's lead is when alone: who said what is under it (WHOSE
    // WORDS THEY WERE).
    const age = ageOf(m.created);
    const lead = isAnswer(m) ? `Told by ${m.who}${age ? ` ${age}` : ''}:` : isExchange(m) ? (age ? `${capFirst(age)}:` : '')
        : (m.how || age) ? `${capFirst([m.how || 'told', age].filter(Boolean).join(' '))}:` : '';
    const context = parts.filter(Boolean).join(' · ');
    // How it was read when it came is no longer said under its words (THE
    // READING FEEDS THE HOMES, -av).
    return `${lead ? `${lead}\n` : ''}${body}${context ? `\n(${context})` : ''}`;
}

// --- RECALL REWRITES ---
// Retrieval is not a read. In people a recalled memory opens, and it is stored
// again with what is present at the time: detail sheds, the gist stays, and
// the occasion of the recall joins it. A memory is never the exact copy twice.
//
// Here the memory is shown as it was, and once the reply is formed, the one
// that crossed is stored again, before the reply is sent: its text cut to the
// gist it was shown at (the knife, so numbers and names stay word for word),
// and the recalling turn kept as its new context: when it was, what was asked,
// and what was replied. The reply is kept for showing: RECORD's line says
// what was said with the memory last time. The Forge merged the new context
// into what it recalled, and kept the versions it replaced. The ask of the
// original exchange is its own field and is never cut, so the question
// survives every rewrite. Use raises the weight, and the rewrite is what the
// exchange does to the text. Identity is never rewritten.
//
// THE ROUND: the version a rewrite replaces stays in the ring as an echo of
// the memory, and fades while the new version carries on, as a voice does in
// a round (Paul, Nov 10: "what if we kept a copy of the rewritten memory
// entry that faded over time?, sort of how a round works in a choir"). It
// keeps its text, its context and what was said with it, and
// starts at the memory's weight. Making it is not a write: it ticks nothing.
// It ticks on the memory scale's clock at its own decay, `echo`, so from a
// weight of 1 to 2 it is gone in 45 to 59 writes, about the gap between two
// rewrites of one memory in the long trial. While it sounds, a look at its
// memory shows it after the memory (WHAT A LOOK SHOWS), the comparison can
// choose it, and RECORD says it is as it was until the rewrite. It is never
// listed on its own. It is never used: crossing, the use is its memory's. It
// is never rewritten, never laid in a dream, never in the stream, and never
// moves into identity. It is what "not that one" puts back. In people, each reactivation of a memory lays down a
// trace of its own beside the old one (Nadel and Moscovitch 1997), and the
// details the traces don't share compete and fade (Yassa and Reagh 2013).
// Until Nov 10 the version a rewrite replaced was kept in the memory, three
// deep, never shown and never searched; a ring from then still restores its
// versions.
//
// EVERY REWRITE LEAVES ONE (Dec 10). The round was built when the recall
// itself rewrote the words. Since -ar the recall keeps the words and the
// knower compresses them at the next sleep, and the settle left no echo: the
// voice that held the words started fading at the recall, before the
// version it shadowed existed. Now the settle leaves an echo of the memory
// as it was, words and all, and they fade from the moment the account takes
// their place (THE WORDS GO WITH THE ECHO). A memory that moves up into
// identity as a relation of its own leaves one too, as one that joins a
// relation already held always has. The recall still leaves its own, for
// "not that one". While the settle's echo sounds, RECORD gives its words
// under the account (THE EARLIER VOICE), and the crossing checks against
// them (THE CROSSING HEARS THE ROUND, in mind.js).
//
// v3.4 cut the memory at the lookup, before the prompt was built, so the first
// time a long memory proved useful the entity was shown only its tail, and the
// question, which lived in the narrative, was gone.
const CONTEXT_CAP = 80;   // how much of the recalling ask the memory keeps
const SAID_CAP = 120;     // how much of what was replied the memory keeps, for showing
// An echo of a memory as it is now (THE ROUND): a copy with an id of its own,
// marked with what it is an echo of, and since when. One that joined a
// relation is marked so, and keeps its own weight.
function makeEcho(m, at, extra = {}) {
    const e = JSON.parse(JSON.stringify(m));
    for (const k of ['versions', 'forIdentity', 'waits', 'rewritten', 'stays', 'echoOf', 'echo', 'settle', 'links']) delete e[k];
    e.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    e.isIdentity = false;
    e.echoOf = m.id;
    e.echo = Object.assign({ at }, extra);
    return e;
}
// The settle's echo (EVERY REWRITE LEAVES ONE): the exchange as it was, put
// beside it, and its words go with it (THE WORDS GO WITH THE ECHO). The
// memory keeps when and who brought it back, and not their words. The caller
// writes the account, and `settled.echo` says where the words went. Null for
// what is no exchange: it settles as before.
function settleEcho(data, m, at) {
    if (!data || !Array.isArray(data.memories) || !m || m.isIdentity || m.echoOf || !isExchange(m)) return null;
    const i = data.memories.indexOf(m);
    const e = makeEcho(m, at, { settled: true });
    data.memories.splice(i >= 0 ? i + 1 : data.memories.length, 0, e);
    if (!wordsMoved(m)) {
        delete m.why;
        delete m.what;
        if (m.context && typeof m.context === 'object') {
            const { when, from, by } = m.context;
            m.context = Object.assign({}, when ? { when } : {}, from ? { from } : {}, by ? { by } : {});
        }
    }
    return e;
}
// The words of a memory that settled, in the newest of its echoes that still
// holds them and still sounds (THE WORDS GO WITH THE ECHO): null once every
// one of them has fallen under the floor. An echo that sounds is one still in
// the ring: one under the floor leaves whole (THE MEMORY SCALE).
function wordsEchoOf(data, m) {
    if (!m || !data || !Array.isArray(data.memories)) return null;
    return data.memories.find(x => x && x.echoOf === m.id && x.echo && !x.echo.joined && !wordsMoved(x) && !!wordsAsSaid(x)) || null;
}
// The earlier voice, as RECORD gives it under the account (THE EARLIER
// VOICE): "As it was until …", and the words, cut at the body's cap where
// the question points. Only for a memory whose words went with its echo.
function voiceOf(data, m) {
    if (!wordsMoved(m)) return '';
    const e = wordsEchoOf(data, m);
    if (!e) return '';
    const words = String(wordsAsSaid(e)).replace(/\s+/g, ' ').trim();
    if (!words) return '';
    const c = words.length <= RENDER_CAP ? null : cutOf(words, RENDER_CAP, undefined, { values: false });
    return `As it was until ${ageOf(e.echo.at) || 'before'}: ${c && c.text ? c.text : words.length <= RENDER_CAP ? words : `${words.slice(0, RENDER_CAP)}…`}`;
}
// --- WHAT CAME BACK SETTLES (-ar) ---
// Memories rewrite on recall: not a copy, but compressed with the new
// context, as people's do (Paul). Until -ar the rewrite here was the code's:
// it kept the sentences that shared words with the recalling question, and
// stored the cut. Rebuilt with -aq and run to the end, salon 9's third
// morning showed it on Nemo: Monday's "Good morning!" pointed the cut at
// Mara's Sunday greeting, so it kept her question whole and cut his own "I
// asked my eyes for a closer look: count." to "…", and of his reply it kept
// the tail, "If you want the count renewed, I will turn my eye to it", not
// the count he gave. The knower reads words whole when they come; once they
// have come back it is the knower that compresses them, while it sleeps
// (settle(), in mind.js). The recall keeps the version it replaces as an echo
// (THE ROUND), marks the memory due to settle, and keeps what brought it back
// beside it, whole up to the body's cap, for the knower to settle it with.
const upTo = (text, n) => { const t = String(text ?? '').replace(/\s+/g, ' ').trim(); return t.length <= n ? t : headGist(t, n); };
function reconsolidate(m, context = {}, data = null) {
    if (!m || m.isIdentity || m.echoOf) return false;
    const when = context.when || new Date().toISOString();
    // The version this rewrite replaces stays, as an echo beside it (THE ROUND).
    if (data && Array.isArray(data.memories)) {
        const i = data.memories.indexOf(m);
        data.memories.splice(i >= 0 ? i + 1 : data.memories.length, 0, makeEcho(m, when));
    }
    // Lines the knower said for its crossing were of the words as they were:
    // they are said again from the words as they are now (THE CROSSING).
    delete m.grain;
    delete m.shape;
    // What was replied, for showing and for settling, and the world's verdict
    // on it (THE VERDICT BESIDE ITS WORDS).
    const said = upTo(context.said, RENDER_CAP);
    m.context = {
        when,
        why: upTo(context.why, RENDER_CAP),
        // A recall nobody here asked for: the cue was what the eyes reported,
        // or what another ring asked, and who it was.
        ...(context.from ? { from: context.from } : {}),
        ...(context.by ? { by: context.by } : {}),
        ...(context.words ? { words: String(context.words).slice(0, 80) } : {}),
        ...(said ? { said } : {}),
        ...(said && context.grounded === false ? { grounded: false } : {}),
        // What a look found in it, read whole (THE LOOK CARRIES WHAT IT FOUND, in mind.js).
        ...(context.looked ? { looked: upTo(context.looked, RENDER_CAP) } : {})
    };
    // Due to settle at the next sleep, from its words as they are now. A dream
    // is not: it keeps its own words (A DREAM KEEPS ITS OWN WORDS, in mind.js).
    if (!(m.tags || []).includes('dream')) m.settle = when;
    m.rewritten = (m.rewritten || 0) + 1;
    return true;
}
// "Not that one" on the exchange that rewrote it: the echo that rewrite left
// goes back in its place, while the rewrite is still the latest and the echo
// still sounds (THE ROUND). 'restored', 'faded' when the echo has gone, or
// null when a later rewrite stands. A memory a ring from before Nov 10 holds
// with its versions gets its version back, as then.
function restoreFrom(data, m, at) {
    if (!m) return null;
    const vs = Array.isArray(m.versions) ? m.versions : [];
    if (vs.length && vs[vs.length - 1].at === at) return restoreVersion(m, at) ? 'restored' : null;
    if (!m.context || m.context.when !== at) return null;
    const echo = (data.memories || []).find(x => x && x.echoOf === m.id && x.echo && !x.echo.joined && x.echo.at === at);
    if (!echo) return 'faded';
    // The words come back too, when they had gone with a settle's echo (THE
    // WORDS GO WITH THE ECHO).
    for (const field of ['what', 'why', 'narrative', 'context', 'kept', 'settled', 'settle']) {
        if (echo[field] === undefined) delete m[field]; else m[field] = echo[field];
    }
    m.rewritten = Math.max(0, (m.rewritten || 0) - 1);
    if (!m.rewritten) delete m.rewritten;
    data.memories = data.memories.filter(x => x !== echo);
    return 'restored';
}
function restoreVersion(m, at) {
    const v = m && Array.isArray(m.versions) && m.versions.length ? m.versions[m.versions.length - 1] : null;
    if (!v || v.at !== at) return false;
    for (const field of ['what', 'narrative', 'context', 'kept', 'settled', 'settle']) {
        if (v[field] === undefined) delete m[field]; else m[field] = v[field];
    }
    m.versions = m.versions.slice(0, -1);
    if (!m.versions.length) delete m.versions;
    m.rewritten = Math.max(0, (m.rewritten || 0) - 1);
    if (!m.rewritten) delete m.rewritten;
    return true;
}

// The relation's key: who, where and the subject (THE SUBJECT IS THE KNOWER'S).
const keyOf = v => sanitize(String(v ?? '')).split(/\s+/).filter(Boolean).join(' ');
function relationOf(m) {
    const key = [keyOf(m.who), keyOf(m.where), subjectKey(thingsOf(m).what)];
    return key.some(Boolean) ? key.join(' | ') : '';
}
// The relation identity holds under a key: its own, or a wording that came to it.
function heldAs(data, key) {
    if (!key) return null;
    const lived = (data.memories || []).filter(x => x && x.isIdentity && x.moved);
    return lived.find(x => x.relation === key) || lived.find(x => Array.isArray(x.also) && x.also.includes(key)) || null;
}
// What a relation keeps of the newest instance that joined it, for the knower
// to say it again from (MALLEABLE AND INERT, core/mind.js): all the knower
// reads of it when it crosses, so it is said again as it would cross (-az).
// Until -az it kept no kind, words or account: another ring's answer, said
// again, was given nothing of what happened now, and its lines were refused
// at every sleep (the rig: 34 times in one evening); one that had settled was
// said again from its words, not its account. It keeps its id and the link to
// the other half of its pair too, so the words its echo holds and the pair's
// sentence are found (ONE SENTENCE FOR THE PAIR).
const newestOf = m => ({ ...(m.id ? { id: m.id } : {}), ...(m.settles ? { settles: m.settles } : {}), ...(m.settledBy ? { settledBy: { ...m.settledBy } } : {}), ...(typeof m.question === 'boolean' ? { question: m.question } : {}), ...(m.short ? { short: m.short } : {}),
                         who: m.who, why: m.why, what: m.what, whySource: m.whySource, where: m.where, tags: m.tags,
                         ...(m.kind ? { kind: m.kind } : {}), ...(m.narrative ? { narrative: m.narrative } : {}),
                         ...(m.settled ? { settled: m.settled } : {}), ...(m.speaker ? { speaker: m.speaker } : {}),
                         ...(m.context ? { context: m.context } : {}), ...(m.name ? { name: m.name } : {}) });
// THE FACE: what SELF shows of identity. Everything the ring's author wrote,
// whole, and of what moved up, the heaviest that fit the profile's `face`
// characters (the newer of two equals first). A relation is shown by its
// shape, the line in the entity's own voice (THE CROSSING), so none of it is
// a fact to read out; one with no shape by its name, when a dream has named
// it. A relation carried from before Nov 11, with no lines, is shown by its
// line. The rest stay in the ring. A relation shown by its shape or its name
// can still come back by recall into RECORD, with its name beside it.
//
// -an put the shape first. Until then a named relation was shown by its
// name, and a dream's name is the dream's: in the sixth salon Weller's
// promise to Mara, "A promise to keep a thing in mind is a small weight, and
// I'm glad to carry it", moved up with good lines and was shown the next
// morning as "Waiting to Be Illuminated", the name of the dream it had been
// laid in, and asked what he was holding for her, Weller said "not a
// blessed thing".
const faceText = m => (m.moved && typeof m.shape === 'string' && m.shape.trim() ? m.shape.trim()
    : m.moved && typeof m.name === 'string' && m.name.trim() ? m.name.trim()
    // Written by hand with no story: what happened, as written.
    : m.kind === 'written' && !String(m.narrative || '').trim() ? String(m.what || '') : String(m.narrative || ''));
// --- THE SHAPE, LABELED (Dec 14, working-21) ---
// SELF shows a moved-up relation's shape as the entity's own take, labeled as
// the foundation plan labels it for source monitoring, "so the entity never
// reads a fact out of it". Bare in SELF on working-20's canon floor, "the
// letter's contents remain a cryptic whisper" became "As for the letter, I've
// yet to find it."
const TOOK_FROM = 'What I took from it: ';
const faceLine = m => (m.moved && typeof m.shape === 'string' && m.shape.trim() ? `${TOOK_FROM}${m.shape.trim()}` : faceText(m));
function faceOf(memories, left = config.scales.identity.face) {
    const all = (memories || []).filter(m => m && m.isIdentity);
    const shown = all.filter(m => !m.moved);
    const lived = all.filter(m => m.moved)
        .sort((a, b) => (b.weight || 0) - (a.weight || 0) || String(b.moved).localeCompare(String(a.moved)));
    let room = left;
    for (const m of lived) {
        const size = faceLine(m).length + 1;
        if (size > room) continue;
        shown.push(m);
        room -= size;
    }
    return shown;
}


// --- THE FIELD, AS THE KNOWER IS SHOWN IT ---
// When the ring last woke: the newest dream it wrote, or null when it has not
// slept. The field says what came since then (Since you woke), and the reply's
// stream holds only that (THE NIGHT CLEARS THE STREAM, in mind.js).
function wokeOf(memories) {
    const dreamed = (memories || []).filter(m => m && (m.tags || []).includes('dream')).map(m => Date.parse(m.created)).filter(Number.isFinite);
    return dreamed.length ? Math.max(...dreamed) : null;
}
// The subjects as many as fit the budget, and the folds of the rest (THE
// FIELD AND THE FOVEA, THE FOLD, core/mind.js); the turn shows it to the first
// activation, and the Forge to its writer.
function fieldOf(memories, how = {}) {
    const all = (memories || []).filter(m => m && typeof m === 'object');
    // A budget of Infinity is every subject: what gets a firing is every
    // subject the ring holds (WHAT GETS A FIRING, in mind.js). Until Dec 12 it
    // was read as no budget, and gave the profile's field: the look could
    // never reach past the first pass (dials45, chk).
    const budget = Number.isFinite(how.budget) || how.budget === Infinity ? how.budget : config.recall.field;
    const woke = wokeOf(all);
    const now = Date.now();
    const subjects = subjectsIn(listed(all, how.skip), woke, how.only || null, now);
    const est = t => Math.ceil(String(t).length / 4) + 1;
    // --- THE ONE SPEAKING, AS A CHOICE (-ao) ---
    // The one speaking is offered as the subjects are: a numbered line after
    // them, when the ring holds anything with them, and the folds number on
    // after it. Pointed at, it opens what the ring holds with them (withOf,
    // below). On the sixth and seventh salons' third mornings every gather
    // said in its own words that the question was about her ("she speaks of
    // herself and of me"), and could point at nothing: the list offered
    // subjects only, and what she had said of herself, her name, her stall
    // and what she asked Weller to hold, was one memory under "new lantern
    // pane, ready date".
    const mine = how.with && how.with.who ? withOf(all, how.with.who, { skip: how.skip }) : [];
    const person = mine.length ? { who: String(how.with.who), label: String(how.with.label || how.with.who), count: mine.length,
        ...(how.with.about ? { about: String(how.with.about) } : {}) } : null;
    // What they say they are or do, beside them (WHAT THEY SAY OF THEMSELVES).
    const personLines = k => person ? ['The one speaking to you now:', `${k + 1}. ${person.label}${person.about ? ` · ${person.about}` : ''} · ${person.count} memor${person.count === 1 ? 'y' : 'ies'} with you`] : [];
    // Both sides of the last sleep, each said whole (-ai): "Before:" alone
    // didn't say before what, and a subject like "storm tonight" under it
    // read as tonight's.
    const SINCE = 'Since you woke', BEFORE = 'Before you slept';
    const write = (shown, folds) => {
        const out = [];
        let sec = null;
        shown.forEach((g, i) => {
            const here = woke === null ? '' : g.since ? SINCE : BEFORE;
            if (here && here !== sec) { out.push(`${here}:`); sec = here; }
            out.push(`${i + 1}. ${g.line}`);
        });
        out.push(...personLines(shown.length));
        for (const f of folds.lines) out.push(f);
        return out.join('\n');
    };
    // As many as fit, with room kept for the folds of the rest: the most
    // that fit, found by halving, since what is shown grows with each
    // subject more and the folds shrink. (Taken off one at a time until
    // the rest fit, a field of 3,337 subjects took 2.5 seconds on the
    // build machine; halving, 135 milliseconds.)
    const viewAt = k => { const f = foldsOf(subjects.slice(k), now, k + (person ? 1 : 0)); return { k, folds: f, text: write(subjects.slice(0, k), f) }; };
    let at = viewAt(subjects.length);
    if (est(at.text) > budget) {
        let lo = 0, hi = subjects.length;   // lo fits, hi doesn't
        at = viewAt(0);
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            const v = viewAt(mid);
            if (est(v.text) <= budget) { lo = mid; at = v; } else hi = mid;
        }
        if (at.k !== lo) at = viewAt(lo);
    }
    const n = at.k, folds = at.folds, text = at.text;
    const shown = subjects.slice(0, n);
    return { subjects: shown, folds: folds.all, text, count: n + folds.all.length + (person ? 1 : 0), tokens: text ? est(text) : 0, left: subjects.length - n,
             ...(person ? { person: Object.assign({ n: n + 1 }, person) } : {}) };
}
// What the ring holds with one who (-ao): what they said to it, and, for
// another ring, what it heard from them too, the heaviest first and the
// newer of two equals; each act with what came of it (ONE EPISODE). The
// page the one speaking opens, as a subject opens its own (heldOf).
function withOf(memories, who, how = {}) {
    const all = (memories || []).filter(m => m && typeof m === 'object');
    const w = String(who || '');
    if (!w) return [];
    const at = new Map(all.map((m, i) => [m, i]));
    const weight = m => (Number.isFinite(m.weight) ? m.weight : 0);
    const shown = listed(all, how.skip);
    // A relation that moved up from what they said is theirs too: the list
    // shows it as a subject, and a subject's page shows it (heldOf). The
    // author's own identity is never listed.
    const theirs = new Set(shown.filter(m => whoOf(m) === w || whoOf(m) === `heard from ${w}`));
    // What came of an act of theirs comes with it, whoever answered: the
    // answer another ring gave, the eyes' measurement, and the report of it.
    const ids = () => new Set([...theirs].map(m => m.id));
    let grew = true;
    while (grew) {
        grew = false;
        const have = ids();
        for (const m of shown) if (!theirs.has(m) && ((m.answers && have.has(m.answers)) || (m.reports && have.has(m.reports)) || (m.closes && have.has(m.closes)))) { theirs.add(m); grew = true; }
    }
    const held = [...theirs].sort((a, b) => (weight(b) - weight(a)) || (at.get(b) - at.get(a)));
    return bindEpisodes(held, all);
}

// --- ONE EPISODE (-aj) ---
// An ask and what came of it are one thing to remember. The ring asked, an
// answer came back, and it passed the answer on: three memories, each kept
// as it happened, and until -aj three lines on a page. In the third salon
// Alice's compare named all three, the first named crossed, and the first was
// her ask: "I asked Adler.", with nothing of what Adler said. She asked again
// or tried to look, in five draws of five. The ring knows which answer
// answered which ask, because it routed it: the answer is written with the
// ask it answers (`answers`, in mind.js), and the report with the answer it
// reports (`reports`). So a subject's page folds an answer, and the report of
// it, into the ask's own line, and the ask that crosses brings them with it.
// What is stored is not rewritten; the episode is how it is shown.
// `episodeOf` holds, for this turn's showing, the act's answers and reports.
const episodeOf = new WeakMap();
function bindEpisodes(held, all) {
    const byId = new Map(all.filter(m => m && m.id).map(m => [m.id, m]));
    const here = new Set(held);
    const folded = new Set();
    for (const m of held) episodeOf.delete(m);
    for (const b of held) {
        const a = b.answers ? byId.get(b.answers) : null;
        if (!a || a === b || !here.has(a)) continue;
        if (!episodeOf.has(a)) episodeOf.set(a, { answers: [], reports: [], missed: [], cue: null });
        episodeOf.get(a).answers.push(b);
        folded.add(b);
    }
    for (const c of held) {
        const b = c.reports ? byId.get(c.reports) : null;
        const a = b && folded.has(b) ? byId.get(b.answers) : null;
        // An exchange that asked and replied reports its own answer (THE
        // EXCHANGE MOVES UP WHOLE, -az, in mind.js): it is the episode, and
        // is not folded into itself.
        if (!a || a === c || !episodeOf.has(a)) continue;
        episodeOf.get(a).reports.push(c);
        folded.add(c);
    }
    // An ask that brought nothing back, and the ring's own turn that said so
    // (THE ERRAND KEEPS ITS MIND, -ao): one episode, on the ask's line, so the
    // page of the one who asked holds what the ring told them then.
    for (const c of held) {
        const a = c.closes ? byId.get(c.closes) : null;
        if (!a || a === c || !here.has(a)) continue;
        if (!episodeOf.has(a)) episodeOf.set(a, { answers: [], reports: [], missed: [], cue: null });
        episodeOf.get(a).missed.push(c);
        folded.add(c);
    }
    // An answer and the line that settled it (AN ANSWER STAYS OPEN, in
    // mind.js): one episode, on the answer's line, in ONE SENTENCE FOR THE
    // PAIR.
    for (const c of held) {
        const a = c.settles ? byId.get(c.settles) : null;
        if (!a || a === c || !here.has(a) || movedOn(a, c)) continue;
        if (!episodeOf.has(a)) episodeOf.set(a, { answers: [], reports: [], missed: [], cue: null });
        const ep = episodeOf.get(a);
        (ep.settled || (ep.settled = [])).push(c);
        folded.add(c);
    }
    // Where what each said came from (WHERE WHAT I SAID CAME FROM).
    for (const m of held) {
        const s = isAct(m) ? null : sourceOf(m, byId);
        if (s && drawnFromWords(s)) drawnFrom.set(m, s); else drawnFrom.delete(m);
    }
    return held.filter(m => !folded.has(m));
}
// What came of an act, for a use of it: its answers and their reports, and
// what settled an answer.
const episodeMembers = m => { const ep = m ? episodeOf.get(m) : null; return ep ? [...ep.answers, ...ep.reports, ...(ep.missed || []), ...(ep.settled || [])] : []; };

// --- ONE SENTENCE FOR THE PAIR (Dec 22, working-26) ---
// An answer and the line that settled it are said one way wherever they are
// shown: as the thing's line on recall's list while that line is its newest,
// as the pair's line on a page and in what came to mind, and as the fact that
// moves up. It is made of the words as they were said:
//   Asked "Where is the letter?", I said "Under the clock." The operator
//   told me after: "It's in the desk drawer."
// and, once sleep has read the two together, how it felt (THE PAIR'S TONE,
// in mind.js). 5.6's kit found each place apart (Dec 22): recall's line was
// the telling's own words, "You're wrong." (The operator), and nothing on the
// list named the letter; what moved up was the question, and his answer was
// lost.
// The words as they were said: a settled memory's went with its echo (THE
// WORDS GO WITH THE ECHO).
function wordsSaidOf(data, m) {
    const e = data && settledOf(m) ? wordsEchoOf(data, m) : null;
    const w = e || m;
    return { asked: String((w && w.why) || m.why || '').replace(/\s+/g, ' ').trim(), said: String((w && w.what) || '').replace(/\s+/g, ' ').trim() };
}
// --- WHEN THE WORDS HAVE GONE (Dec 22) ---
// Sleep moves the words of what it writes again to an echo, and the echo fades
// about 45 memories on. While it sounds the sentence is made of its words. After
// that each half is told as sleep kept it, and not in quotation marks. As first
// built the account was quoted as the operator's own words, and once the echo had
// gone the pair moved up as: Asked "", I said "" (5.6's kit, trials 7 and 8).
const ended = t => (/[.!?\u2026"\u201d]$/.test(t) ? t : `${t}.`);
// `n` is how much of what was told is shown: SAID_CHARS in a line, and as far
// as RECORD shows any telling where the pair is what came to mind.
function toldAfterOf(t, data = null, n = SAID_CHARS, after = ' after') {
    if (!t) return '';
    // One that is part of the ring takes the words of what joins it, so once its
    // fact has been said again it is told as what that rests on.
    if (data && t.isIdentity && t.factFrom && t.grain) { const r = restsOn(data, t); return r.isIdentity ? ended(String(t.grain)) : toldAfterOf(r, data, n, after); }
    if (isAnswer(t)) return `${capFirst(answererOf(t))} answered${after}: ${closedQuote(saidOf(t), n)}`;
    // A look the ring asked for is its own act, and what came back is the
    // `result`: the `why` is what it asked the eye for.
    if (t.kind === 'measurement') { const at = eyePlaceOf(t); return `I looked${at ? ` at the ${at}` : ''}${after}, and saw: ${closedQuote(saidOf(t), n)}`; }
    const heard = data ? wordsSaidOf(data, t).asked : String(t.why || '').replace(/\s+/g, ' ').trim();
    if (!heard && wordsMoved(t)) return ended(settledOf(t));
    const words = heard || String(saidOf(t) || '').replace(/\s+/g, ' ').trim();
    if (spokenBySenses(t) || t.kind === 'perception') {
        const place = eyePlaceOf(t);
        return `My senses${place ? ` at the ${place}` : ''} saw${after}: ${closedQuote(words || saidOf(t), n)}`;
    }
    return `${capFirst(speakerOf(t))} told me${after}: ${closedQuote(words, n)}`;
}
// Words in quotation marks, and a full stop after them when they end without one.
const closedQuote = (t, n = SAID_CHARS) => { const q = quotedOf(t, n); return /[.!?\u2026]"$/.test(q) ? q : `${q}.`; };
// --- WHAT IT WAS TOLD CAN BE THE FIRST HALF (Dec 23) ---
// When another line shows that what the ring was told was wrong (WHERE THE TWO
// DISAGREE, in mind.js), the two are a pair as well, said as they came:
//   The operator told me: "The letter is on the desk." I looked at the desk
//   after, and saw: "a bare desk, with no letter on it."
// What has become part of the ring keeps its fact, and is marked (`undone`)
// with what undid it, until sleep says the fact again with both. The mark on an
// answer is about what the ring said: what it was told then stands.
const shownWrong = (m, data = null) => !!(m && (m.undone || (m.settledBy && m.settledBy.wrong && !asksOf(m, data))));
const PAIR_MOST = 400;      // a pair's line, and the fact it becomes (GRAIN_CAP * 2, in mind.js)
// The memory a fact of the ring's rests on: the one it was last said from, or
// the line that settled that one. Anything else rests on itself.
const restsOn = (data, m) => { const f = (m && m.isIdentity && m.factFrom && ((data && data.memories) || []).find(x => x && x.id === m.factFrom)) || m; return (m && m.isIdentity && settlerOf(data, f)) || f; };
// What was told, as it was told; or the fact it is held as, once those words
// have gone.
function tellingOf(data, m, n = SAID_CHARS) {
    const t = restsOn(data, m);
    return t === m && m.isIdentity && (m.factFrom || asksOf(m, data) || !wordsSaidOf(data, m).asked) ? ended(String(m.grain)) : toldAfterOf(t, data, n, '');
}
// The pair a memory is part of, whichever part it is: what came first, and the
// line that settled it. A telling an answer leaned on is part of the answer's
// pair, so the three are one story from any of them.
function pairOf(data, m) {
    const first = answerWith(data, m);
    if (first) return { a: first, t: m };
    const t = settlerOf(data, m);
    if (!t) return null;
    const a = t.settles && t.settles !== m.id ? answerWith(data, t) : null;
    return a && a.settledBy && a.settledBy.from && a.settledBy.from.id === m.id ? { a, t } : { a: m, t };
}
function pairSentenceOf(data, a, t, n = SAID_CHARS) {
    if (!a) return '';
    if (t && a.isIdentity && a.grain && a.factFrom && a.factFrom === t.id) return String(a.grain);
    if (t && t.isIdentity && t.grain && t.factFrom && t.factFrom === a.id) return String(t.grain);
    if (t && a.isIdentity && a.undone && a.undone.id === t.id && a.grain) return `${tellingOf(data, a)} ${toldAfterOf(t, data, n)}`;
    const felt = a.settledBy && a.settledBy.felt ? ` Felt: ${String(a.settledBy.felt).replace(/[.\s]+$/, '')}.` : '';
    if (!asksOf(a, data)) return `${toldAfterOf(a, data, n, '')}${t ? ` ${toldAfterOf(t, data, n)}` : ''}${felt}`;
    const { asked, said } = wordsSaidOf(data, a);
    const by = a.whySource === 'peer' && a.who ? ` by ${a.who}` : '';
    // A relation said again from a later instance takes that one's words, and
    // they may have gone: the pair is then the fact it holds.
    if (!asked && !said && !settledOf(a)) return a.grain ? String(a.grain) : t ? toldAfterOf(t, data, n) : '';
    // An answer that ran longer than this has room for is said in the few words
    // the knower gave it (HIS ANSWER, IN A FEW WORDS, in mind.js), and not in
    // quotation marks: they are its own account of it.
    const mine = a.short ? `I said, in short: ${ended(a.short)}` : `I said ${closedQuote(said)}`;
    const first = !asked && !said && settledOf(a) ? (a.short ? `${startOf(settledOf(a), SAID_CHARS)} ${mine}` : ended(settledOf(a))) : `Asked${by} ${quotedOf(asked, ASKED_CHARS)}, ${mine}`;
    const pair = `${first}${t ? ` ${toldAfterOf(t, data, n)}` : ''}${felt}`;
    // What the answer leaned on comes first, and in a line it is the first to
    // give way: cut at the end, the line would lose what put the ring right.
    const from = a.settledBy && a.settledBy.from ? `${a.settledBy.from.said} ` : '';
    return n > SAID_CHARS || from.length + pair.length <= PAIR_MOST ? `${from}${pair}` : pair;
}
// The fact of an answer that is part of the ring with what settled it: the
// pair's sentence, as it moved up. A relation that was made by a telling, and
// said again from a pair, holds one too (`holdsPair`, in mind.js). As first
// built its line and its page were the account of the question: asked where
// the stranger was, Holmes had "Where is the stranger? I shall look into it.",
// and not the drawer his own fact named, in 5 to 7 asks of 72 over four weeks
// in which each thing had moved once (5.6, Dec 23).
const pairFactOf = m => (m && m.isIdentity && m.moved && (m.settledBy || m.holdsPair) && m.grain ? String(m.grain) : '');
// The answer a line settled, and the line that settled an answer.
const settledAnswerOf = (data, t) => (t && t.settles && data ? (data.memories || []).find(m => m && m.id === t.settles) || null : null);
const settlerOf = (data, a) => (a && a.settledBy && data ? (data.memories || []).find(m => m && m.id === a.settledBy.id) || null : null);
// --- A FACT THAT HAS MOVED ON (Dec 23) ---
// An answer that is part of the ring takes the words of what joins it: once the
// thing has moved, and the news has joined, those are the news'. The line that
// had put the ring right may still be a memory of its own, and the two are no
// pair then. Said as one, the news came first and the old place after it, as if
// it had put the news right: Asked "The letter is on the shelf now.", I said
// "Noted." The operator told me after: "It's in the desk drawer." (5.6, Dec 23).
// `factFrom` is the memory a fact was last said from (sayAgain, in mind.js).
const movedOn = (a, t) => !!(a && t && a.isIdentity && a.factFrom && a.factFrom !== t.id && !(a.undone && a.undone.id === t.id));
// The answer a line settled, while the two are still a pair.
const answerWith = (data, t) => { const a = settledAnswerOf(data, t); return a && !movedOn(a, t) ? a : null; };
// Whom an ask asked, in a word, from the act it was kept as.
const askedWhom = m => { const a = String((m && m.act) || '').match(ASK_TAG); return a ? nameOf(a[1].trim()) || a[1].trim() : ''; };
// Who answered, in a word: the ring by its last name, or my eyes.
const answererOf = b => (b && b.kind === 'measurement' ? 'my eyes' : nameOf((b && b.told && b.told.handle) || (b && b.who)) || 'another ring');

// --- WHERE WHAT I SAID CAME FROM (-ak) ---
// A reply made from a recall keeps the memory it was built on (`recalledId`,
// in mind.js), so the ring knows where what it said came from: it routed it.
// Until -ak nothing said so, and a reply's words that point at someone by the
// part they played ("my interlocutor's", "your report") were read against
// the exchange the reply was in. In the fourth salon Dupin had answered
// Holmes, on the first evening, from what the operator had told him: "The
// stopped clock was my interlocutor's, in his study". Recalled the next
// morning, the episode named only Holmes, and four draws in five told Holmes
// the clock, or the report, was his. So a recalled reply says what it was
// drawn from when it is recalled, and so does the hedge
// another ring is given with an answer (hedgeOf, in mind.js). It is said on
// the recall, where the reply is made from it, and not on the page: the
// comparison matches what was just said against what each memory was, and
// where a reply came from doesn't bear on that. On the page it cost the
// stand-in's comparison 29 tokens a call, ten evenings at the field.
//
// The source is followed back through answers to another ring's questions
// that were themselves made from a recall: a ring's question asks, and what
// the answer said came from the recall. It stops at what came in from
// someone: what the operator said, another ring's answer, what the eyes
// measured or saw, a dream. A memory of the ring's own story is its own, and
// is no source to name. Eight steps at most, and a loop ends it. An ask or a
// look the ring made is an act, not something said, and names no source.
// `held` gives what has become part of the ring as well: it is no source to
// name, and it is what an answer leans on most (leanedOn, in mind.js).
const isAct = m => !!m && typeof m.act === 'string' && (ASK_TAG.test(m.act) || FOCUS_TAG.test(m.act));
function sourceOf(m, byId, held = false) {
    const seen = new Set(m ? [m] : []);
    let r = m && m.recalledId ? byId.get(m.recalledId) : null;
    while (r && !seen.has(r) && seen.size < 8 && isExchange(r) && r.whySource === 'peer' && r.recalledId && byId.has(r.recalledId)) {
        seen.add(r);
        r = byId.get(r.recalledId);
    }
    return r && !seen.has(r) && (held || !r.isIdentity) ? r : null;
}
// Who a source came from, in a word, as the ring says it of itself: the
// operator, another ring by its last name, eyes; nothing for a dream, the
// node, or the ring's own story.
function sourceWho(r) {
    if (!r || (r.tags || []).includes('dream') || r.isIdentity) return '';
    if (isAnswer(r)) return nameOf((r.told && r.told.handle) || r.who) || 'another ring';
    if (r.kind === 'measurement' || r.kind === 'perception' || spokenBySenses(r)) return 'eyes';
    if (!isExchange(r) || spokenBySystem(r)) return '';
    if (r.whySource === 'peer') return nameOf((r.peer && r.peer.name) || r.who) || 'another ring';
    return whyIsOperators(r) || r.who === 'User' ? speakerWord(r) : '';
}
// What it was drawn from, in the ring's words: "what the operator told me",
// "my exchange with Holmes" when what Holmes said was a question, "what my
// eyes measured", "a dream"; and when, unless `when` is false.
const asksSomething = t => /\?\s*["'”’)\]]*\s*$/.test(String(t || '').trim());
function drawnFromWords(r, { when = true } = {}) {
    if (!r) return '';
    const age = when ? ageOf(r.created) : '';
    const at = age ? ` ${age}` : '';
    if ((r.tags || []).includes('dream')) return `a dream${at}`;
    const who = sourceWho(r);
    if (!who) return '';
    // A change the ear caught too was not only seen: what my senses caught.
    if (who === 'eyes' && r.kind === 'perception' && (Array.isArray(r.senses) ? r.senses : [r.sense]).some(s => s && s !== 'vision')) return `what my senses caught${at}`;
    if (who === 'eyes') return `what my ${r.kind === 'measurement' || r.kind === 'perception' ? 'eyes' : 'senses'} ${r.kind === 'perception' ? 'saw' : r.kind === 'measurement' ? 'measured' : 'reported'}${at}`;
    const party = who === speakerWord(r) && !isAnswer(r) && r.whySource !== 'peer' ? speakerOf(r) : who;
    if (isAnswer(r)) return `what ${party} told me${at}`;
    return asksSomething(r.why) ? `my exchange with ${party}${at}` : `what ${party} told me${at}`;
}
// The source of each memory a page shows, for this turn's showing.
const drawnFrom = new WeakMap();
// Who a hedge says the answer came from, as the ring it was given to reads
// it: the other ring's operator and eyes are that ring's, by its name, and
// its operator by theirs when the hedge has it ("Weller's operator Mara",
// WHOSE, BY NAME, in mind.js, and THE SPEAKER, above); another ring is named.
const byWords = (by, whose = '', named = '') => {
    const b = String(by || '').trim(), w = String(whose || '').trim(), n = String(named || '').trim();
    if (!b) return '';
    if (b !== 'operator' && b !== 'eyes') return b;
    return `${w ? `${w}'s` : 'its'} ${b}${b === 'operator' && n ? ` ${n}` : ''}`;
};

// --- A WHOLE RING ---
// What a ring must be before the node will hold it: a ring with an id a file
// can be named for, a list of memories, a memory in every slot of the list,
// and tags that are a list on every memory that has them; and, when it has an
// address, one that is its key's, since a ring edited to claim another's
// address would be someone else. It is one test, at
// every door. The address is checked by the caller's `whyNotOwn`: the node's
// is network.js's (storage.js), and a page that holds no keys passes none. A ring that fails it is refused, and the node says why: an
// import is answered with the reason, and a file on disk reads as not there,
// with the file and the reason in the log. So does a ring that can't be
// carried into today's shape, and a file named for an id that isn't the one
// inside it. The node never edits a ring it was handed, never holds one that
// isn't whole, and never writes one it would not load.
function whyNotWhole(data, whyNotOwn = () => null) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return "it isn't a ring";
    if (!data.id || typeof data.id !== 'string') return 'it has no id';
    if (!sanitizeId(data.id)) return 'its id has no letter or number a file could be named for';
    if (!Array.isArray(data.memories)) return 'it has no list of memories';
    const bad = data.memories.findIndex(m => !m || typeof m !== 'object' || Array.isArray(m));
    if (bad >= 0) return `slot ${bad + 1} of its ${data.memories.length} memories holds no memory`;
    const odd = data.memories.findIndex(m => m.tags !== undefined && m.tags !== null && !Array.isArray(m.tags));
    if (odd >= 0) return `the tags of memory ${odd + 1} of its ${data.memories.length} aren't a list`;
    return whyNotOwn(data.network);
}
// --- MIGRATION ---
// A v3.4 ring loads into today's shape on every path a ring loads by, the
// disk and the copy. Every entry gets where, how and a weight, and the old
// counters are carried once into the record. It runs on every load and
// changes nothing the second time.
//
// How an older entry was known follows from what it is: a system turn was
// prompted, a sensory entry was measured, a dream was dreamed, and the rest
// was told, by the operator or the ring's author. v3.4 wrote every chat turn
// as the user's, so its system turns load as told. An entry that carries no
// where says so: 'unrecorded'.
function howOf(m) {
    if (m.who === 'System' || m.whySource === 'system') return 'prompted';
    const tags = m.tags || [];
    if (tags.includes('sensory') || m.kind === 'measurement') return 'measured';
    if (tags.includes('dream') || m.who === 'Subconscious') return 'dreamed';
    return 'told';
}
// A rewrite before -ah stored its cut with what it kept in brackets in front
// ("[Miss Adler] …But if one did…"). A bracket of values holds no colon, so a
// command an exchange said whole ("[ASK: Dupin]", "[READING: 3]") is not one.
const OLD_KEPT = /^\[([^\]\n:]{1,200})\] (?=\S)/;
function migrate(data) {
    const start = config.scales.memory.start;
    for (const m of data.memories) {
        if (!m.where) m.where = 'unrecorded';
        if (!m.how) m.how = howOf(m);
        if (!Number.isFinite(m.weight)) m.weight = start;
        // THE NAMES GO AFTER (-ah): loaded, the bracket a rewrite left in
        // front goes, and what was in it is the memory's `kept`, as a rewrite
        // keeps it now. Only on a memory a rewrite made, or its echo.
        if (m.context || m.echoOf || m.rewritten) {
            for (const field of ['what', 'narrative']) {
                const t = typeof m[field] === 'string' ? m[field] : '';
                const b = t.match(OLD_KEPT);
                if (!b) continue;
                m[field] = t.slice(b[0].length);
                m.kept = keptUnion(m.kept, [b[1].trim()]);
            }
            const why = m.context && typeof m.context.why === 'string' ? m.context.why.match(OLD_KEPT) : null;
            if (why) { m.context.why = m.context.why.slice(why[0].length); m.context.kept = keptUnion(m.context.kept, [why[1].trim()]); }
        }
        // THE RECORD IN THE RING'S OWN WORDS (-ai): loaded, a reply that was
        // only a command is the act it was, and keeps the command as `act`;
        // a dream is what its name is; a delivery says what happened.
        if (isExchange(m) && !m.act && actWords(m.what)) {
            const tag = String(m.what).trim(), act = actWords(tag);
            m.act = tag;
            m.what = act;
            if (typeof m.narrative === 'string') m.narrative = m.narrative.replace(`I replied: "${tag}"`, act);
        }
        if ((m.tags || []).includes('dream') && m.what === 'Dream Synthesis') m.what = typeof m.name === 'string' && m.name.trim() ? m.name.trim() : 'a dream';
        if (isExchange(m) && spokenBySystem(m) && !m.event && /^\s*\[(?:ANSWER RECEIVED|FOVEAL SCAN COMPLETE)/i.test(String(m.why || ''))) {
            m.event = eventOf(m);
            // An answer that came back was told; the eyes looking again saw.
            if (m.how === 'prompted') m.how = /^\s*\[ANSWER RECEIVED/i.test(String(m.why)) ? 'told' : 'seen';
        }
    }
    // ONE EPISODE (-aj): loaded, an answer is linked to the ask it answers and
    // a delivery to the answer it delivered, as they are written now: the
    // latest ask of that ring before the answer, the latest look before a
    // measurement, the latest answer or measurement before its delivery. A
    // link already there stays.
    const asks = new Map();
    let look = null, answer = null, measured = null;
    for (const m of data.memories) {
        if (!m || m.echoOf) continue;
        if (isExchange(m) && typeof m.act === 'string') {
            const a = m.act.match(ASK_TAG);
            if (a) asks.set(a[1].trim().toLowerCase(), m);
            if (FOCUS_TAG.test(m.act)) look = m;
        }
        if (isAnswer(m)) {
            const a = asks.get(String((m.told && m.told.handle) || '').trim().toLowerCase());
            if (!m.answers && a && (!m.why || !a.why || m.why === a.why)) m.answers = a.id;
            answer = m;
        } else if (m.kind === 'measurement') {
            if (!m.answers && look) m.answers = look.id;
            measured = m;
        } else if (isExchange(m) && spokenBySystem(m) && !m.reports) {
            const why = String(m.why || '');
            if (/^\s*\[ANSWER RECEIVED/i.test(why) && answer) m.reports = answer.id;
            else if (/^\s*\[FOVEAL SCAN COMPLETE/i.test(why) && measured) m.reports = measured.id;
        }
    }
    milestones.migrate(data);
    return data;
}

// Strict whitelist: letters, numbers, hyphens, underscores only. Max 50 chars.
const sanitizeId = (id) => {
    if (!id || typeof id !== 'string') return 'unknown-entity';
    return id.replace(/[^a-zA-Z0-9\-_]/g, '').substring(0, 50);
};

module.exports = { ended, shownWrong, restsOn, tellingOf, pairOf, pairFactOf, wordsSaidOf, asksOf, holdsTold, wokeOf, nameSpeaker, holdWords, wordsMoved, settleEcho, wordsEchoOf, voiceOf, nowFrom, nowLines, nowSaidOf, NOW_SHOWN, speakerOffer, aboutCheckOf, aboutKey, LOOK_TAG, lookSaid, actsSaid, actsShort, actLine, holdAbout, tickSpeaker, aboutOf, whoTheyAre, dayNameOf, dueOf, dueFrom, dueLines, dayKeyOf, DUE_SHOWN, moreBehind, linkedBy, readOf, READ_WHEN, readWhenCame, askerOf, wordsAsSaid, tickLinks, wireTogether, linkedOver, settledOf, upTo, fieldOf, used, newestOf, whyNotWhole, howOf, migrate, sanitizeId, STOP_WORDS, sanitize, RENDER_CAP, weigh, HERE, remember, strengthen, isAnswer, SYSTEM_TURN_MARKERS, isSystemTurn, NUMBER_WORD_RE, MULTI_WORD_NAME, IRREDUCIBLE, SMALL_FROM, NOT_A_NAME, extractIrreducibles, tailGist, headGist, sentencesOf, cueSentence, makeGist, cutOf, alsoOf, quoteCut, keptUnion, getTokens, SIX, unpointed, knifeOf, WRITTEN_WORDS, subjectOf, subjectKey, subjectSource, thingsOf, nameOf, whoOf, placeOf, whoList, tonesOf, askedOf, saidOf, quotedOf, readWhyOf, factualOf, heldWhole, listed, subjectsIn, whenOf, FOLD_SHOWN, WHEN_ORDER, foldsOf, readLines, wholeOf, LEGACY_WHAT, isExchange, spokenBySystem, spokenBySenses, eyePlaceOf, replyOf, whyIsOperators, whatHappened, ageOf, CONTEXT_CAP, SAID_CAP, makeEcho, reconsolidate, restoreFrom, restoreVersion, keyOf, relationOf, heldAs, faceText, faceLine, faceOf, withOf, NUMBER_WORDS, ONE_AS_NUMBER, FILLED_IN, startOf, ASKED_CHARS, recalledBlockFor, sureWords, verdictsOf, whoKnew, dialOf, SAID_CHARS, WHY_CHARS, speakerOf, speakerWord, speakerKind, SPEAKER_KINDS, isTheSpeakers, speakerFrom, learnSpeaker, speakerStamp, askedIn, capFirst, actWords, eventOf, cutWords, wordsOf, lineOf, titleOf, ASK_TAG, FOCUS_TAG, episodeOf, bindEpisodes, episodeMembers, pairSentenceOf, toldAfterOf, settledAnswerOf, answerWith, settlerOf, answererOf, quotedCue, isAct, sourceOf, sourceWho, drawnFromWords, drawnFrom, byWords, byTheAuthor };
