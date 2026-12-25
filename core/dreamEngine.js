const storage = require('./storage');
const mind = require('./mind');
const llm = require('./llmAdapter');
const memory = require('./memory');   // the ring's own words for what a fragment was (-ai)

// --- A DREAM CAN BE DREAMED AGAIN (-au) ---
// "the dream is its own moment and experience. a dream can be dreamed about
// again. it can be recalled when awake" (Paul, Nov 23). Until -au a dream's
// own entries were never its material: without a reference outside itself,
// a loop drifts toward what it already said. So what a dream lays over is
// still the day: the two recent fragments are waking memories, and an
// earlier dream comes back as the neglected do, among the lightest, when it
// has been let go furthest. What is new since the last dream is still only
// waking memory (SLEEP PRESSURE, below): an idle ring doesn't dream of its
// own dreams.
const isDream = m => (m.tags || []).includes('dream');
const weightOf = m => (Number.isFinite(m.weight) ? m.weight : 0);
// A true shuffle (Fisher and Yates): every order as likely as any other
// (THE DRAW IS EVEN, below).
function shuffled(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

// --- THE NAME, AND THE TONE ---
// The dream names what it laid together, in a few words that read more than
// one way, as a pun does, and says how it felt: two lines after its
// paragraph. The dream is asked for three to five words. Every fragment the
// dream laid together carries the name, and so does the dream, and a later
// dream that names a memory again replaces its name: the knower named what
// they share, and code checks only its length. A dream with no name stands.
// The name is a cue on what the dream laid together, not shown on it: the
// dream says its own (A DREAM'S NAME IS THE DREAM'S, in memory.js, -au). An
// earlier dream laid in a later one keeps its own name.
// Until -ai a name past five words was kept nowhere: in the first two salons
// all three six-word names were lost, one in the first ("Held in Trust, Held
// in Hand") and two in the second ("Reading the Glass Before the Storm",
// "Hands That Stopped, Hands That Reached"), and their dreams filed as
// "dream". Cut to five they would have been broken in the middle of the pun.
// So a name of up to eight words is kept as the knower wrote it, and one
// longer is cut to its first eight. A name is a link the field folds by
// (THE FOLD, in mind.js), and it travels up with what it names: it is what
// SELF shows of a relation. The tone is the dream's own, kept as its `tones`
// (TONES, in mind.js). Until -ab a name was kept only on the fragments it
// shared a word with, and it was a cue recall found memories by.
const NAME_LINE = /^\s*[*_]*\s*NAME\s*[*_]*\s*:\s*(.*?)\s*$/i;
const TONE_LINE = /^\s*[*_]*\s*TONE\s*[*_]*\s*:\s*(.*?)\s*$/i;
const NAME_MAX = 8;
const lineValue = row => row.replace(/^[\s"'\u201c\u201d*_]+|[\s"'\u201c\u201d*_.!]+$/g, '').replace(/\s+/g, ' ').trim();
// The paragraph, and the name and the tone it was given, if the reply gave them.
function nameOf(reply) {
    const rows = String(reply ?? '').split(/\r?\n/);
    const last = re => { for (let i = rows.length - 1; i >= 0; i--) if (re.test(rows[i])) return i; return -1; };
    const at = last(NAME_LINE), toneAt = last(TONE_LINE);
    const name = at >= 0 ? lineValue(rows[at].match(NAME_LINE)[1]) : '';
    const tone = toneAt >= 0 ? lineValue(rows[toneAt].match(TONE_LINE)[1]) : '';
    const text = rows.filter((_, i) => i !== at && i !== toneAt).join('\n').trim();
    // A reply that is only a name laid nothing together in words: it keeps its words, and no name.
    return text ? { text, name: name || null, tone: tone || null } : { text: String(reply ?? '').trim(), name: null, tone: null };
}

// A line that opens with a fragment's number and a colon ("2: …", "[MEMORY
// 2]: …") is taken out of the paragraph. From -au to Dec 11 the dream was
// asked for one such line for each fragment, as it would be remembered after
// the dream, and the line was kept as the fragment's account. Since Dec 11 the
// dream is not asked for them (THE DREAM WRITES ONLY ITSELF, below), and one a
// model writes anyway is not the dream and is kept nowhere.
const REWRITE_LINE = /^\s*[*_]*\s*\[?\s*(?:MEMORY\s*)?(\d{1,2})\s*\]?\s*[*_]*\s*[:.)]\s*(.+?)\s*$/i;
function rewritesOf(text, n) {
    const rewrites = new Map(), rest = [];
    for (const row of String(text ?? '').split(/\r?\n/)) {
        const m = row.match(REWRITE_LINE);
        const k = m ? Number(m[1]) : 0;
        if (k >= 1 && k <= n) { if (!rewrites.has(k)) rewrites.set(k, m[2]); continue; }
        rest.push(row);
    }
    return { text: rest.join('\n').trim(), rewrites };
}
// --- THE LEAD-IN IS NOT THE DREAM (Dec 11) ---
// A model may open with a line of its own before the dream: "Here is the
// dream sequence:" (two-w9-a), "Here is the synthesized dream sequence:"
// (two-w9-canon). It was kept as the dream's first words, and the recent
// stream showed it on the first two pages after waking. A first line that
// ends in a colon, with the dream after it, is dropped. A line with nothing
// after it is the whole dream, and it stays.
const LEAD_IN = /^[^\n]{0,80}:[ \t]*\r?\n/;
function withoutLeadIn(text) {
    const t = String(text ?? '').trim();
    const m = t.match(LEAD_IN);
    const rest = m ? t.slice(m[0].length).trim() : '';
    return rest || t;
}
// The dream, its name and its tone. In the thirteenth salon the longest of
// the six, with a line for each fragment as the dream was asked for then,
// came to about 400 tokens.
const DREAM_TOKENS = 640;

// A few words for each fragment, for the dream's why: the operator's ask when
// there was one, otherwise the entry's title, otherwise what happened.
function labelOf(m) {
    const titled = !(m.tags || []).includes('chat') && m.what;
    const text = (m.whySource === 'operator' && m.why) ? m.why : titled ? m.what : mind.whatHappened(m);
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return `"${t.length > 60 ? `${t.slice(0, 59)}\u2026` : t}"`;
}

class DreamEngine {
    constructor() {
        // The rings dreaming now. One dream at a time: a dream asked for while
        // one is in flight, by the loop or by the button, is refused, so two
        // dreams never lay the same fragments twice or save over each other.
        this.dreaming = new Set();
    }

    async dream(identityId) {
        const key = String(identityId);
        if (this.dreaming.has(key)) return { success: false, reason: 'already dreaming' };
        this.dreaming.add(key);
        try { return await this.layTogether(identityId); }
        finally { this.dreaming.delete(key); }
    }

    async layTogether(identityId) {
        const data = await storage.loadIdentity(identityId);
        if (!data) throw new Error(`Identity ${identityId} not found`);
        // An exchange still held open when the ring sleeps closes as it stood,
        // and the dream lays it together with the rest (THE EXCHANGE MOVES UP
        // WHOLE, in mind.js). Saved now: a dream that doesn't come leaves it closed.
        if (await mind.closeOpenAll(data)) await storage.saveIdentity(identityId, data);

        // --- WHAT THE DREAM LAYS TOGETHER ---
        // Waking memories only: identity is another scale, and earlier dreams
        // are the dream's own echo. Nor an echo of a memory, which is an
        // earlier version of something, fading (THE ROUND, in mind.js). Two
        // drawn from the fifteen most recent, laid over the two the ring has
        // used least.
        // An earlier dream is drawn among the neglected (A DREAM CAN BE
        // DREAMED AGAIN, above).
        const drawable = data.memories.filter(m => !m.isIdentity && !m.echoOf);
        const waking = drawable.filter(m => !isDream(m));
        const byDate = [...waking].sort((a, b) => new Date(b.created) - new Date(a.created));
        // --- THE DRAW IS EVEN (Dec 22, working-26) ---
        // The two are drawn by a true shuffle. Until working-26 the fifteen
        // were sorted by a coin toss, which leans: over 200,000 draws the
        // newest came 25.4% of the time against an even 13.3% (5.6's read of
        // the repo, Dec 21, measured here). The dream is meant to reach
        // across the recent days, not to keep landing on the last thing said.
        const recent = shuffled(byDate.slice(0, 15)).slice(0, 2);

        // --- ORPHANS: NEGLECTED, NOT DEMOTED ---
        // The orphan sampler exists to reach memories the main retrieval path
        // never surfaces. But "never surfaced" has two causes and they are not
        // the same condition:
        //
        //   NEGLECTED - genuinely low recall. Nothing else connected to it.
        //               This is what the sampler is for.
        //   DEMOTED   - filed at floor importance ON PURPOSE, because the
        //               system already judged it non-evidence: the body's own
        //               motion, a heartbeat frame, an uncorroborated blip.
        //
        // Both are light. Without this distinction a walking robot fills
        // the ring with reafferent frames, every one of them an orphan, and the
        // dream then preferentially consolidates the machine turning around.
        // The entity's history becomes a record of its own gait.
        //
        // A demoted memory is not neglected. It was answered.
        //
        // These are kinds v3.4's sensory route wrote into the ring. This node
        // writes a percept to memory only when it moved up a scale: one a
        // second line confirmed, or an answer that was asked for. Neither is
        // demoted here. So apart from a memory marked suspect, the demoted
        // are met only in a ring carried from v3.4.
        const isDemoted = m =>
               (m.tags || []).includes('reafferent')
            || (m.tags || []).includes('suspect')
            || (m.fusion && m.fusion.isEvidence === false)
            || (m.metadata && m.metadata.trigger === 'heartbeat')
            || (m.importance !== undefined && m.importance < 0.6)
            // --- AMBIENT PERCEPTION IS NOT NEGLECT ---
            // Measured on live hardware, on v3.4: 168 neglected, 0 demoted. The
            // peripheral retina fired every ~30s and produced near-identical
            // descriptions ("a man wearing glasses is sitting in front of a
            // computer screen"), each entering at importance 0.9 — ABOVE the
            // 0.6 demotion line, so all of them queue as legitimate orphans.
            //
            // Two modules disagreeing: the bus rates coincidence-1 at P(real)
            // 0.10 and files it at 0.9; the dream treats anything above 0.6 as
            // worth consolidating. Nothing reconciled them.
            //
            // The distinction is not the score. It is whether the perception
            // was DELIBERATE or AMBIENT. A foveal measurement is also single-
            // channel and it matters — someone asked for it. A peripheral
            // snapshot fired on a timer and nobody asked for anything.
            || ((m.tags || []).includes('awareness')
                && !(m.tags || []).includes('foveal-focus')
                && (!m.fusion || (m.fusion.coincidence ?? 1) < 2));

        // The neglected are the lightest by weight: the memories nothing has
        // used, closest to being let go. "The orphans. The edges."
        const eligible = drawable.filter(m => !recent.includes(m));
        const lightestFirst = list => [...list].sort((a, b) => weightOf(a) - weightOf(b));
        const neglected = lightestFirst(eligible.filter(m => !isDemoted(m)));
        const demoted   = lightestFirst(eligible.filter(isDemoted));

        // Demoted material is not excluded outright — a persistent pattern in
        // what the system chose to ignore is worth noticing. But it enters at
        // a trickle, and only once genuine orphans are exhausted, so it can
        // never dominate.
        const orphans = neglected.slice(0, 2);
        if (orphans.length < 2 && demoted.length) {
            const room = 2 - orphans.length;
            // At most one demoted fragment per dream, regardless of room.
            orphans.push(...demoted.slice(0, Math.min(1, room)));
        }

        if (recent.length + orphans.length < 2) return { success: false, reason: "Not enough memories" };

        console.log(`   orphan pool: ${neglected.length} neglected, ${demoted.length} demoted`);

        // Synthesis
        const fragments = [...recent, ...orphans];
        // Each fragment in the ring's own words (-ai, memory.js): the
        // machinery stays out of the dream. Until -ai a delivery's system
        // line went in whole, and Alice dreamed its instruction: "I want to
        // say who knew what, and how." The dream itself is free: whose it is
        // is the ring's, kept in its record, and who is in it is the dream's.
        // --- THE DREAM WRITES ONLY ITSELF (Dec 11) ---
        // Each fragment is numbered, and given as a memory is given to
        // settle: its words as they are now, what came of it, and what
        // brought it back, if anything did (settleText, in mind.js), with no
        // reading beside its words (THE READING FEEDS THE HOMES, in
        // memory.js). The one call returns the dream, its name and its tone,
        // and nothing else. From -au to Dec 11 it also returned each fragment
        // as the knower would remember it after the dream, and that line was
        // kept as the fragment's account. "it could just be memory maintenance
        // and prediction trials" (Paul, Dec 11): the dream is a trial, and a
        // trial may be wrong. On two-w9-b the dream linked the cipher's key
        // word with the door key, and the link was kept as the spare key's
        // account, "and I deciphered the cryptic message to reveal its
        // location", while the dream's own paragraph had the cipher exchange
        // right. In people, what a dream says is not kept as what happened.
        // The compression still comes from calling it up on dream use (Paul,
        // Nov 23): what the dream used is called up as a recall is, and it
        // settles in the memory's own voice in the same sleep (WHAT A DREAM
        // USED SETTLES, in mind.js).
        // --- THE DREAM'S ROOM ---
        // The call is given the window (llmAdapter's `window`): the dream's own
        // answer is kept room for, and what is left is shared among the
        // fragments, each cut at a sentence or a word to its share. In the
        // thirteenth salon Scheherazade's first night laid her whole tale beside
        // three other memories, and the call came to about 2,400 tokens of a
        // 2,048-token window.
        // --- WHOSE DREAM IT IS (-av) ---
        // The dream is told whose subconscious it is, as the two lines are told
        // whose sleeping mind ("You are the sleeping mind of …", in mind.js), so
        // each memory it writes again is in the ring's own "I". Told only "You
        // are the subconscious", in the fourteenth salon it wrote three of
        // Weller's seven in the third person, "Scheherazade asked Weller about
        // the glazier and her pane. He had nothing", and that night the line
        // moved up into who he is, in his own words, as "he had nothing".
        // Drawn again told whose it is, none of twelve were.
        const whose = (data.identity && data.identity.name) || 'this entity';
        const systemPrompt = `You are the subconscious of ${whose}. Synthesize these fragments into a dream sequence. Output a single paragraph. ` +
            `Then, on a line of its own, write NAME: and three to five words that name what the fragments share, ` +
            `in words that read more than one way, as a pun does. ` +
            `Then, on a line of its own, write TONE: and how the dream feels, in a word or two.`;
        const window = Number.isFinite(llm.window) ? llm.window : 2048;
        const share = Math.max(200, Math.floor(((window - DREAM_TOKENS - Math.ceil(systemPrompt.length / 4) - 16) * 4) / Math.max(1, fragments.length)) - 16);
        const memoryTexts = fragments.map((m, i) => {
            const t = mind.settleText(data, m).replace(/\s*\n+\s*/g, ' ').trim();
            return `[MEMORY ${i + 1}]: ${t.length > share ? memory.headGist(t, share) : t}`;
        }).join('\n');

        const dreamNarrative = await llm.complete(systemPrompt, memoryTexts, {
            temperature: 0.85,
            maxTokens: DREAM_TOKENS,
            isDream: true,
            kind: 'dream'
        });

        // --- A FAILED CALL IS NO DREAM ---
        // The same test the turn uses. When the dream's call fails (the dream
        // machine is off, the model is down, the call ran past the profile's
        // budget), nothing was laid together: nothing strengthens, nothing is
        // written, and the last dream stays where it was, so the pressure
        // stays and the next quiet window tries again. A night with no dream
        // leaves no dream memory.
        const call = llm.lastCall;
        if (!call || !call.ok || !call.complete || call.empty) {
            const why = !call ? 'no call record'
                : call.error ? call.error
                : call.empty ? 'no words came back'
                : !call.complete ? 'cut off before it finished'
                : `status ${call.status}`;
            return { success: false, reason: `the dream's call failed: ${why}` };
        }

        // The name and the tone (THE NAME, AND THE TONE, above). A numbered
        // line is not the dream, and neither is a lead-in (THE DREAM WRITES
        // ONLY ITSELF, THE LEAD-IN IS NOT THE DREAM, above).
        const { text: told, name: said, tone } = nameOf(dreamNarrative);
        const dreamText = withoutLeadIn(rewritesOf(told, fragments.length).text);
        // Lines with no paragraph laid nothing together: no dream, and nothing is called up.
        if (!dreamText) return { success: false, reason: 'no dream came back, only its lines' };
        // A name past the cap is cut to it, not dropped (-ai, above).
        const words = said ? said.split(' ').length : 0;
        const name = said ? said.split(' ').slice(0, NAME_MAX).join(' ').replace(/[\s,;:\u2014-]+$/, '') : null;
        if (said && words > NAME_MAX) console.log(`🌙 NAME: "${said}" is cut to its first ${NAME_MAX} words: "${name}".`);
        if (name) {
            for (const f of fragments) if (!isDream(f)) f.name = name;
            console.log(`🌙 NAME: "${name}", for the ${fragments.length} fragments laid together${tone ? `; felt ${tone}` : ''}.`);
        }

        // --- REPLAY IS USE ---
        // What recurs together strengthens. Each fragment the dream laid
        // together is used on the memory scale's own function, as a recall
        // is: its weight rises by the gain and its text is left alone. A
        // neglected memory that found its place is kept longer, and it is no
        // longer the lightest, so the next dream reaches for others. Nothing
        // here rewrites, erodes or re-says a memory.
        for (const frag of fragments) mind.strengthen(frag);

        const dreamedAt = new Date().toISOString();
        // --- WHAT THE DREAM USED IS CALLED UP (Dec 11) ---
        // Each fragment the dream laid together is called up as a recall
        // calls it up, and the settle that follows in this sleep writes it in
        // the memory's own voice, once (WHAT A DREAM USED SETTLES, in
        // mind.js). Until Dec 11 the dream's own line for it was kept here.
        for (const frag of fragments) {
            const r = mind.dreamUsed(data, frag, dreamedAt);
            const was = String(mind.whatHappened(frag) || '').replace(/\s+/g, ' ').trim();
            console.log(`🌙 CALLED UP: ${was.length > 90 ? `${was.slice(0, 89)}\u2026` : was}; ${r}`);
        }

        // Save Dream
        // Fragments laid together in this dream. Provenance: what a dream was
        // made of, and whether its sources still exist.
        const sourceIds = fragments.map(m => m.id).filter(Boolean);

        const dreamMemory = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
            who: "Subconscious",
            what: name || 'a dream',
            sources: [...new Set(sourceIds)],
            when: new Date().toISOString().split('T')[0],
            narrative: dreamText,
            tags: ["dream", "synthesis"],
            ...(name ? { name } : {}),
            // How the dream felt to the knower, as it said (TONES, in mind.js).
            ...(tone ? { tones: [tone] } : {}),
            isIdentity: false,
            // The six: the entity's own, here. How is "dreamed", so a dream is
            // never taken for something that happened; why is what it was
            // laid over.
            why: `laid over: ${fragments.map(labelOf).join(' \u00b7 ')}`,
            whySource: 'system',
            where: mind.HERE,
            how: 'dreamed',
            created: dreamedAt,
            recalls: 0
        };

        // A write on the memory scale like any other: it takes a weight and
        // ticks every other entry. Never recalled, a dream fades and leaves
        // whole, as most dreams do; recalled, it strengthens like anything
        // else, and can move up into identity.
        mind.remember(data, dreamMemory);
        // The dream is a moment: it and what it laid together fire together
        // (WHAT FIRES TOGETHER, in memory.js).
        mind.wireTogether(data, [dreamMemory, ...fragments]);

        // Replay is use, so a fragment may have crossed memory's ceiling in
        // this dream. Now that the dream is written, what crossed and what
        // waited for sleep join the relation identity holds for them, or are
        // said in their own two lines and move up as their own, in the order
        // they crossed, and a relation due to be said again is said again
        // (THE WIRE and THE CROSSING, in mind.js).
        await mind.integrate(data, dreamMemory.created, { asleep: true });

        data.lastDream = new Date().toISOString();
        // Nothing is scored or paid here. The dream used to rescan the last
        // twenty chats for "we" and "careful", on the entity's words and the
        // operator's alike, and pay again every time, plus ten credits a dream.
        await storage.saveIdentity(identityId, data);

        return { success: true, dream: dreamMemory };
    }

    // --- SLEEP PRESSURE ---
    // The waking memories written since the last dream. With none, there is
    // nothing new to lay over the old: an idle node doesn't dream, so an idle
    // ring forgets nothing and never dreams of its own dreams.
    pressure(data) {
        const since = data && data.lastDream ? Date.parse(data.lastDream) : 0;
        const from = Number.isFinite(since) ? since : 0;
        // An exchange still held open is something new too (-az).
        return ((data && data.memories) || [])
            .filter(m => !m.isIdentity && !isDream(m) && !m.echoOf && (Date.parse(m.created) || 0) > from).length
            + (data && Array.isArray(data.open) ? data.open.length : 0);
    }
}

module.exports = new DreamEngine();
