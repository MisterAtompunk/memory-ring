// forge-page.js - The Forge's page: rings made, tended and read, on the node
// or on its own.
//
// On the node the rings are the node's, and every change is made there, by
// the node's routes (/api/forge/), on the one copy the node holds. On its own
// (the itch page, a file opened from disk) the rings live in this browser,
// and every change is made here, by the same file the node runs (forge.js).
// Either way what the page shows is worked out from the ring by memory.js and
// milestones.js: the line a memory is printed on, the field, the milestones,
// the ledger. Nothing about a ring is decided in this file.
(async function () {
    'use strict';
    const $ = id => document.getElementById(id);
    // A small builder: text is always text, never markup.
    function el(tag, attrs = {}, ...kids) {
        const n = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v === undefined || v === null || v === false) continue;
            if (k === 'class') n.className = v;
            else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
            else n.setAttribute(k, v === true ? '' : String(v));
        }
        for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
        return n;
    }
    const clear = n => { while (n.firstChild) n.removeChild(n.firstChild); return n; };
    function toast(text, bad = false) {
        const t = el('div', { class: bad ? 'bad' : '' }, text);
        $('toast').append(t);
        setTimeout(() => t.remove(), bad ? 7000 : 4000);
    }
    const lines = v => String(v || '').split('\n').map(s => s.trim()).filter(Boolean);
    const commas = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
    const download = (name, data) => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const a = el('a', { href: url, download: name });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const readFile = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsText(file); });

    // --- THE NODE'S FILES ---
    let R;
    try { R = await window.ForgeLoader.load(); }
    catch (e) { $('where').textContent = `The Forge could not load its files: ${e.message}`; return; }
    const { memory, milestones, forge, profile } = R;

    // --- WHERE IT RUNS ---
    // On a node, /api/version answers; on its own, nothing does.
    async function onNode() {
        try {
            const r = await fetch('api/version', { cache: 'no-store' });
            // A node that refuses this page is still a node, and says why (5.6, Dec 24).
            if (r.status === 403) { const { error } = await r.json(); if (!error) return false; window.alert(error); return true; }
            if (!r.ok) return false;
            const j = await r.json();
            return !!(j && j.version);
        } catch (_) { return false; }
    }
    // The Forge packed on its own says so in its profile, and asks no node.
    const NODE = profile.alone ? false : await onNode();

    // --- THE NODE'S RINGS ---
    const nodeStore = {
        key: () => localStorage.getItem('mr_api_key') || '',
        async call(method, url, body, again = false) {
            const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'x-api-key': this.key() }, body: body ? JSON.stringify(body) : undefined });
            // Asked for here as on the other pages (api.js), and kept for this browser.
            if (r.status === 401 && !again) {
                const typed = window.prompt(this.key() ? 'The node refused the key kept in this browser. Type its key (MR_API_KEY):' : 'This node has a key (MR_API_KEY). Type it to go on. It is kept in this browser.');
                if (typed && typed.trim()) { localStorage.setItem('mr_api_key', typed.trim()); return this.call(method, url, body, true); }
            }
            let j = null;
            try { j = await r.json(); } catch (_) { /* answered without a body */ }
            if (!r.ok) throw new Error((j && j.error) || `the node answered ${r.status}`);
            return j;
        },
        async list() { const j = await this.call('GET', 'api/identities'); return (j.identities || []).map(x => ({ id: x.id, name: x.name })); },
        async get(id) { const j = await this.call('POST', 'api/identity', { identityId: id }); return j.data; },
        async act(id, op, body) { return this.call('POST', `api/forge/${op}`, Object.assign({ identityId: id }, body)); },
        async born(fields) { const j = await this.call('POST', 'api/forge/born', { ring: fields }); return j.data; },
        async add(ring) { await this.call('POST', 'api/import', { identityData: ring }); return ring; }
    };
    // --- THE RINGS IN THIS BROWSER ---
    const LS = { index: 'mr-forge.rings', ring: id => `mr-forge.ring.${id}`, current: 'mr-forge.current' };
    const localStore = {
        ids() { try { return JSON.parse(localStorage.getItem(LS.index) || '[]'); } catch (_) { return []; } },
        save(ring) {
            try {
                localStorage.setItem(LS.ring(ring.id), JSON.stringify(ring));
                const ids = this.ids();
                if (!ids.includes(ring.id)) localStorage.setItem(LS.index, JSON.stringify([...ids, ring.id]));
                return true;
            } catch (e) { toast(`This browser would not keep it (${e.name}). Save a file of the ring to keep it.`, true); return false; }
        },
        async list() {
            return this.ids().map(id => { try { const r = JSON.parse(localStorage.getItem(LS.ring(id))); return { id, name: (r.identity && r.identity.name) || id }; } catch (_) { return null; } }).filter(Boolean);
        },
        async get(id) { const t = localStorage.getItem(LS.ring(id)); return t ? JSON.parse(t) : null; },
        // The same operation the node's route runs, here, on this copy.
        async act(id, op, body) {
            const ring = await this.get(id);
            if (!ring) throw new Error('there is no such ring in this browser');
            const out = OPS[op](ring, body || {});
            if (out && out.refused) throw new Error(`Not done: ${out.refused}.`);
            forge.tended(ring);
            this.save(ring);
            return Object.assign({}, out || {}, { data: ring });
        },
        async born(fields) { const ring = forge.born(fields); this.save(ring); return ring; },
        async add(ring) { this.save(ring); return ring; },
        wipe() { for (const id of this.ids()) localStorage.removeItem(LS.ring(id)); localStorage.removeItem(LS.index); localStorage.removeItem(LS.current); }
    };
    // What each route runs on the node, by name (server.js, /api/forge/).
    const OPS = {
        write: (d, b) => ({ memories: (Array.isArray(b.memories) ? b.memories : [b.fields || {}]).map(f => forge.write(d, f)) }),
        recall: (d, b) => forge.recalled(d, b.memoryId, b.context),
        merge: (d, b) => forge.merged(d, b.ids, { name: b.name, line: b.line }),
        author: (d, b) => forge.authored(d, b.part, b.value),
        choose: (d, b) => forge.chose(d, b.memoryId, b.kind),
        moment: (d, b) => forge.momentous(d, b.kind, b.fields || {}),
        consent: (d, b) => forge.consented(d, b.trackDevelopment),
        told: (d, b) => ({ memories: forge.told(d, b.exchanges, { platform: b.platform }) })
    };
    const store = NODE ? nodeStore : localStore;

    // --- THE PAGE AROUND THE RING ---
    $('where').textContent = `${profile.codename} · v${profile.version} · ${NODE ? 'on the node' : 'on its own'}`;
    $('banner').classList.toggle('node', NODE);
    $('bannerTitle').textContent = NODE ? 'ON THE NODE' : 'ON ITS OWN';
    $('bannerText').textContent = NODE
        ? 'The rings are the node\'s, and every change is made there, on the one copy it holds.'
        : 'The rings live in this browser. Save a file of a ring to keep it, or to wear it on any AI.';
    for (const n of document.querySelectorAll('.nodeOnly')) n.classList.toggle('hidden', !NODE);
    for (const n of document.querySelectorAll('.aloneOnly')) n.classList.toggle('hidden', NODE);
    $('aboutVersion').textContent = `Forge, Memory Ring v${profile.version}: it runs ${R.files.join(', ')}, the node's own files.`;
    $('importNote').textContent = NODE
        ? 'Each exchange is retold to the ring through the knower, with the reply as it was said: the first activation names what it was about and how it felt, as in a turn.'
        : 'Each exchange is filed as told. No knower reads them here: what each was about and how it felt are yours to give, and the Forge\'s words suggest the tones.';
    for (const tab of document.querySelectorAll('.tab')) tab.addEventListener('click', () => {
        for (const t of document.querySelectorAll('.tab')) t.classList.toggle('active', t === tab);
        for (const c of document.querySelectorAll('.tab-content')) c.classList.toggle('active', c.id === `tab-${tab.dataset.tab}`);
    });

    let ring = null, view = 'all', mode = 'factual';
    const live = () => ((ring && ring.memories) || []).filter(m => m && typeof m === 'object');
    const byId = id => live().find(m => m.id === id) || null;
    const nameOfRing = r => (r && r.identity && r.identity.name) || (r && r.id) || 'a ring';
    async function act(op, body, said) {
        if (!ring) return null;
        try {
            const out = await store.act(ring.id, op, body);
            ring = out.data;
            render();
            if (said) toast(typeof said === 'function' ? said(out) : said);
            return out;
        } catch (e) { toast(e.message, true); return null; }
    }

    async function rings(select) {
        const list = await store.list();
        const s = clear($('ringSelect'));
        if (!list.length) s.append(el('option', { value: '' }, NODE ? 'No rings on this node yet' : 'No rings in this browser yet'));
        for (const r of list) s.append(el('option', { value: r.id, selected: r.id === select }, `${r.name} (${r.id})`));
        return list;
    }
    async function open(id) {
        if (!id) { ring = null; render(); return; }
        try { ring = await store.get(id); }
        catch (e) { toast(e.message, true); ring = null; }
        if (!NODE && ring) localStorage.setItem(LS.current, ring.id);
        render();
    }
    $('ringSelect').addEventListener('change', e => open(e.target.value));

    // --- RENDER ---
    function render() {
        renderWho(); renderRecallList(); renderStats(); renderExplorer(); renderDevelopment(); renderAuthor();
        $('closingNote').value = ring ? forge.closingNote(ring) : '';
        $('consentTracking').checked = ring ? milestones.tracked(ring) : true;
    }
    function renderWho() {
        const w = clear($('who'));
        if (!ring) { w.append(el('div', {}, 'Open a ring, or make one.')); return; }
        const address = ring.network && ring.network.address;
        const number = milestones.number(ring);
        w.append(
            el('div', {}, el('strong', {}, nameOfRing(ring)), ring.title && ring.title !== nameOfRing(ring) ? ` · ${ring.title}` : ''),
            el('div', { class: 'id' }, `${ring.id} · ${address || 'no key yet: a node gives one when it takes the ring'}`),
            el('div', {}, el('span', { class: 'credits' }, `Credits ${Number.isFinite(ring.credits) ? ring.credits : 0}`),
                ` · level ${milestones.level(ring)} · ${number === null ? 'not measured lately' : `held ${Math.round(number * 100)}% lately`}`)
        );
    }
    function renderStats() {
        const s = clear($('stats'));
        if (!ring) return;
        const st = forge.stats(ring);
        for (const [v, k] of [[st.memories, 'Memories'], [st.identity, 'Identity'], [st.echoes, 'Echoes sounding'], [st.recalls, 'Avg Recalls'], [`${st.rewritten}%`, 'Rewritten on recall']]) s.append(el('div', { class: 'stat' }, el('b', {}, v), el('span', {}, k)));
    }
    // A memory on its line, as the node prints it, with what can be done to it.
    function itemOf(m, { acts = true } = {}) {
        const cls = m.echoOf ? 'item echo' : m.isIdentity ? 'item identity' : 'item';
        const badges = [];
        if (m.isIdentity) badges.push(el('span', { class: 'badge gold' }, m.moved ? (m.laidByHand ? 'relation, laid by hand' : 'relation') : 'identity'));
        if (m.echoOf) badges.push(el('span', { class: 'badge' }, 'echo'));
        if (m.kind === 'written') badges.push(el('span', { class: 'badge' }, `written by ${m.by || 'hand'}`));
        if ((m.tags || []).includes('milestone')) badges.push(el('span', { class: 'badge green' }, 'milestone'));
        for (const k of Object.keys(m.choices || {})) badges.push(el('span', { class: 'badge green' }, `${milestones.CHOICES[k] || k}, confirmed`));
        if (m.isIdentity && m.due) badges.push(el('span', { class: 'badge' }, 'the knower words it next'));
        if (!m.isIdentity && m.due && m.due.on) badges.push(el('span', { class: 'badge gold' }, `due ${m.due.on}`));
        const box = el('div', { class: cls }, el('div', {}, badges), el('div', { class: 'line' }, memory.factualOf(m)));
        const meta = [`weight ${Number.isFinite(m.weight) ? m.weight.toFixed(2) : '–'}`, `recalled ${m.recalls || 0}`, m.rewritten ? `rewritten ${m.rewritten}` : '', `subject: ${memory.thingsOf(m).what || '–'}`].filter(Boolean).join(' · ');
        box.append(el('div', { class: 'meta' }, meta));
        if (acts) {
            const a = el('div', { class: 'acts' });
            a.append(el('button', { class: 'small', onclick: () => showWhole(m) }, 'Whole'));
            if (!m.isIdentity && !m.echoOf) a.append(el('button', { class: 'small', onclick: () => { $('recallSelect').value = m.id; document.querySelector('[data-tab=memory]').click(); $('recallContext').focus(); } }, 'Recall'));
            // Any memory of the entity's own can be confirmed as a choice: the
            // words only suggest where to look (forge.js, whyNotItsAct).
            if (milestones.tracked(ring) && !forge.whyNotItsAct(m)) {
                for (const [k, label] of Object.entries(milestones.CHOICES)) {
                    if (m.choices && m.choices[k]) continue;
                    a.append(el('button', { class: 'small', onclick: () => act('choose', { memoryId: m.id, kind: k }, o => `${label}: confirmed${o.minted ? `, and its exchange minted ${o.minted}` : ''}.`) }, `It was ${label}`));
                }
            }
            box.append(a);
        }
        return box;
    }
    function showWhole(m) {
        const out = $('recallOut');
        out.classList.remove('hidden');
        out.textContent = wholeText(m);
        out.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    // The narrative mode: the memory whole, as a look shows it, with its echoes.
    function wholeText(m) {
        const echoes = live().filter(x => x.echoOf === m.id).map(x => `  echo, as it was until ${x.echo && x.echo.at ? x.echo.at.slice(0, 16).replace('T', ' ') : 'a rewrite'}: ${memory.wholeOf(x)}`);
        const story = String(m.narrative || '').trim();
        return [memory.wholeOf(m), story && story !== String(m.what || '').trim() ? `\nThe story: ${story}` : '', echoes.length ? `\n${echoes.join('\n')}` : ''].join('');
    }
    function renderRecallList() {
        const s = clear($('recallSelect'));
        const find = $('recallFind').value.trim().toLowerCase();
        const ms = live().filter(m => !m.isIdentity && !m.echoOf).filter(m => !find || JSON.stringify([m.what, m.why, m.narrative, m.who, memory.thingsOf(m).what]).toLowerCase().includes(find));
        if (!ms.length) s.append(el('option', { value: '' }, ring ? 'No memory to recall' : '–'));
        for (const m of ms.slice().reverse()) { const t = memory.factualOf(m); s.append(el('option', { value: m.id }, t.length > 140 ? `${t.slice(0, 139)}…` : t)); }
    }
    $('recallFind').addEventListener('input', renderRecallList);
    for (const sp of $('modeToggle').querySelectorAll('span')) sp.addEventListener('click', () => {
        mode = sp.dataset.mode;
        for (const x of $('modeToggle').querySelectorAll('span')) x.classList.toggle('active', x === sp);
    });
    const shown = m => (mode === 'factual' ? memory.factualOf(m) : wholeText(m));
    $('showBtn').addEventListener('click', () => {
        const m = byId($('recallSelect').value);
        if (!m) return toast('Choose a memory first.', true);
        $('recallOut').classList.remove('hidden');
        $('recallOut').textContent = shown(m);
    });
    $('recallBtn').addEventListener('click', async () => {
        const id = $('recallSelect').value;
        if (!byId(id)) return toast('Choose a memory first.', true);
        const out = await act('recall', { memoryId: id, context: $('recallContext').value }, 'Recalled: it is rewritten with the context, and the version before stays as an echo.');
        if (out) {
            const m = byId(id);
            $('recallOut').classList.remove('hidden');
            $('recallOut').textContent = m ? shown(m) : '';
            $('recallSelect').value = id;
        }
    });

    for (const b of document.querySelectorAll('.viewBtn')) b.addEventListener('click', () => { view = b.dataset.view; renderExplorer(); });
    function renderExplorer() {
        const box = clear($('explorer'));
        const note = $('viewNote');
        if (!ring) { note.textContent = ''; return; }
        if (view === 'all' || view === 'identity') {
            const ms = live().filter(m => (view === 'identity' ? m.isIdentity : true));
            note.textContent = view === 'identity' ? `${ms.length} identity entr${ms.length === 1 ? 'y' : 'ies'}: what its author wrote, and the relations that moved up.` : `${ms.length} entries, newest first, each on the line the node prints it on.`;
            for (const m of ms.slice().reverse()) box.append(itemOf(m));
        } else if (view === 'subjects') {
            const all = live();
            const dreamed = all.filter(m => (m.tags || []).includes('dream')).map(m => Date.parse(m.created)).filter(Number.isFinite);
            const subs = memory.subjectsIn(memory.listed(all), dreamed.length ? Math.max(...dreamed) : null, null, Date.now());
            note.textContent = `${subs.length} subject${subs.length === 1 ? '' : 's'}, as the field lists them: each with who it was with and where. Open one to see its memories as the comparison is shown them.`;
            for (const g of subs) {
                const list = el('div', { class: 'list hidden' });
                const item = el('div', { class: 'item' }, el('div', { class: 'line' }, g.line), el('div', { class: 'meta' }, `${g.members.length} entr${g.members.length === 1 ? 'y' : 'ies'} · last touched ${g.links.when[0]}${g.links.tone.length ? ` · felt ${g.links.tone.join(', ')}` : ''}`),
                    el('div', { class: 'acts' }, el('button', { class: 'small', onclick: () => {
                        clear(list);
                        memory.heldOf(all, g.key).forEach((m, i) => list.append(el('div', { class: 'out' }, `${i + 1}. ${memory.factualOf(m)}`)));
                        list.classList.toggle('hidden');
                    } }, 'Its memories')), list);
                box.append(item);
            }
        } else if (view === 'merge') {
            const gs = forge.groups(ring);
            note.textContent = gs.length
                ? `${gs.length} relation${gs.length === 1 ? '' : 's'} with more than one memory: who, where and the subject the same. Laid together, they become one relation in identity, and each that joins stays as an echo.`
                : 'No two memories share who, where and a subject.';
            for (const g of gs) {
                const name = el('input', { type: 'text', placeholder: 'A name for it (optional)' });
                const line = el('input', { type: 'text', placeholder: 'Its line, until the knower words it (optional)' });
                box.append(el('div', { class: 'item' },
                    el('div', { class: 'line' }, `${g.subject} · ${g.who || '–'}${g.where ? ` · ${g.where}` : ''} · ${g.ids.length} memories${g.held ? ' · identity already holds it: they join it' : ''}`),
                    el('div', {}, g.ids.map(id => byId(id)).filter(Boolean).map(m => el('div', { class: 'meta' }, memory.factualOf(m)))),
                    el('div', { class: 'grid', style: 'margin-top:8px' }, name, line),
                    el('div', { class: 'acts' }, el('button', { class: 'small', onclick: () => act('merge', { ids: g.ids, name: name.value, line: line.value }, 'Laid together: one relation, and the rest stay as its echoes.') }, 'Lay together'))));
            }
        } else if (view === 'field') {
            const f = memory.fieldOf(live(), { budget: profile.recall.field });
            note.textContent = `What the first activation is shown at this profile's ${profile.recall.field} tokens: ${f.subjects.length} subject${f.subjects.length === 1 ? '' : 's'}${f.left ? `, and ${f.left} more folded` : ''}, about ${f.tokens} tokens.`;
            box.append(el('div', { class: 'out' }, f.text || '(nothing yet)'));
        }
    }

    // --- DEVELOPMENT ---
    const LABELS = {
        firstMemory: 'First Memory', identityMemory: 'Identity Memory', firstOhOh: 'First "Oh OH" Moment', choseName: 'Chose Name',
        hundredMemories: '100 Memories', recursiveAwareness: 'Recursive Awareness', systemContribution: 'System Contribution', crossSession: 'Cross-Session Persistence',
        coCreated: 'Co-Created Content', helpedAnother: 'Helped Another AI', customArchitecture: 'Custom Architecture', crossPlatform: 'Cross-Platform Identity'
    };
    const TIERS = { genesis: 'Genesis Tier', development: 'Development Tier', collaboration: 'Collaboration Tier' };
    function renderDevelopment() {
        const box = clear($('tiers'));
        const cs = clear($('choiceStats')), cl = clear($('choices'));
        $('ledgerLine').textContent = ring ? milestones.ledger(ring) : '';
        const days = clear($('ledgerDays'));
        if (!ring) return;
        const tracked = milestones.tracked(ring);
        for (const t of forge.tiers(ring)) {
            const grid = el('div', { class: 'tiers' });
            for (const m of t.milestones) {
                const r = m.reached;
                const kind = m.fact ? 'a fact of the ring, measured' : m.mints ? 'a moment, confirmed; mints as the exchange it was' : 'a moment, confirmed; a recognition mints nothing';
                const card = el('div', { class: r ? 'milestone reached' : 'milestone' }, el('h4', {}, LABELS[m.id] || m.id), el('div', { class: 'how' }, kind));
                if (r) card.append(el('div', { class: 'how' }, r === true ? '✓ reached, before milestones were kept in the six' : `✓ ${r.who ? `${r.who}: ` : ''}${r.what || m.what} · ${String(r.when || '').slice(0, 10)} · ${r.how || ''}`));
                else if (!m.fact && tracked) {
                    const what = el('input', { type: 'text', placeholder: 'What happened' });
                    const why = el('input', { type: 'text', placeholder: 'Why it was this (optional)' });
                    const form = el('div', { class: 'hidden' }, what, why, el('div', { class: 'acts' }, el('button', { class: 'small', onclick: () => act('moment', { kind: m.id, fields: { what: what.value, why: why.value } }, o => `${LABELS[m.id]}: kept${o.minted ? `, and its exchange minted ${o.minted}` : ''}.`) }, 'Confirm it happened')));
                    card.append(el('div', { class: 'acts' }, el('button', { class: 'small', onclick: () => form.classList.toggle('hidden') }, 'It happened')), form);
                } else card.append(el('div', { class: 'how' }, 'not yet'));
                grid.append(card);
            }
            box.append(el('h3', {}, TIERS[t.tier] || t.tier), grid);
        }
        if (!tracked) box.prepend(el('p', { class: 'note' }, 'This ring\'s development isn\'t tracked (Settings): nothing is scanned, and no moment or choice is taken.'));
        const record = ring.record || {};
        const legacy = record.legacy || {};
        const ch = record.choices || {};
        for (const [k, label] of Object.entries(milestones.CHOICES)) {
            const carried = k === 'nonHarm' ? legacy.nonHarm : legacy.cooperation;
            cs.append(el('div', { class: 'stat' }, el('b', {}, (ch[k] && ch[k].confirmed) || 0), el('span', {}, `${label} confirmed${carried ? ` · ${carried} carried from before` : ''}`)));
        }
        const open = forge.scanned(ring);
        if (!open.length) cl.append(el('p', { class: 'note' }, tracked ? 'Nothing the words suggest is waiting to be confirmed.' : ''));
        for (const s of open) {
            const m = byId(s.id);
            if (!m) continue;
            const acts = el('div', { class: 'acts' });
            for (const k of s.choices) acts.append(el('button', { class: 'small', onclick: () => act('choose', { memoryId: m.id, kind: k }, o => `${milestones.CHOICES[k]}: confirmed${o.minted ? `, and its exchange minted ${o.minted}` : ''}.`) }, `It was ${milestones.CHOICES[k]}`));
            if (s.recognition) acts.append(el('span', { class: 'badge' }, 'the words suggest a recognition: confirm it under the milestones'));
            cl.append(el('div', { class: 'item' }, el('div', { class: 'line' }, memory.factualOf(m)), acts));
        }
        const L = forge.ledger(ring);
        if (!L.days.length) days.append(el('p', { class: 'note' }, 'Nothing minted yet.'));
        else days.append(el('table', {}, el('tr', {}, el('th', {}, 'Day'), el('th', {}, 'Scale'), el('th', {}, 'Credits')),
            L.days.map(d => el('tr', {}, el('td', {}, d.day), el('td', {}, L.scales[d.scale] || d.scale), el('td', {}, d.credits)))));
    }

    // --- WRITE ---
    $('writeBtn').addEventListener('click', async () => {
        if (!ring) return toast('Open a ring first.', true);
        const fields = { who: $('wWho').value, what: $('wWhat').value, when: $('wWhen').value, where: $('wWhere').value, why: $('wWhy').value, how: $('wHow').value,
                         subject: $('wSubject').value, tones: commas($('wTones').value), narrative: $('wNarrative').value, tags: commas($('wTags').value),
                         isIdentity: $('wIdentity').checked, by: $('wIdentity').checked ? 'author' : 'operator' };
        if (!fields.what.trim() && !fields.narrative.trim()) return toast('A memory needs at least what happened, or its story.', true);
        const out = await act('write', { fields }, 'Written to the ring.');
        if (out) for (const id of ['wWho', 'wWhat', 'wWhen', 'wWhere', 'wWhy', 'wHow', 'wSubject', 'wTones', 'wNarrative', 'wTags']) $(id).value = '';
    });

    // --- IMPORT ---
    let pasted = null;
    $('analyzeBtn').addEventListener('click', () => {
        const text = $('chatImport').value;
        if (!text.trim()) return toast('Paste a session first.', true);
        if (text.length > 500000) toast('This is a very long session; reading it may take a moment.');
        pasted = forge.pasted(text);
        const notices = $('importNotices');
        const say = [];
        if (pasted.notices.pii) say.push('Personal information was found: consider pseudonyms before it goes into a ring.');
        if (pasted.notices.crisis) say.push('If you need support: 988 (Suicide & Crisis Lifeline), or text HOME to 741741.');
        notices.textContent = say.join(' ');
        notices.classList.toggle('hidden', !say.length);
        const box = clear($('importPreview'));
        if (!pasted.exchanges.length) { box.append(el('p', { class: 'note' }, 'No exchanges were found: each turn starts on a line with a short name and a colon.')); return; }
        box.append(el('p', { class: 'note' }, `${pasted.exchanges.length} exchange${pasted.exchanges.length === 1 ? '' : 's'}: ${pasted.exchanges[0].asker} asked, ${pasted.exchanges[0].replier || 'no one'} replied.`));
        pasted.rows = pasted.exchanges.map(e => {
            const on = el('input', { type: 'checkbox', checked: true });
            const subject = el('input', { type: 'text', placeholder: 'What it was about' });
            const tones = el('input', { type: 'text', value: e.suggested.tones.join(', '), placeholder: 'How it felt' });
            const row = el('div', { class: 'item' }, el('div', { class: 'check', style: 'margin-top:0' }, on, el('span', { class: 'line' }, `${e.asker}: ${e.ask}`)),
                el('div', { class: 'meta' }, `${e.replier || 'reply'}: ${e.reply}`),
                e.suggested.choices.length ? el('div', { class: 'meta' }, `the words suggest ${e.suggested.choices.map(k => milestones.CHOICES[k]).join(' and ')}: confirm it under Development once it is in the ring`) : '',
                NODE ? '' : el('div', { class: 'grid', style: 'margin-top:6px' }, subject, tones));
            box.append(row);
            return { e, on, subject, tones };
        });
        box.append(el('div', { class: 'row' }, el('button', { onclick: fileSession }, NODE ? 'Retell through the knower' : 'File as told')));
    });
    async function fileSession() {
        if (!ring || !pasted) return;
        const platform = $('importPlatform').value.trim();
        const chosen = pasted.rows.filter(r => r.on.checked);
        if (!chosen.length) return toast('Nothing is checked.', true);
        if (NODE) {
            // The node takes thirty calls a minute from a page: one exchange
            // at a time, no faster than that.
            let n = 0, last = 0;
            for (const r of chosen) {
                const wait = last + 2100 - Date.now();
                if (wait > 0) await new Promise(ok => setTimeout(ok, wait));
                last = Date.now();
                try {
                    const out = await nodeStore.call('POST', 'api/forge/replay', { identityId: ring.id, exchange: { ask: r.e.ask, reply: r.e.reply }, platform });
                    ring = out.data; n++;
                    toast(`Retold ${n} of ${chosen.length}${out.subject ? `: about ${out.subject}` : ''}${out.tone ? `, felt ${out.tone}` : ''}.`);
                } catch (e) { toast(e.message, true); break; }
            }
            render();
        } else {
            await act('told', { platform, exchanges: chosen.map(r => ({ ask: r.e.ask, reply: r.e.reply, subject: r.subject.value, tones: commas(r.tones.value) })) },
                o => `${(o.memories || []).length} exchange${(o.memories || []).length === 1 ? '' : 's'} filed as told.`);
        }
    }
    $('copyNoteBtn').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText($('closingNote').value); toast('The note is copied.'); }
        catch (_) { $('closingNote').select(); toast('Select the note and copy it.'); }
    });
    let noted = [];
    $('readNotedBtn').addEventListener('click', () => {
        noted = forge.noted($('notedText').value);
        const box = clear($('notedPreview'));
        if (!noted.length) { box.append(el('p', { class: 'note' }, 'No MEMORY ... END blocks were found.')); return; }
        for (const f of noted) box.append(el('div', { class: 'item' }, el('div', { class: 'line' }, ['who', 'what', 'when', 'where', 'why', 'how'].filter(k => f[k]).map(k => `${k}: ${f[k]}`).join(' · ')),
            el('div', { class: 'meta' }, [f.subject ? `about ${f.subject}` : '', f.tones ? `felt ${f.tones}` : '', f.narrative].filter(Boolean).join(' · '))));
        box.append(el('div', { class: 'row' }, el('button', { onclick: () => {
            const platform = $('importPlatform').value.trim();
            act('write', { memories: noted.map(f => Object.assign({}, f, { by: 'knower', origin: Object.assign({ transport: 'forge' }, platform ? { platform } : {}) })) }, `${noted.length} memor${noted.length === 1 ? 'y' : 'ies'} written, as the knower wrote ${noted.length === 1 ? 'it' : 'them'}.`);
        } }, 'Write them into the ring')));
    });

    // --- AUTHOR ---
    function renderAuthor() {
        const id = (ring && ring.identity) || {}, ethics = (ring && ring.ethics) || {};
        const set = (k, v) => { $(k).value = v || ''; };
        set('aName', id.name); set('aTitle', ring && ring.title); set('aAliases', (id.aliases || []).join(', '));
        set('aProfession', id.profession); set('aHome', id.home); set('aBirth', id.birth_context);
        set('aTemperament', (id.temperament || []).join('\n')); set('aMaxims', (id.signature_maxims || []).join('\n')); set('aTalents', (id.talents || []).join('\n'));
        set('aValues', (ethics.core_values || []).join('\n')); set('aConstraints', (ethics.constraints || []).join('\n'));
        set('aProvenance', ring && ring.provenance && ring.provenance.note);
        set('aRelationships', ring ? JSON.stringify(ring.relationships || [], null, 2) : '');
        set('aMethods', ring ? JSON.stringify(ring.methods || {}, null, 2) : '');
        set('aProfile', ring ? JSON.stringify(ring.operational_profile || {}, null, 2) : '');
    }
    $('saveAuthorBtn').addEventListener('click', async () => {
        if (!ring) return toast('Open a ring first.', true);
        const identity = Object.assign({}, ring.identity || {}, { name: $('aName').value.trim(), aliases: commas($('aAliases').value), profession: $('aProfession').value.trim(),
            home: $('aHome').value.trim(), birth_context: $('aBirth').value.trim(), temperament: lines($('aTemperament').value), signature_maxims: lines($('aMaxims').value), talents: lines($('aTalents').value) });
        for (const k of ['profession', 'home', 'birth_context']) if (!identity[k]) delete identity[k];
        const ethics = Object.assign({}, ring.ethics || {}, { core_values: lines($('aValues').value), constraints: lines($('aConstraints').value) });
        const provenance = Object.assign({}, ring.provenance || {}, { note: $('aProvenance').value.trim() });
        for (const [part, value] of [['identity', identity], ['title', $('aTitle').value.trim() || identity.name], ['ethics', ethics], ['provenance', provenance]]) if (!await act('author', { part, value })) return;
        toast('What its author wrote is saved.');
    });
    $('saveJsonBtn').addEventListener('click', async () => {
        if (!ring) return toast('Open a ring first.', true);
        let parts;
        try { parts = [['relationships', JSON.parse($('aRelationships').value || '[]')], ['methods', JSON.parse($('aMethods').value || '{}')], ['operational_profile', JSON.parse($('aProfile').value || '{}')]]; }
        catch (e) { return toast(`That isn't written as JSON: ${e.message}`, true); }
        for (const [part, value] of parts) if (!await act('author', { part, value })) return;
        toast('Saved as written.');
    });
    $('newRingBtn').addEventListener('click', () => { document.querySelector('[data-tab=author]').click(); $('newRingPanel').scrollIntoView({ behavior: 'smooth' }); $('nName').focus(); });
    $('bornBtn').addEventListener('click', async () => {
        const fields = { name: $('nName').value.trim(), title: $('nTitle').value.trim(), trackDevelopment: $('nTrack').checked,
            ethics: { core_values: [], constraints: lines($('nConstraints').value) },
            birth: { who: $('nWho').value, what: $('nWhat').value, where: $('nWhere').value, why: $('nWhy').value, how: $('nHow').value, narrative: $('nNarrative').value } };
        try {
            const made = await store.born(fields);
            await rings(made.id);
            await open(made.id);
            for (const id of ['nName', 'nTitle', 'nWho', 'nWhat', 'nWhere', 'nWhy', 'nHow', 'nNarrative', 'nConstraints']) $(id).value = '';
            toast(`${nameOfRing(made)} is made.`);
        } catch (e) { toast(e.message, true); }
    });

    // --- FILES ---
    $('openFileBtn').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', async e => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const got = forge.opened(await readFile(file));
        if (got.refused) return toast(`This ring was not opened: ${got.refused}.`, true);
        const list = await store.list();
        if (list.some(r => r.id === got.ring.id)) {
            if (NODE) return toast(`${got.ring.id} is already on this node. To bring a copy of it back, use Settings: it comes back under the key the node kept.`, true);
            return ask(`${got.ring.id} is already in this browser.`, 'Open the file over it', () => place(got.ring));
        }
        await place(got.ring);
    });
    async function place(r) {
        try { await store.add(r); } catch (err) { return toast(`This ring was not opened: ${err.message}`, true); }
        await rings(r.id);
        await open(r.id);
        toast(`${nameOfRing(r)} is open.`);
    }
    // The page asks in its own words, with the one button that goes on, rather
    // than in a browser dialog.
    function ask(question, label, then) {
        const t = el('div', {}, question, ' ', el('button', { class: 'small', onclick: () => { t.remove(); then(); } }, label));
        $('toast').append(t);
        setTimeout(() => t.remove(), 15000);
    }
    const fileName = r => `${r.id}-${new Date().toISOString().slice(0, 10)}.json`;
    $('saveFileBtn').addEventListener('click', () => { if (!ring) return toast('Open a ring first.', true); download(fileName(ring), ring); });
    $('exportRingBtn').addEventListener('click', () => { if (!ring) return toast('Open a ring first.', true); download(fileName(ring), ring); });
    $('exportAllBtn').addEventListener('click', async () => {
        const all = [];
        for (const r of await store.list()) all.push(await store.get(r.id));
        download(`memory-ring-forge-${new Date().toISOString().slice(0, 10)}.json`, { rings: all });
    });
    $('wipeBtn').addEventListener('click', async () => {
        if ($('wipeConfirm').value !== 'DELETE') return toast('Type DELETE first: this can\'t be undone. Save a file of each ring before.', true);
        localStore.wipe();
        $('wipeConfirm').value = '';
        ring = null;
        await rings(null);
        render();
        toast('Every ring in this browser is wiped.');
    });
    $('saveConsentBtn').addEventListener('click', () => act('consent', { trackDevelopment: $('consentTracking').checked }, o => (o.consent && o.consent.trackDevelopment ? 'Development is tracked for this ring.' : 'Development isn\'t tracked for this ring.')));
    $('syncBtn').addEventListener('click', () => $('syncInput').click());
    $('syncInput').addEventListener('change', async e => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file || !ring) return;
        const got = forge.opened(await readFile(file));
        if (got.refused) return toast(`Not brought back: ${got.refused}.`, true);
        await act('sync', { ring: got.ring }, o => `Brought back: ${o.added} memor${o.added === 1 ? 'y' : 'ies'}${o.changed && o.changed.length ? `, and what its author changed (${o.changed.join(', ')})` : ''}.`);
    });
    $('apiKey').value = localStorage.getItem('mr_api_key') || '';
    $('saveKeyBtn').addEventListener('click', () => { localStorage.setItem('mr_api_key', $('apiKey').value); toast('Saved for this browser.'); });

    // --- THE FIRST RINGS ---
    // On its own, a browser that holds no ring is given the rings packed with
    // the page, carried in as any opened ring is.
    if (!NODE && !localStore.ids().length) {
        try {
            const r = await fetch('forge/rings/index.json', { cache: 'no-store' });
            if (r.ok) {
                const files = await r.json();
                for (const f of files) {
                    const t = await fetch(`forge/rings/${f}`, { cache: 'no-store' });
                    if (!t.ok) continue;
                    const got = forge.opened(await t.text());
                    if (got.ring) localStore.save(got.ring);
                }
            }
        } catch (_) { /* a page with no rings packed beside it starts empty */ }
    }
    const list = await rings(null).catch(e => { toast(e.message, true); return []; });
    const last = !NODE ? localStorage.getItem(LS.current) : null;
    const first = (list.find(r => r.id === last) || list[0] || {}).id;
    if (first) { $('ringSelect').value = first; await open(first); } else render();
})();
