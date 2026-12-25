const config = require('../config');
const faculties = require('./faculties');

// The language door. Every call the ring makes to its voice comes here, as
// it always has, and goes on through the faculties (core/faculties.js, the
// thalamus one scale in), which walk the line for the call's kind and say the
// ring's want in whatever format the answering server speaks. What callers
// read is unchanged: complete() returns the words, lastCall says how the
// call went, and window is the context each call is given.
//
// WHAT THE RING ASKS FOR, AS ASKED (-ba). A value the call sets is the value
// sent: `??`, not `||`, so the grounding audit's temperature 0 goes out as 0
// (it went out as 0.7). An unset value is the ring's own default, as before.
class LLMAdapter {
    constructor() {
        this.provider = config.llm.provider;
        this.baseUrl = config.llm.baseUrl;
        // The context window each call is given, in tokens: the profile's
        // (budgets.window, in config.js). What a call shows of memory is fitted
        // to what is left of it (THE FIELD AND THE FOVEA, in mind.js). An entry
        // whose model can't hold it can't take the call.
        this.window = config.budgets.window;
        this.lastCall = null;
        faculties.attach(this);
    }

    async complete(systemPrompt, userMessage, options = {}) {
        this.lastCall = null;
        const { words, report } = await faculties.call(options.kind || 'language', this.wantOf(systemPrompt, userMessage, options));
        this.lastCall = report;
        return words || "...";   // Fail gracefully
    }

    // --- ONE ENTRY, ASKED BY NAME (Dec 22, working-26) ---
    // The same call, put to one entry of the line by its key, not walked down
    // the line: recall asks this way how the card that answered writes its
    // numbers (THE PAGE FITS THE CARD, in mind.js). No entry by that key on
    // the line is a call that failed.
    async completeOn(key, systemPrompt, userMessage, options = {}) {
        this.lastCall = null;
        const { words, report } = await faculties.callOne(options.kind || 'language', key, this.wantOf(systemPrompt, userMessage, options));
        this.lastCall = report;
        return words || "...";
    }

    wantOf(systemPrompt, userMessage, options = {}) {
        // repeat_penalty is dynamic per cognitive state:
        //   1.0 = conversing/defending (default) — no penalty on instruction tokens
        //   1.1 = observing — pressure for novel, specific visual descriptions
        // See: "Sampling Parameters as Consciousness Interference" in the MAP paper.
        const want = {
            system: systemPrompt,
            text: userMessage,
            maxTokens: options.maxTokens ?? 500,
            temperature: options.temperature ?? 0.7,
            repeatPenalty: options.repeat_penalty ?? 1.0,
            topP: 1.0,                  // Explicit: match OpenAI SDK defaults.
            window: this.window,        // Explicit context window per call:
                                        // a clean KV cache each turn. Memory
                                        // Ring handles continuity. The LLM is
                                        // McCulloch's neuron: fire, respond,
                                        // release.
            isDream: !!options.isDream,
            // A firing asks for the odds of its answer (A FIRING, in mind.js).
            ...(options.odds ? { odds: true } : {})
        };
        // --- UTTERANCE PROVENANCE (Dupin's correction) ---
        // A fabricated reply is indistinguishable from a real one by
        // inspection. What can be recorded is the transaction: which service
        // and model answered, from where, whether the call completed, and,
        // when the first entry didn't answer, the walk. Those facts sit
        // outside the text and cannot be forged by the text. (The report is
        // lastCall, set by complete() and completeOn().)
        return want;
    }
}

module.exports = new LLMAdapter();
