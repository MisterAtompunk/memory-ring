// Memory Ring Client Bridge
const CONFIG = {
    baseUrl: window.location.origin + '/api',
    apiKey: localStorage.getItem('mr_api_key') || 'dev-key'
};

const api = {
    setKey: (key) => {
        CONFIG.apiKey = key;
        localStorage.setItem('mr_api_key', key);
    },

    request: async (endpoint, method = 'GET', body = null, again = false) => {
        const headers = { 'Content-Type': 'application/json', 'x-api-key': CONFIG.apiKey };
        const options = { method, headers };
        if (body) options.body = JSON.stringify(body);
        try {
            const res = await fetch(`${CONFIG.baseUrl}${endpoint}`, options);
            // --- THE KEY CAN BE TYPED WHERE IT'S NEEDED (Dec 22, working-26) ---
            // A node with a key asks for it here, on the dashboard and the chat
            // page, and keeps it for this browser, as the Forge's field does.
            // Until working-26 only the Forge had a place to type it (5.6).
            if (res.status === 401) {
                const typed = again ? null : window.prompt(localStorage.getItem('mr_api_key')
                    ? 'The node refused the key kept in this browser. Type its key (MR_API_KEY):'
                    : 'This node has a key (MR_API_KEY). Type it to go on. It is kept in this browser.');
                if (typed && typed.trim()) {
                    api.setKey(typed.trim());
                    // The page can ask again for what the key let it see.
                    try { window.dispatchEvent(new Event('mr-key')); } catch (_) {}
                    return api.request(endpoint, method, body, true);
                }
                return { error: 'Unauthorized: API Key Rejected.' };
            }
            // --- A DOOR THAT'S SHUT SAYS WHY (Dec 24) ---
            // With no key, the node answers only its own machine, at localhost.
            // Opened from another, or by the machine's address on the network,
            // as the README's own steps said to, the dashboard called the node
            // empty and offered to start one. The node gives its reason, and
            // the page shows it, once (5.6).
            if (res.status === 403) {
                const { error } = await res.json();
                if (error && !api.toldWhy) { api.toldWhy = true; window.alert(error); }
                return { error: error || 'The node refused this page.' };
            }
            return await res.json();
        } catch (e) {
            console.error('API Error:', e);
            return { error: e.message };
        }
    },

    // --- METHODS ---
    listIdentities: () => api.request('/identities'),
    getIdentity: (id) => api.request('/identity', 'POST', { identityId: id }),
    // speaker: who the page says is speaking, when its field is filled.
    chat: (id, msg, sessionId, origin, speaker) => api.request('/chat', 'POST', { identityId: id, message: msg, sessionId, origin, ...(speaker ? { speaker } : {}) }),
    // The page's side of the handshake: it has shown the reply to this exchange.
    confirm: (id, exchange) => api.request('/confirm', 'POST', { identityId: id, exchange }),
    // A question for whichever eye is open, when this page's own is off: the
    // node hands it down and answers when the eye has.
    ask: (id, subject) => api.request(`/ask/${id}`, 'POST', { subject }),
    writeMemory: (id, fields, tags, isIdentity) =>
        api.request('/writeMemory', 'POST', { identityId: id, fields, tags, isIdentity }),
    getDreamStatus: (id) => api.request(`/dream/status/${id}`),
    triggerDream: (id) => api.request(`/dream/trigger/${id}`, 'POST'),
    
    // NEW IMPORT METHOD
    importIdentity: (data) => api.request('/import', 'POST', { identityData: data }),

    // --- NETWORK ---
    // Link a host (address:port, or a URL), unlink it, see the network, and carry out
    // the entity's ask of another ring.
    link: (host) => api.request('/network/link', 'POST', { host }),
    unlink: (host) => api.request('/network/unlink', 'POST', { host }),
    getPeers: () => api.request('/network/peers'),
    askPeer: (id, peer, question) => api.request(`/network/ask/${id}`, 'POST', { peer, question }),
    // "Not that one": the reply to this exchange was built on the wrong memory.
    correct: (id, exchange) => api.request('/correct', 'POST', { identityId: id, exchange })
};