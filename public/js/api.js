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

    request: async (endpoint, method = 'GET', body = null) => {
        const headers = { 'Content-Type': 'application/json', 'x-api-key': CONFIG.apiKey };
        const options = { method, headers };
        if (body) options.body = JSON.stringify(body);
        try {
            const res = await fetch(`${CONFIG.baseUrl}${endpoint}`, options);
            if (res.status === 401) { alert('API Key Rejected.'); return { error: 'Unauthorized: API Key Rejected.' }; }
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