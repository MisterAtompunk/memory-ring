require('dotenv').config({ quiet: true });   // quiet: dotenv 17 and later announce what they load

const MODE = process.env.NODE_MODE || 'core';

const PROFILES = {
    // Desktop/Server Profile (Default)
    core: {
        type: 'core',
        dreams: {
            enabled: true,
            checkInterval: 15 * 60 * 1000,       // Check every 15 min
            inactivityThreshold: 60 * 60 * 1000, // Dream after 1 hour silence
            minDreamInterval: 4 * 60 * 60 * 1000 // Max 1 dream per 4 hours
        },
        // --- BUDGETS ARE IN TIME ---
        // Every model call, the turn's, the gathering's, the comparison's, the
        // dream's and the eye's, ends within modelCallMs, or within what its
        // machine's pace needs (below). A call still unanswered then ends
        // as a failed call, which each of them already handles: the turn is
        // marked suspect and takes no turn, the dream leaves no dream, the
        // eye keeps what it held. The hardware sets the time.
        // The window is the context each call is given, in tokens. What a
        // call shows of memory is fitted to it (THE FIELD AND THE FOVEA, in
        // mind.js), and a model that can't hold it can't take the call. 2,048
        // is the floor's: llama3 and moondream on a 6 GB card. A bigger card
        // takes a bigger window here, and nothing else changes (Dec 9; until
        // then 2,048 was written into the language door).
        // --- A CALL IS GIVEN THE TIME ITS MACHINE NEEDS (Dec 10) ---
        // modelCallMs is the least a call is given, and the whole of it
        // until a model's first answer says how fast its machine reads and
        // writes. From then on a call is given what that pace needs for its
        // size, and half again, up to modelCallMaxMs (THE MACHINE'S PACE,
        // core/faculties.js). On two cores of a CPU the 8B needs about four
        // minutes for a reply of 500 tokens.
        budgets: {
            modelCallMs: 3 * 60 * 1000,          // 3 minutes
            modelCallMaxMs: 10 * 60 * 1000,      // 10 minutes
            window: 2048
        },
        // --- CREDITS ARE MINTED BY A COMPLETED EXCHANGE ---
        // At every scale the same handshake: the other side open and looking
        // for it, a reply, and a confirmation. Sending alone earns nothing.
        // What each scale mints for one exchange:
        //   eye      a look that carried news, answered by the node and
        //            confirmed by the eye
        //   lines    a percept a second line at the same place confirmed
        //   turn     the operator asked, the entity replied, and the page
        //            confirmed it showed the reply
        //   reading  the entity asked to look, the eye answered, and the
        //            entity's report matched
        //   network  a hello or an ask another ring answered, confirmed
        //            and countersigned
        //   choice   a choice the entity made in an exchange, cooperation or
        //            non-harm, or a moment done with someone else, confirmed
        //            by the operator in the Forge (core/milestones.js)
        mint: { eye: 1, lines: 1, turn: 1, reading: 1, network: 1, choice: 1 },
        // --- HOW COMMON A WORD IS IN ENGLISH ---
        // The knife's cue weighs a word by how few memories hold it, scaled by
        // how often English uses it (core/words-en.json, as Zipf: log10 of
        // uses per billion words), to find the passage a long text was
        // recalled for. At `rare` and under a word counts in full, at `common`
        // and over not at all, and between by the line. No memory is found by
        // its words (THE FIELD AND THE FOVEA, core/mind.js).
        words: { rare: 5.0, common: 6.5 },
        // --- THE FIRST PASS AND THE LOOK (Dec 12) ---
        // What comes to mind is found by firings, one subject each (A FIRING,
        // core/mind.js). The first pass fires as many subjects as the field
        // would list in `field` tokens, at about four characters each: the
        // field is in no prompt now, so `field` is how wide the first pass is.
        // A look fires the next as many, any number of times, until every
        // subject has fired (THE LOOK, ANY NUMBER OF TIMES). A look that reads
        // a memory whole shows up to `propose` of what it holds: the memory,
        // the seeing that fired its turn, and its earlier versions. `near` was
        // the comparison's, which is gone: a profile that still sets it loads,
        // and it does nothing.
        // Until Dec 12 the first activation was shown the field, the
        // comparison a page of a subject's memories, and `looks` counted the
        // looks a turn could take.
        recall: { propose: 3, field: 1200 },
        // --- ONE FUNCTION, EVERY SCALE ---
        // Each scale's starting values, to be tuned on the node. Memory ticks
        // once per write: an entry never recalled falls under the floor after
        // about 230 writes and leaves whole. Recall adds the gain. Crossing the
        // ceiling moves an entry up into identity. Past capacity, the lightest leaves.
        // An echo, the version a rewrite replaced, and a memory that joined a
        // relation, ticks on the same clock at its own `echo` decay: from a
        // weight of 1 to 2 it falls under the floor in 45 to 59 writes, about
        // the gap between two rewrites of one memory in the long trial, so
        // each voice fades as the next comes in. It never gains.
        // The eye ticks once per sample, on its own pixels: a sample with no
        // change adds the gain, so the view is still once it has held for two
        // samples running, and the eye looks if the view differs from its last
        // look. Nothing waits on the stillness falling, so the eye has no
        // floor. Each eye sends a heartbeat while nothing changes; a line that
        // misses three reads as quiet. The thalamus ticks once per report from
        // a place's lines: one line alone levels off at 2, and another line's
        // arrival at the same place within the window adds `confirm`, which
        // crosses 2.5 from any weight, so a report in between can't undo it.
        // What crosses moves up a scale: it is written to memory, once. One
        // line alone never crosses, so only an answer that was asked for goes
        // up from a lone eye, and the rest of what it sees fades here.
        // The window is never narrower than the coarser eye's sample, and an
        // arrival is kept for three of those samples and one model call: as
        // long as another eye's look at the same change could be on its way.
        // The record ticks once per turn of the entity's, and each graded act
        // adds the gain. Under the floor, half an act's worth, a kind reads
        // "not measured lately": one act alone stays lately for about 34
        // turns, ten for about 150. The level reads identity's mass: the
        // entries in the ring's constraints, relationships, maxims, talents
        // and core memories.
        // Identity ticks once per integration: each memory that moves up
        // or joins ticks every other relation, and the one it lands in
        // gains; a new one starts at `start`. It has no floor: a relation
        // never leaves the ring, and its earlier faces stay. One never fed
        // again halves in about 69 integrations. What the ring's author
        // wrote is always in the prompt; of what moved up, the prompt shows
        // the heaviest that fit `face` characters, and the rest stay in the
        // ring. What the author wrote beside the memories, the maxims,
        // talents, home, values, methods, register and modern extensions, is
        // shown in SELF in its words, a block at a time, in what the reply's
        // window leaves: up to `authored` characters, and never into the
        // last `headroom` tokens, the margin the heaviest turn had before -af
        // (WHAT THE AUTHOR WROTE, core/mind.js).
        // A link joins two memories that fired together in one moment, a
        // turn or a dream (WHAT FIRES TOGETHER, core/memory.js). It ticks on
        // memory's clock, once per write, and each moment the two fire in
        // together adds the gain; a new one starts at `start`. One never
        // fired again falls under the floor in about 230 writes and leaves.
        // A memory that crosses brings with it what it is linked to over the
        // ceiling, about three moments together; each memory keeps its
        // `capacity` heaviest links.
        // Two parts of identity that fire together are wired as two memories
        // are linked, by the link's own numbers, and their wire ticks on
        // identity's clock. Each part keeps its `wires` heaviest. A wire that
        // reaches identity's `ceiling` moves up what the two share, in one
        // line (WHAT THEY SHARE, core/mind.js). The level reads `count` for
        // each part that grew, and `weight` for each unit of weight of what
        // crossed above identity. Fitted Dec 24 with wires, ceiling and
        // weight at 0, so nothing forms and nothing crosses.
        // What the one speaking says they are or do ticks once per turn of
        // theirs, and is said again with the gain; a new one starts at
        // `start`. One never said again falls under the floor in about 230 of
        // their turns, and each person keeps their `capacity` heaviest (THE
        // ONE SPEAKING, core/memory.js).
        // The network ticks once per exchange the ring completes, with any
        // ring: every other relationship decays, and the one it was with
        // gains; a new one starts at `start`. Three exchanges in a row with
        // one ring cross the ceiling: trusted. One nobody exchanges with
        // lapses under the floor after about 45 of the ring's exchanges with
        // others, and leaves whole; past `capacity`, the lightest leaves.
        // Each linked ring sends a heartbeat every `heartbeatMs`, and a line
        // that misses three reads as quiet. WORLD shows the open lines in
        // `show` characters.
        // The faculties (core/faculties.js, the thalamus one scale in) tick once
        // per answered call on a line: every entry on that line decays, and the
        // entry that answered also gains, so it levels off at 100; a new one
        // starts at `start`. A heartbeat ticks nothing, and a call that fails
        // earns nothing. Under the floor the weight lapses; the operator's entry
        // stays. Each service is asked what it has every `heartbeatMs`, and one
        // that misses three reads as quiet; a call it doesn't answer makes it
        // quiet at once.
        scales: {
            eye: { decay: 0.5, gain: 1, ceiling: 1.5, heartbeatMs: 60000, quietAfter: 3 },
            thalamus: { decay: 0.5, gain: 1, confirm: 3, floor: 0.25, ceiling: 2.5, windowMs: 2500 },
            memory: { decay: 0.99, echo: 0.95, gain: 1, start: 1, floor: 0.1, ceiling: 3, capacity: 400 },
            record: { decay: 0.98, gain: 1, floor: 0.5 },
            identity: { decay: 0.99, gain: 1, start: 1, wires: 0, ceiling: 0, face: 300, authored: 1200, headroom: 120 },
            link: { decay: 0.99, gain: 1, start: 1, floor: 0.1, ceiling: 3, capacity: 8 },
            person: { decay: 0.99, gain: 1, start: 1, floor: 0.1, capacity: 8 },
            network: { decay: 0.95, gain: 1, start: 1, floor: 0.1, ceiling: 3, capacity: 50, heartbeatMs: 60000, quietAfter: 3, show: 200 },
            faculty: { decay: 0.99, gain: 1, start: 1, floor: 0.1, ceiling: 3, heartbeatMs: 60000, quietAfter: 3 },
            level: { count: 1, weight: 0, development: 10, sovereign: 25 }
        }
    },
    // Raspberry Pi / Low-Power Profile
    edge: {
        type: 'edge',
        dreams: { 
            enabled: true, 
            checkInterval: 3600000, 
            inactivityThreshold: 7200000, 
            minDreamInterval: 43200000 
        },
        budgets: { modelCallMs: 5 * 60 * 1000, modelCallMaxMs: 15 * 60 * 1000, window: 2048 },  // 5 minutes, and 15 at most: a slower machine
        mint: { eye: 1, lines: 1, turn: 1, reading: 1, network: 1, choice: 1 },
        words: { rare: 5.0, common: 6.5 },
        recall: { propose: 3, field: 1200 },
        scales: {
            eye: { decay: 0.5, gain: 1, ceiling: 1.5, heartbeatMs: 60000, quietAfter: 3 },
            thalamus: { decay: 0.5, gain: 1, confirm: 3, floor: 0.25, ceiling: 2.5, windowMs: 2500 },
            memory: { decay: 0.99, echo: 0.95, gain: 1, start: 1, floor: 0.1, ceiling: 3, capacity: 150 },
            record: { decay: 0.98, gain: 1, floor: 0.5 },
            identity: { decay: 0.99, gain: 1, start: 1, wires: 0, ceiling: 0, face: 300, authored: 1200, headroom: 120 },
            link: { decay: 0.99, gain: 1, start: 1, floor: 0.1, ceiling: 3, capacity: 8 },
            person: { decay: 0.99, gain: 1, start: 1, floor: 0.1, capacity: 8 },
            network: { decay: 0.95, gain: 1, start: 1, floor: 0.1, ceiling: 3, capacity: 15, heartbeatMs: 60000, quietAfter: 3, show: 200 },
            faculty: { decay: 0.99, gain: 1, start: 1, floor: 0.1, ceiling: 3, heartbeatMs: 60000, quietAfter: 3 },
            level: { count: 1, weight: 0, development: 10, sovereign: 25 }
        }
    }
};

// --- LOUD WHEN A VALUE IS MISSING ---
// Every number and switch the node reads from its profile, by where it lives. A profile
// missing one stops the node at load and names each one missing, rather than
// running on an undefined that reads as zero, or as off.
const REQUIRED = {
    numbers: {
        'scales.eye': ['decay', 'gain', 'ceiling', 'heartbeatMs', 'quietAfter'],
        'scales.thalamus': ['decay', 'gain', 'confirm', 'floor', 'ceiling', 'windowMs'],
        'scales.memory': ['decay', 'echo', 'gain', 'start', 'floor', 'ceiling', 'capacity'],
        'scales.record': ['decay', 'gain', 'floor'],
        'scales.identity': ['decay', 'gain', 'start', 'face', 'authored', 'headroom'],
        'scales.link': ['decay', 'gain', 'start', 'floor', 'ceiling', 'capacity'],
        'scales.person': ['decay', 'gain', 'start', 'floor', 'capacity'],
        'scales.network': ['decay', 'gain', 'start', 'floor', 'ceiling', 'capacity', 'heartbeatMs', 'quietAfter', 'show'],
        'scales.faculty': ['decay', 'gain', 'start', 'floor', 'ceiling', 'heartbeatMs', 'quietAfter'],
        'scales.level': ['development', 'sovereign'],
        'dreams': ['checkInterval', 'inactivityThreshold', 'minDreamInterval'],
        'budgets': ['modelCallMs', 'modelCallMaxMs', 'window'],
        'mint': ['eye', 'lines', 'turn', 'reading', 'network', 'choice'],
        'words': ['rare', 'common'],
        'recall': ['propose', 'field']
    },
    switches: {
        'dreams': ['enabled']
    }
};
function validate(profile) {
    const at = path => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), profile);
    const missing = [];
    for (const [where, keys] of Object.entries(REQUIRED.numbers))
        for (const k of keys) if (!Number.isFinite(at(`${where}.${k}`))) missing.push(`${where}.${k}`);
    for (const [where, keys] of Object.entries(REQUIRED.switches))
        for (const k of keys) if (typeof at(`${where}.${k}`) !== 'boolean') missing.push(`${where}.${k}`);
    if (missing.length) {
        throw new Error(`config.js: the ${(profile && profile.type) || 'selected'} profile is missing `
            + `${missing.join(', ')}. Every value the node reads is set in its hardware profile.`);
    }
    return profile;
}

const SELECTED_PROFILE = validate(PROFILES[MODE] || PROFILES.core);

// --- SINGLE SOURCE OF VERSION ---
// Six literals across three files had drifted to four different versions, and
// index.html disagreed with its own title. A release should not require
// remembering where the number is written. It is written once, here, read from
// package.json, and served at /api/version for the front end.
const pkg = require('./package.json');
const VERSION  = pkg.version;
const CODENAME = 'The Mark Twain Update';

module.exports = {
    version: VERSION,
    codename: CODENAME,
    ...SELECTED_PROFILE,
    paths: {
        data: process.env.DATA_PATH || './data',
        identities: process.env.DATA_PATH ? `${process.env.DATA_PATH}/identities` : './data/identities'
    },
    llm: {
        // PATH A (sovereign): Ollama on your own hardware. Native /api/chat,
        //   which exposes sampling parameters the OpenAI schema does not.
        // PATH B (cloud): any OpenAI-compatible endpoint. /v1/chat/completions
        //   with a bearer token.
        // Selected by LLM_PROVIDER, or inferred from the base URL when unset.
        provider: process.env.LLM_PROVIDER || null,
        apiKey: process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || null,
        model: process.env.LLM_MODEL || 'llama3',
        baseUrl: process.env.LLM_BASE_URL || 'http://127.0.0.1:11434/v1',
        // Dreaming on a second machine: with LLM_DREAM_URL set, the dream's
        // call goes there, and every other call to baseUrl.
        dreamUrl: process.env.LLM_DREAM_URL || null
    },
    server: {
        // The port the Pi's sensor, the README and .env.example all name.
        port: process.env.PORT || 3141
    },
    validate
};