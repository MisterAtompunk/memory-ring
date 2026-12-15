// forge-loader.js - The node's own files, run in the Forge's page.
//
// The Forge does to a ring what the node does: it weighs, keys, prints,
// recalls and relates a memory by memory.js, keeps the record by
// milestones.js, and does what it does by hand by forge.js, with
// grounding.js, whose stem memory.js reads words by. Those four files are
// written for the node; here they are run as they are, each given the
// `require` it asks for: '../config' is the profile's values, served by the
// node at forge/profile.json, or packed beside the page when it runs on its
// own. Nothing is copied into the page, so there is nothing here to drift.
(function () {
    const FILES = ['grounding.js', 'milestones.js', 'memory.js', 'forge.js'];
    const get = async (url, as) => {
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new Error(`${url} answered ${r.status}`);
        return as === 'json' ? r.json() : r.text();
    };
    async function load(base = 'forge/') {
        const profile = await get(`${base}profile.json`, 'json');
        const sources = {};
        await Promise.all(FILES.map(async f => { sources[f] = await get(`${base}core/${f}`); }));
        const loaded = {};
        const resolve = name => {
            if (name === '../config') return profile;
            const file = `${String(name).replace(/^\.\//, '').replace(/\.js$/, '')}.js`;
            if (loaded[file]) return loaded[file].exports;
            if (!(file in sources)) throw new Error(`the Forge runs four of the node's files, and ${name} isn't one`);
            const module = { exports: {} };
            loaded[file] = module;
            // eslint-disable-next-line no-new-func
            new Function('module', 'exports', 'require', `${sources[file]}\n//# sourceURL=${base}core/${file}`)(module, module.exports, resolve);
            return module.exports;
        };
        return {
            profile,
            memory: resolve('./memory'),
            milestones: resolve('./milestones'),
            forge: resolve('./forge'),
            files: FILES.slice()
        };
    }
    window.ForgeLoader = { load, FILES };
})();
