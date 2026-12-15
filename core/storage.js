const fs = require('fs').promises;
const path = require('path');
const config = require('../config');
const network = require('./network');   // a ring's address must be its key's
const memory = require('./memory');     // a whole ring, and today's shape

// --- ONE COPY, ONE WRITER ---
// While the node runs, each ring lives in one place, on every profile: every
// load returns the same ring, so a turn and a dream write into the same self.
// A ring's saves run one at a time, each writing the ring as it stands when its
// turn comes, so the file always ends at the latest. Two saves at once used to
// meet in one temp file: one failed, and now and then the file was torn, which
// reads as no ring at all on the next start. The node owns the file while it
// runs: to change a ring by hand, stop the node, or import it.
const rings = new Map();
const writes = new Map();
// A ring put in place by import replaces the copy. Whatever still held the old
// copy, a turn or a dream in flight, saves into a ring that's gone, and that
// late save writes nothing: the import stands.
const replaced = new WeakSet();

// --- A WHOLE RING ---
// What a ring must be before the node will hold it is memory.js's, and the
// node adds the one test only it can make: an address that is its key's.
const whyNotWhole = data => memory.whyNotWhole(data, network.whyNotOwn);
const cantCarry = e => `it can't be carried into today's shape (${e.message})`;
// Said once for each file and reason, however often the pages ask for the ring.
const refused = new Set();
function refuse(safeId, why) {
    const key = `${safeId}\u0000${why}`;
    if (refused.has(key)) return;
    refused.add(key);
    console.error(`\u{1F4BE} ${safeId}.json is not loaded: ${why}.`);
}

// --- MIGRATION ---
// Today's shape is memory.js's: the node and the Forge carry an older ring
// into it the same way.
const { migrate, sanitizeId } = memory;

class Storage {
    async init() {
        // Throw, do not log-and-continue. Swallowing this is what allowed a
        // fresh clone to run for the whole of a session while silently failing
        // every write. The caller decides what a storage failure means; this
        // function's job is to report it truthfully.
        await fs.mkdir(config.paths.identities, { recursive: true });
        // Prove it: mkdir can succeed on a read-only mount in some setups.
        const probe = path.join(config.paths.identities, '.writable');
        await fs.writeFile(probe, '');
        await fs.unlink(probe);
        return config.paths.identities;
    }

    async loadIdentity(id) {
        const safeId = sanitizeId(id);
        if (!rings.has(safeId)) {
            let data;
            try {
                const filePath = path.join(config.paths.identities, `${safeId}.json`);
                data = JSON.parse(await fs.readFile(filePath, 'utf8'));
            } catch (e) {
                // A ring that isn't there is null. One that is there and can't
                // be read says so, rather than passing for a ring that never was.
                if (e.code !== 'ENOENT') refuse(safeId, `it can't be read (${e.message})`);
                return null;
            }
            // A file that isn't a whole ring is not held, so it is read again
            // the next time: mend the file and the ring loads.
            const why = whyNotWhole(data);
            if (why) { refuse(safeId, why); return null; }
            // A ring's file is named for its id. A copy left in the folder
            // under another name is not a second ring.
            const own = sanitizeId(data.id);
            if (own !== safeId) { refuse(safeId, `it holds the ring ${data.id}, whose file is ${own}.json`); return null; }
            // Two first loads at once both read the disk; the first is the copy.
            if (!rings.has(safeId)) rings.set(safeId, data);
        }
        // Every path goes through the same door and then migrates: a ring made
        // by POST /api/identity, or imported, goes straight to the copy
        // without passing the disk.
        // A copy that is no longer whole is not held either: the file is read
        // again, and what it holds is the last whole ring the node wrote.
        const held = rings.get(safeId);
        const why = whyNotWhole(held);
        if (why) { rings.delete(safeId); refuse(safeId, why); return null; }
        // A ring that can't be carried into today's shape is refused like any
        // other that isn't whole, and isn't held: one such file must not take
        // the others down with it.
        try { return migrate(held); }
        catch (e) { rings.delete(safeId); refuse(safeId, cantCarry(e)); return null; }
    }

    // Why a ring would be refused at the import door, or null when it is
    // whole: its shape, and then whether it carries into today's shape, tried
    // on a copy, so nothing is changed in a ring the node was handed.
    whyNotWhole(data) {
        const why = whyNotWhole(data);
        if (why) return why;
        try { migrate(JSON.parse(JSON.stringify(data))); } catch (e) { return cantCarry(e); }
        return null;
    }

    async saveIdentity(id, data) {
        const safeId = sanitizeId(id);
        if (replaced.has(data)) {
            console.warn(`\u{1F4BE} ${safeId}: a late save from the ring an import replaced writes nothing; the import stands.`);
            return false;
        }
        // The node never writes a ring it would not load. The file keeps the
        // last whole ring, and the copy that isn't whole is let go, so the
        // next load reads the file.
        const why = whyNotWhole(data);
        if (why) {
            if (rings.get(safeId) === data) rings.delete(safeId);
            console.error(`\u{1F4BE} ${safeId}.json is not saved: ${why}.`);
            return false;
        }
        const held = rings.get(safeId);
        if (held && held !== data) replaced.add(held);
        rings.set(safeId, data);

        const filePath = path.join(config.paths.identities, `${safeId}.json`);
        const write = async () => {
            // If an intervening failure evicted this ring from memory, skip writing undefined.
            const snap = rings.get(safeId);
            if (!snap) return false;
            // Atomic write: write to temp, then rename
            const tempPath = `${filePath}.tmp`;
            await fs.writeFile(tempPath, JSON.stringify(snap, null, 2));
            await fs.rename(tempPath, filePath);
            return true;
        };
        // After the ring's last save, whether it landed or failed.
        const done = (writes.get(safeId) || Promise.resolve()).then(write, write);
        writes.set(safeId, done);
        return done;
    }

    // The rings in the folder, by id. A ring's file is named for its id, so
    // a file whose name isn't an id as it stands is not a ring's file: it is
    // named in the log and left alone. The name is not trimmed into an id,
    // which would read some other ring's file in its place.
    async listIdentityFiles() {
        try {
            const files = await fs.readdir(config.paths.identities);
            return files.filter(f => f.endsWith('.json')).map(f => f.slice(0, -'.json'.length)).filter(name => {
                if (name && sanitizeId(name) === name) return true;
                refuse(name, "its name isn't a ring's id (letters, numbers, hyphens and underscores, fifty at most)");
                return false;
            });
        } catch (e) {
            return [];
        }
    }
}

module.exports = new Storage();
