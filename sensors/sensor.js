/**
 * sensor.js - Memory Ring Remote Eye
 * Runs on Pi Zero W with Pi Camera Module.
 * Captures frames and sends them to the Memory Ring server for processing.
 * 
 * The Pi is the eye. The server is the brain.
 * 
 * SETUP:
 *   1. Node.js 22 on the Pi. A Pi Zero W is ARMv6: NodeSource doesn't build
 *      for it, and the unofficial ARMv6 builds end at Node 22. The README's
 *      remote eye section shows the install.
 *   2. Copy this file and .env to the Pi, into a folder of their own (and
 *      gait.js, if the eye rides on something that walks)
 *   3. In that folder:  npm install dotenv
 *   4. Test camera:  rpicam-still -o test.jpg   (libcamera-still on an older Pi OS)
 *   5. Run:  node sensor.js
 * 
 * .env format (sensor-env-template.txt is this file, ready to copy):
 *   SERVER_URL=http://192.168.1.100:3141
 *   IDENTITY_ID=mr-your-identity-id
 *   # What this eye is, and where it is. Each eye needs its own line name.
 *   # Eyes at the same place confirm each other.
 *   SENSOR_LINE=pi
 *   SENSOR_WHERE=den
 *   CAPTURE_INTERVAL=30000
 *   RESOLUTION_WIDTH=640
 *   RESOLUTION_HEIGHT=480
 *   # The node's key, when the node has one set.
 *   # MR_API_KEY=your-secret-key-here
 *
 * THE FROG'S EYE. Like the retina, this eye tells the node events, not
 * scenes. The pixels decide when to look, and the model only names what's
 * there: the probe's delta says whether the view changed, the view's stillness
 * carries a weight on the function, and when the view has held still and
 * differs from what the eye last looked at, it looks once. Whatever the model
 * says is the report, labeled lines or the description itself. Every post
 * names the line. A heartbeat says the line is open while nothing changes, and
 * stopping the sensor says it closed.
 *
 * THE SECOND CLOCK. The eye tells time against two things: its view, by
 * stillness, and the node, by its heartbeat. A change the eye saw begin is
 * looked at as soon as it holds, and so is a motion when it comes to rest.
 * Everything else waits for the heartbeat: a view that won't hold still, a
 * view that has crept away from the eye's last look with no change the eye
 * could time, a look that failed, and a probe that has gone blind. Beyond one
 * look when a change it saw begin holds, and one when a motion comes to rest,
 * nothing the model or the room does can make the eye look more than once a
 * heartbeat.
 *
 * THE MOMENT. A change the eye saw begin is one that began from rest: the view
 * had held still, and then a probe differed. The first look at it carries the
 * moment it began. While the view keeps moving, the looks that follow are on
 * the heartbeat, and the look at where it comes to rest is a look at a drift:
 * they tell the node what is there and have no moment of their own. Neither
 * has motion already under way when the eye first sees it: on waking, while
 * the filter is still learning the room, or when the probe comes back from
 * blindness.
 *
 * A LOOK THAT FAILS ISN'T A LOOK. When the picture call fails, the model
 * answers with nothing, or the camera gives no picture, the eye hasn't seen
 * the view, so it forgets it looked. It rests a heartbeat and tries once more,
 * for as long as the view differs from its last look that worked. What the
 * look was taken for goes back as it was, with the moment it began, unless a
 * change the eye saw begin meanwhile takes its place.
 *
 * WAITING. While the eye has something to look at and hasn't seen it, every
 * post says how long it has waited, and the node shows that on its line: from
 * the moment it wakes until its first look, while its view differs from its
 * last look, and while a look is out. The wait is the eye's own, whatever it
 * has in hand: it begins at the first probe that differs from the eye's last
 * look, however many changes follow, and it ends when a look shows the eye
 * its view or the view settles back to that look. A room that moves without
 * leaving what the eye last looked at is no wait. The eye tells the node at
 * once when a wait begins and when it ends. An eye whose looks fail still
 * sends its heartbeat, blind or not, so its line reads open and waiting, not
 * quiet.
 *
 * Every post also carries what the line HOLDS now, and the node mirrors it, so
 * a restart at either end or a lost post heals on the next post. Arrived and
 * left ride along, for timing.
 *
 * THE HANDSHAKE. The node answers each post with the line as it now holds it.
 * After a look that carried news, the eye checks that answer against what it
 * holds and confirms. The node mints for a confirmed look at a change the eye
 * saw begin, on a line it was already holding open. A heartbeat keeps the
 * line open and mints nothing. Neither does the first look on waking, a look
 * on the heartbeat, or a look taken because the view drifted: each tells the
 * node what's there, but none has a moment of its own.
 *
 * THE WAY DOWN. The node's answer is also the one wire it has to this eye,
 * and three things can ride on it. What the entity said, to an eye that told
 * it what it spoke to: this eye has no page, so it prints it. A question for
 * this eye: it takes one picture, asks the node's vision call about the
 * subject, and posts the measurement, naming the question it answers. That is
 * this eye's focus. And whether a turn is out: while one is, the eye posts
 * every cycle, so what comes of the turn isn't a heartbeat late.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Efference copy. Optional: a fixed camera has no body and no self-motion.
// The .env is read first, so every setting below can come from it.
require('dotenv').config({ quiet: true });   // quiet: dotenv 17 and later announce what they load

let gait = null;
try {
    if (process.env.GAIT_ENABLED === 'true') {
        const { Gait } = require('./gait');
        gait = new Gait({
            cycleMs:   parseInt(process.env.GAIT_CYCLE_MS) || 1200,
            strideM:   parseFloat(process.env.GAIT_STRIDE_M) || 0.06,
            yawPerCyc: parseFloat(process.env.GAIT_YAW_PER_CYCLE) || 0.35
        });
    }
} catch (e) { /* no gait module: behave as a fixed eye */ }

// --- CONFIGURATION ---
const CONFIG = {
    serverUrl:   process.env.SERVER_URL || 'http://127.0.0.1:3141',
    identityId:  process.env.IDENTITY_ID || '',
    // The line: what this eye is and where it is. An eye that doesn't say
    // where it is stands at a place of its own, so it never confirms another.
    line:        process.env.SENSOR_LINE || 'pi',
    where:       process.env.SENSOR_WHERE || process.env.SENSOR_LINE || 'pi',
    interval:    parseInt(process.env.CAPTURE_INTERVAL) || 30000,
    width:       parseInt(process.env.RESOLUTION_WIDTH) || 640,
    height:      parseInt(process.env.RESOLUTION_HEIGHT) || 480,
    tmpPath:     '/tmp/sensor_frame.jpg',
    quality:     60, // JPEG quality (lower = smaller payload)

    // Change detection. Without it this sensor is a metronome: it looks on a
    // timer regardless of whether anything happened, and pays for a vision
    // call every cycle. A channel that fires on a timer coincides with
    // everything, so the node counts none of its looks as evidence.
    deltaEnabled:   process.env.DELTA_ENABLED !== 'false',
    deltaPixel:     parseInt(process.env.DELTA_PIXEL)     || 35,
    deltaGrid:      parseInt(process.env.DELTA_GRID)      || 32,

    // ADAPTIVE THRESHOLD, not a fixed ratio.
    // retina.js uses 0.15, which is right for a FACE AT WEBCAM DISTANCE. A
    // person crossing a room at 64x48 occupies ~5% of frame, so a fixed 0.15
    // misses them entirely — measured. But the separation is clean: sensor
    // noise produced 0.0% and a walking figure 2.0-4.5% in the same scene.
    // So don't guess a constant that depends on lens, distance and lighting.
    // Learn the noise floor and fire at a multiple of it. Self-calibrating,
    // and it survives being moved to a different room.
    deltaFactor:    parseFloat(process.env.DELTA_FACTOR)  || 4.0,
    deltaFloorMin:  parseFloat(process.env.DELTA_FLOOR_MIN) || 0.01,
    deltaCeiling:   parseFloat(process.env.DELTA_CEILING) || 0.25,
    calibrateFrames: parseInt(process.env.CALIBRATE_FRAMES) || 8,

    // Detection runs on a tiny RAW capture, never on the JPEG. JPEG is a
    // compressed stream: one pixel of sensor noise reorganises the whole byte
    // sequence, so differencing two JPEGs of the same still room measured ~30%
    // change. Only decoded pixels can be compared. Mirrors retina.js, which
    // detects on a low-res canvas.
    probeWidth:     parseInt(process.env.PROBE_WIDTH)     || 64,
    probeHeight:    parseInt(process.env.PROBE_HEIGHT)    || 48,
    probePath:      '/tmp/sensor_probe.rgb'
};

// The node's key goes with every request, when the node has one set.
const HEADERS = Object.assign({ 'Content-Type': 'application/json' },
    process.env.MR_API_KEY ? { 'x-api-key': process.env.MR_API_KEY } : {});

if (require.main === module && !CONFIG.identityId) {
    console.error('❌ IDENTITY_ID not set in .env — sensor cannot operate without a target identity.');
    process.exit(1);
}

// --- THE CAMERA TOOL ---
// Raspberry Pi OS renamed libcamera-still to rpicam-still, and a Pi on a newer
// OS may carry only the new name. The eye takes whichever this Pi has, once,
// when it starts, and says which. With neither, it still tries rpicam-still,
// and the frame falls back to raspistill, as on the oldest Pi OS.
const STILL = ['rpicam-still', 'libcamera-still'].find(tool => {
    try { execSync(`command -v ${tool}`, { stdio: 'pipe' }); return true; } catch (_) { return false; }
});
const CAMERA = STILL || 'rpicam-still';

if (require.main === module) {
    console.log(`👁️ Memory Ring Sensor v1.0`);
    console.log(`🧠 Target: ${CONFIG.serverUrl}`);
    console.log(`🎯 Identity: ${CONFIG.identityId}`);
    console.log(`📍 Line: ${CONFIG.line} at ${CONFIG.where}`);
    console.log(`📷 Camera: ${STILL || 'neither rpicam-still nor libcamera-still was found'}`);
    console.log(`📷 Resolution: ${CONFIG.width}x${CONFIG.height}`);
    console.log(`⏱️  Interval: ${CONFIG.interval / 1000}s`);
    console.log('');
}

// --- CAPTURE ---
function captureFrame() {
    try {
        // rpicam-still, or libcamera-still on an older Pi OS (THE CAMERA TOOL, above)
        execSync(
            `${CAMERA} -o ${CONFIG.tmpPath} --width ${CONFIG.width} --height ${CONFIG.height} ` +
            `--quality ${CONFIG.quality} --nopreview --immediate -t 200`,
            { stdio: 'pipe', timeout: 10000 }
        );
        const buffer = fs.readFileSync(CONFIG.tmpPath);
        return `data:image/jpeg;base64,${buffer.toString('base64')}`;
    } catch (err) {
        // Fallback: try legacy raspistill
        try {
            execSync(
                `raspistill -o ${CONFIG.tmpPath} -w ${CONFIG.width} -h ${CONFIG.height} ` +
                `-q ${CONFIG.quality} -t 1 -n`,
                { stdio: 'pipe', timeout: 10000 }
            );
            const buffer = fs.readFileSync(CONFIG.tmpPath);
            return `data:image/jpeg;base64,${buffer.toString('base64')}`;
        } catch (err2) {
            console.error('📷 Capture failed:', err2.message);
            return null;
        }
    }
}

// --- LOW-RES RAW PROBE ---
// 64x48 RGB = 9216 bytes. Cheap on a Pi Zero, and it is actual pixels.
function captureProbe() {
    try {
        execSync(
            `${CAMERA} -o ${CONFIG.probePath} --width ${CONFIG.probeWidth} ` +
            `--height ${CONFIG.probeHeight} --encoding rgb --nopreview --immediate -t 100`,
            { stdio: 'pipe', timeout: 8000 }
        );
        return fs.readFileSync(CONFIG.probePath);
    } catch (err) {
        return null;   // the eye can't tell whether the view changed: it looks on its heartbeat instead
    }
}

// --- DELTA FILTER ---
let lastGrid = null;

// Coarse-grain raw RGB into an NxN luminance grid. Averaging over cells is what
// makes this robust to per-pixel sensor noise while still catching a body
// walking into frame.
function toGrid(rgb, w, h, n) {
    const grid = new Array(n * n).fill(0);
    const counts = new Array(n * n).fill(0);
    for (let y = 0; y < h; y++) {
        const gy = Math.min(n - 1, Math.floor(y * n / h));
        for (let x = 0; x < w; x++) {
            const gx = Math.min(n - 1, Math.floor(x * n / w));
            const i = (y * w + x) * 3;
            if (i + 2 >= rgb.length) continue;
            // Rec.601 luma. retina.js samples the R channel only; luma is
            // strictly better and costs two multiplies.
            const lum = 0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2];
            const c = gy * n + gx;
            grid[c] += lum; counts[c]++;
        }
    }
    for (let i = 0; i < grid.length; i++) if (counts[i]) grid[i] /= counts[i];
    return grid;
}

// Rolling window of recent deltas. The floor is a LOW PERCENTILE of it, so a
// few genuine events do not drag the threshold up and blind the sensor.
let history = [];

function noiseFloor() {
    if (history.length < 3) return CONFIG.deltaFloorMin;
    const s = [...history].sort((a, b) => a - b);
    const p25 = s[Math.floor(s.length * 0.25)];
    return Math.max(p25, CONFIG.deltaFloorMin / CONFIG.deltaFactor);
}

function detectChange(rgb) {
    if (!CONFIG.deltaEnabled) return { fire: true, reason: 'filter disabled' };
    if (!rgb) return { fire: false, reason: 'probe failed' };
    const grid = toGrid(rgb, CONFIG.probeWidth, CONFIG.probeHeight, CONFIG.deltaGrid);
    if (lastGrid === null) { lastGrid = grid; return { fire: true, reason: 'first frame' }; }

    let moved = 0;
    for (let i = 0; i < grid.length; i++) {
        if (Math.abs(grid[i] - lastGrid[i]) > CONFIG.deltaPixel) moved++;
    }
    const ratio = moved / grid.length;
    lastGrid = grid;

    history.push(ratio);
    if (history.length > 60) history.shift();

    // Bootstrap: learn what "nothing happening" looks like before judging.
    if (history.length <= CONFIG.calibrateFrames) {
        return { fire: false, reason: 'calibrating', ratio };
    }

    const floor = noiseFloor();
    let threshold = Math.min(
        Math.max(floor * CONFIG.deltaFactor, CONFIG.deltaFloorMin),
        CONFIG.deltaCeiling
    );

    // --- REAFFERENCE CANCELLATION ---
    // Raise the bar by exactly as much displacement the body's own command
    // predicts. This is subtraction of a PREDICTION, not a tolerance window:
    // it does not widen the acceptance region, it moves it.
    // The prediction is available before the camera sees the consequence,
    // which is the whole reason a commanded copy beats an accelerometer.
    const self = gait ? gait.selfMotion() : null;
    if (self && self.moving) threshold += self.expectedFieldShift;

    if (ratio > threshold) return { fire: true, reason: 'change', ratio, threshold, self };
    if (self && self.moving && ratio > (threshold - self.expectedFieldShift)) {
        // Would have fired if the body were still. Mark it — do not silently
        // discard. A suppressed observation and an absent one are different
        // conditions, and only one of them is worth investigating later.
        return { fire: false, reason: 'reafferent', ratio, threshold, self };
    }
    return { fire: false, reason: 'static', ratio, threshold };
}

// --- THE FUNCTION ---
// One weight per item, at every scale. The same text sits in every home that
// holds a scale: retina.js, cochlea.js, sensoryBus.js, memory.js,
// milestones.js, network.js, faculties.js and this file. Change one and
// change them all.
function weigh(w, ticks, used, p) {
    const was = w;
    w = w * Math.pow(p.decay, ticks) + used * p.gain;
    return { w, below: w < p.floor, crossed: was < p.ceiling && w >= p.ceiling };
}

// The eye's scale. These are the starting values; the node's own, from its
// config.js, replace them when the sensor starts.
let EYE = { decay: 0.5, gain: 1, ceiling: 1.5, heartbeatMs: 60000 };
async function eyeValues() {
    try {
        const res = await fetch(`${CONFIG.serverUrl}/api/config/vision`, { headers: HEADERS });
        const { eye } = await res.json();
        if (eye && typeof eye === 'object') EYE = Object.assign({}, EYE, eye);
    } catch (_) { /* the starting values stand */ }
}
// The heartbeat this eye declares is one it can keep: it posts once a cycle at most.
const heartbeatMs = () => Math.max(EYE.heartbeatMs, CONFIG.interval);

// What the model said, as fields: under their own names or the prompt's labels
// ([presence], [activity], [context], and [why], once [stakes]) when it gives
// labeled lines, and otherwise the description itself, as what is happening.
// The eye asks for nothing it doesn't keep. One frame can say who, what, where
// and why. It can't say what changed: that takes two looks, and attend() tells
// it. A field said as "none" is absent. Values are trimmed and lower-cased,
// their spacing collapsed, and the quotes, asterisks and closing full stops a
// model wraps them in taken off.
function fieldsOf(digest) {
    const ALIAS = { who: 'who', presence: 'who', what: 'what', activity: 'what', where: 'where', context: 'where', why: 'why', stakes: 'why' };
    const NONE = /^(none|no one|nobody|nothing|n\/a|unknown|empty|not visible)$/;
    const tidy = v => String(v).trim().toLowerCase().replace(/\s+/g, ' ').replace(/^["']|["'.]+$/g, '').trim();
    const out = {};
    let labeled = false;
    for (const row of String(digest || '').split(/\r?\n/)) {
        const m = row.replace(/\*+/g, '').match(/^\s*-?\s*\[?\s*([a-z]+)\s*\]?\s*:\s*(.+)$/i);
        if (!m) continue;
        const field = ALIAS[m[1].toLowerCase()];
        if (!field) continue;
        labeled = true;
        const value = tidy(m[2]);
        if (!out[field] && value && !NONE.test(value)) out[field] = value;
    }
    if (!labeled) {
        const said = tidy(digest || '');
        if (said && !NONE.test(said)) out.what = said;
    }
    return out;
}

// --- WHEN TO LOOK ---
// From the pixels alone. A probe with no change adds the gain to the view's
// stillness, and every probe ticks it. Stillness never passes its ceiling, so
// the view is at rest once it has held for two probes running, however long
// it was still before. A probe taken while the filter is still learning the
// room is not stillness: the eye can't yet tell. The model is never asked
// here. With the filter turned off, every cycle looks.
//
// What the eye has in hand to look at is one of four things:
//   - its first frame on waking;
//   - a change it saw begin: the view was at rest, and a probe differed. When
//     is when that probe was. It is kept while the view keeps moving, and
//     dropped if the view settles back to the last look;
//   - a motion with no moment: one a look has already told of, or one already
//     under way when the eye first saw it;
//   - a drift: the view is at rest and differs from the last look, and the eye
//     saw no change begin.
//
// A first frame, a change or a motion is looked at as soon as the view is at
// rest. Everything else is looked at on the second clock, the heartbeat: a
// first frame or a change still moving, once the eye has waited a whole
// heartbeat; a motion still moving, or a drift, a whole heartbeat after the
// eye last saw its view; and after a look that failed, nothing for a whole
// heartbeat.
//
// The wait is the eye's own, apart from what is in hand: it begins at the
// first probe that differs from the last look, and whatever comes into hand
// meanwhile is waited for from there.
//
// Two eyes at one place see a change begin at the same moment, each to within
// its own sample, however long it goes on. Only the first look at a change
// carries that moment. A view still moving when the eye looks stays in hand as
// a motion: the looks that follow have no moment.
//
// While a look is out (`busy`) the eye goes on probing, so a change that
// begins then keeps its moment. It only waits its turn to be looked at.
let still = 0;
let lookedGrid = null;
let episode = null;      // what the eye has in hand to look at: why, when it began, and whether a look has told of it
let waitSince = null;    // since when the eye has waited to look: the first probe that differed from its last look. Null when it has seen what is there
let out = null;          // what the look that is out was taken for, and the wait it took with it, until its picture call answers
let failedAt = 0;        // when a look last failed; 0 once one has worked
let seenAt = 0;          // when the eye last saw its view: the picture of its last look that worked
let toldSince = null;    // the wait the eye's last post told the node of: since when. Null when it said nothing of waiting
function differs(a, b) {
    if (!b) return true;
    if (!a) return false;
    let moved = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > CONFIG.deltaPixel) moved++;
    const threshold = Math.min(Math.max(noiseFloor() * CONFIG.deltaFactor, CONFIG.deltaFloorMin), CONFIG.deltaCeiling);
    return moved / a.length > threshold;
}
function decide(rgb, busy = false) {
    const change = detectChange(rgb);
    if (!CONFIG.deltaEnabled) return { look: !busy, change, episode: { reason: 'filter disabled', at: Date.now() } };
    // A failed probe says nothing about the view: stillness and what is in
    // hand stay as they were.
    if (!rgb) return { look: false, change };
    const now = Date.now();
    const rested = still >= EYE.ceiling;            // at rest until this probe
    let e = episode;
    if (change.fire && change.reason !== 'first frame') {
        // From rest: a change the eye saw begin. It takes the place of
        // whatever was in hand, but a first look still to come.
        if (rested && (!e || e.reason !== 'first frame')) e = { reason: 'change', at: now };
        // Already moving, with nothing of its own in hand: a motion.
        else if (!e || e.reason === 'drift') e = { reason: 'change', at: now, told: true };
    }
    const unchanged = !change.fire && change.reason !== 'calibrating';
    still = Math.min(weigh(still, 1, unchanged ? 1 : 0, EYE).w, EYE.ceiling);
    const settled = still >= EYE.ceiling;
    const differsNow = differs(lastGrid, lookedGrid);
    // At rest, and back to what the eye last looked at: nothing to look at,
    // and nothing to wait for.
    if (settled && !differsNow) { episode = null; waitSince = null; return { look: false, change }; }
    episode = e;
    // Moving, and at this probe the same as the last look: nothing new to see yet.
    if (!differsNow) return { look: false, change };
    // The wait begins at the first probe that differs from the last look.
    if (waitSince === null) waitSince = now;
    if (!e) e = episode = { reason: 'drift', at: now };
    const drift = e.reason === 'drift';
    const fresh = !drift && !e.told;                // a first frame, or a change no look has told of
    const held = settled && !drift;
    const due = now - Math.max(fresh ? waitSince : 0, seenAt) >= heartbeatMs();
    if (!held && !due) return { look: false, change };
    // A look that failed rests a heartbeat before the eye tries again.
    if (failedAt && now - failedAt < heartbeatMs()) return { look: false, change };
    if (busy) return { look: false, change };
    // The look takes what is in hand and the wait with it: until it lands,
    // nothing differs from the view it marked.
    lookedGrid = lastGrid;
    const took = { episode: e, since: waitSince };
    waitSince = null;
    const began = fresh ? e : { reason: settled ? 'drift' : 'heartbeat', at: now };
    episode = settled ? null : { reason: 'change', at: e.at, told: true };
    // `episode` is what the look goes out as; `took` is what it was taken for, should it fail.
    return { look: true, change, episode: began, took };
}

// A look that failed isn't a look, so the eye forgets it looked. The view it
// had marked goes back to its last look that worked (`before`), and the eye
// rests a heartbeat before it tries again. What the look was taken for
// (`took`) goes back as it was, with the moment it began: a first look is
// still to come, and a change no look has told of is still a change the eye
// saw begin. Only a change the eye saw begin while the look was out keeps its
// place. The wait goes back as it was too: it does not start again at a look
// that failed. A look that took nothing with it leaves the eye with a room it
// has not seen: a drift.
function forget(took, before) {
    lookedGrid = before;
    failedAt = Date.now();
    waitSince = took.since;
    const e = episode, was = took.episode;
    if (!was) { if (!e) episode = { reason: 'drift', at: failedAt }; return; }
    if (was.reason !== 'first frame' && e && e.reason === 'change' && !e.told && e.at > was.at) return;
    episode = was;
}

// Since when the eye has had something to look at and hasn't seen it: the
// wait the look that is out took with it, or else the eye's own. It is never
// from before the eye last saw its view. Null when the eye has seen what is
// there.
function unseenSince() {
    const since = out ? out.since : waitSince;
    return since === null ? null : Math.max(since, seenAt);
}
const waits = () => unseenSince() !== null;

// A look's report against what the line held: what's new arrived, and what's
// gone left.
const held = new Set();   // what the line holds now: field + value, from the last look
function attend(sample) {
    const out = [];
    const now = new Set();
    for (const field of ['who', 'what', 'where', 'why']) {
        if (sample && sample[field]) now.add(`${field}\u0000${sample[field]}`);
    }
    for (const key of [...held]) {
        if (now.has(key)) continue;
        const [field, value] = key.split('\u0000');
        out.push({ field, value, crossing: 'left' });
        held.delete(key);
    }
    for (const key of now) {
        if (held.has(key)) continue;
        const [field, value] = key.split('\u0000');
        out.push({ field, value, crossing: 'arrived' });
        held.add(key);
    }
    return out;
}

// What the line holds now, as the node keeps it: field and value.
function holding() {
    return [...held].map(key => { const [field, value] = key.split('\u0000'); return { field, value }; });
}

// Does the node's answer hold what this eye holds? The answer carries the line
// as the node now keeps it.
function agrees(reply) {
    const report = reply && reply.line && reply.line.report;
    if (!report) return false;
    const theirs = new Set();
    for (const [field, values] of Object.entries(report.fields || {})) {
        for (const value of values) theirs.add(`${field}\u0000${value}`);
    }
    return theirs.size === held.size && [...held].every(key => theirs.has(key));
}

// --- TRANSMIT ---
// Every post names the line and carries what the line holds. The node mirrors
// it on the bus and answers with the line as it holds it. A post that didn't
// arrive isn't the last post, so the next cycle sends the heartbeat again.
// `limitMs` is how long the post may take, when it mustn't hold anything up.
// What the answer carries down for this line is heard here, on every post.
let lastPostAt = 0;
let seq = 0;   // each post's number: the node echoes it, and a confirmation names it
async function post(body, limitMs) {
    // An eye with something to look at that it hasn't seen says how long it
    // has waited, so the node can tell what the line holds is behind.
    const since = unseenSince();
    const res = await fetch(`${CONFIG.serverUrl}/api/sensory/${CONFIG.identityId}`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify(Object.assign({
            line: CONFIG.line, sense: 'vision', where: CONFIG.where, how: 'measured',
            heartbeatMs: heartbeatMs(), sampleMs: CONFIG.interval, seq: ++seq, holds: holding()
        }, since === null ? {} : { waiting: Math.max(0, Date.now() - since) }, body)),
        ...(limitMs && typeof AbortSignal !== 'undefined' ? { signal: AbortSignal.timeout(limitMs) } : {})
    });
    if (!res.ok) throw new Error(`Sensory endpoint returned ${res.status}`);
    lastPostAt = Date.now();
    toldSince = body.state !== 'closed' ? since : null;
    const reply = await res.json();
    if (body.state !== 'closed') hear(reply);
    return reply;
}

// --- THE WAY DOWN ---
// What the node's answer carries for this line. Whether a turn is out: the
// eye stays close while one is. What the entity said: printed here. A
// question: answered below, and the post that brought it isn't held up.
let expecting = false;   // is a turn out at the node? Its last answer said. While one is, the eye posts every cycle
function hear(reply) {
    if (!reply || typeof reply !== 'object') return;
    expecting = reply.thinking === true;
    for (const s of Array.isArray(reply.said) ? reply.said : []) {
        const text = s && typeof s.text === 'string' ? s.text.trim() : '';
        if (text) console.log(`🗣️ ${new Date().toLocaleTimeString()} — ${text}`);
    }
    const ask = reply.ask;
    if (ask && typeof ask === 'object' && ask.id && typeof ask.subject === 'string' && ask.subject.trim()) {
        answer({ id: ask.id, subject: ask.subject.trim() }).catch(err => console.error(`🔴 The question went unanswered: ${err.message}`));
    }
}

// A question from the node: one picture, and the node's vision call on its
// subject. One word is a subject, sent as a field of its own, so the node asks
// its fixed query for it; anything longer is asked as it is. The measurement
// names the question it answers. No picture, a call that fails or a model
// that says nothing is an answer of nothing, and the node reads it as that.
async function answer(ask) {
    console.log(`🎯 ${new Date().toLocaleTimeString()} — the node asks: ${ask.subject}`);
    const shot = Date.now();     // when this picture was taken
    const image = captureFrame();
    let result = '';
    let seenBy = null;      // which entry on the node's sight line looked
    if (image) {
        try {
            const res = await fetch(`${CONFIG.serverUrl}/api/vision`, {
                method: 'POST',
                headers: HEADERS,
                body: JSON.stringify({
                    image,
                    look: 'foveal',
                    query: ask.subject,
                    ...(/^[a-z]+$/i.test(ask.subject) ? { subject: ask.subject } : {})
                })
            });
            if (!res.ok) throw new Error(`Vision endpoint returned ${res.status}`);
            const got = await res.json();
            result = String(got.digest || '');
            seenBy = got.seenBy || null;
        } catch (err) {
            console.error(`🔴 The focus failed: ${err.message}`);
        }
    }
    await post({ state: 'open', kind: 'measurement', query: ask.subject, result, why: ask.subject,
                 answers: ask.id, ago: Date.now() - shot, ...(seenBy ? { seenBy } : {}) });
    console.log(result.trim() ? `✨ Measured: ${result.trim().substring(0, 60)}` : '👁️ The focus brought nothing back.');
}

// The heartbeat: the line is open, and this is what it holds. It goes out
// before it is late: by the next cycle it would be. It also goes out at once
// when what the node was last told about waiting is no longer so: a wait has
// begun, one has ended with nothing to report, or it is counted from another
// moment. And it goes out every cycle while a turn is out at the node.
async function beat() {
    const late = Date.now() - lastPostAt > heartbeatMs() - CONFIG.interval;
    if (!late && !expecting && unseenSince() === toldSince) return;
    try { await post({ state: 'open' }); } catch (err) { console.error(`🔴 Heartbeat failed: ${err.message}`); }
}

// One look: the node's vision call says what's there, and the eye posts when
// something arrived or left. The node answers with the line as it holds it,
// and when that is what the eye holds, the eye confirms. A picture call that
// fails, or a model that answers with nothing, is no look at all: the line
// keeps what it held, and this returns false, so the eye's own loop knows it
// hasn't looked. `began` is what the look goes out as: its trigger, and when.
async function sendToServer(imageBase64, began = { reason: 'change', at: Date.now() }) {
    let answered = false;   // has the node's picture call answered?
    const shot = Date.now();   // when this look's picture was taken
    try {
        const visionRes = await fetch(`${CONFIG.serverUrl}/api/vision`, {
            method: 'POST',
            headers: HEADERS,
            body: JSON.stringify({
                image: imageBase64,
                look: 'peripheral'
            })
        });

        if (!visionRes.ok) throw new Error(`Vision endpoint returned ${visionRes.status}`);
        const { digest, seenBy } = await visionRes.json();
        // A model that answers with nothing has shown the eye nothing.
        if (!String(digest || '').trim()) throw new Error('the model said nothing');
        answered = true;
        // The model said what is there: the eye has seen its view, as it was
        // when the picture was taken.
        seenAt = shot;
        out = null;

        const events = attend(fieldsOf(digest));
        if (!events.length) {
            await beat();
            return null;
        }
        const reply = await post({
            // When is when the change began, so two eyes that saw the same
            // change at one place can be matched by when they saw it. The
            // trigger is what called for the look. Only a change the eye saw
            // begin has a moment of its own: the node counts nothing else
            // toward a coincidence, and mints for nothing else. Why is the
            // picture's own, among the events, when the model gave one.
            state: 'open', events, trigger: began.reason, ago: Date.now() - began.at,
            // Which entry on the node's sight line looked.
            ...(seenBy ? { seenBy } : {})
        });
        console.log(`✨ ${new Date().toLocaleTimeString()} — ${events.map(e => `${e.field} ${e.crossing}: ${e.value}`).join(' · ')}`);
        // The handshake: the node holds what the eye holds, and the eye says so.
        if (agrees(reply)) await post({ state: 'open', confirm: reply.seq });
        return reply;

    } catch (err) {
        console.error(`🔴 ${answered ? 'Transmission' : 'The look'} failed: ${err.message}`);
        if (!answered) return false;
    }
}

// --- MAIN LOOP ---
let stats = { cycles: 0, sent: 0, skipped: 0 };
let looking = false;   // one look at a time: a look reports against what the line holds
let blindSince = 0;    // when the probe began to fail; 0 while it works
let blind = false;     // has the probe failed for a whole heartbeat?

async function cycle() {
    stats.cycles++;

    // Probe first. The expensive full capture happens only when the view has
    // changed and held, which is the whole saving: a still room costs one 9KB
    // raw read per cycle instead of a full frame plus a vision call.
    const before = lookedGrid;     // what the eye had last looked at, should this look fail
    const rgb = captureProbe();

    // One failed probe is not blindness: the eye skips it, and what is in hand
    // keeps its moment. A probe that has failed for a whole heartbeat is: the
    // eye can't tell whether the view changed. It is kept on every cycle,
    // whether or not a look is out. When the probe comes back the eye does
    // not know that the view was at rest meanwhile, so stillness starts again
    // and whatever moves next is motion it did not see begin.
    const failed = CONFIG.deltaEnabled && !rgb;
    if (!failed && blind) still = 0;
    blindSince = failed ? (blindSince || Date.now()) : 0;
    blind = failed && Date.now() - blindSince >= heartbeatMs();

    // A look can outlast a cycle: the vision call takes as long as the model
    // takes. The eye goes on probing while one is out, and until it lands it
    // only keeps its line open.
    const { look, change, episode: began, took } = decide(rgb, looking);
    if (looking) return beat();

    // Blind, the eye looks on the same clock as everything else: when a whole
    // heartbeat has passed since it last saw its view or last tried.
    const timed = blind && Date.now() - Math.max(seenAt, failedAt) >= heartbeatMs();
    if (failed) console.log(`👁️ The probe failed, so the eye can't tell whether the view changed. ${timed ? 'Looking on the heartbeat.' : 'Not looking.'}`);

    // Nothing to look at: say the line is open when the heartbeat is due. A
    // blind eye says only what a look has shown it, or that it is waiting.
    if (!look && !timed) {
        stats.skipped++;
        if (stats.skipped % 20 === 0) {
            console.log(`   (${stats.skipped} cycles with no look, ${stats.sent} looks, of ${stats.cycles} cycles)`);
        }
        return blind && !waits() ? undefined : beat();
    }

    // A look on the blind timer takes what is in hand with it, and the wait,
    // as a look at a view that held does: once it lands, the eye has seen its
    // room. With no wait to take, the look itself is where the wait begins.
    // With the filter off there is nothing in hand at all.
    const at = Date.now();
    const taken = look ? (took || { episode: null, since: at }) : { episode, since: waitSince === null ? at : waitSince };
    if (!look) { episode = null; waitSince = null; }
    const why = look ? began : { reason: 'heartbeat', at };
    // A look that failed isn't a look, and the eye forgets it looked. One the
    // pixels called for had marked the view it took, and that mark goes back.
    // One on the blind timer had marked nothing; what it took goes back the
    // same way, and with nothing in hand the eye still has a room it has not
    // seen. Either way the eye rests a heartbeat, and its line stays open: it
    // says it is waiting.
    const missed = () => {
        if (look) { if (took) forget(took, before); }
        else forget(taken, lookedGrid);
        return beat();
    };

    const image = captureFrame();
    // No picture, after the probe passed: the eye hasn't looked.
    if (!image) return missed();
    stats.sent++;
    // What the look is for, and how long ago that began.
    const since = Math.round((Date.now() - why.at) / 1000);
    console.log(`[eye] looking [${why.reason}]${since > 0 ? `, began ${since} s ago` : ''}`);
    looking = true;
    // Until its picture call answers, the look is out, and the eye is still waiting.
    out = taken;
    let seen;
    try { seen = await sendToServer(image, why); } finally { looking = false; out = null; }
    if (seen === false) return missed();
    failedAt = 0;
    // A look on the blind timer has no probe of the view it saw, so the eye's
    // mark of what it last looked at is void: when the probe comes back, the
    // view is looked at whatever it shows.
    if (!look) lookedGrid = null;
    return beat();
}

// Exported so the filter and the eye can be tested without a camera.
if (typeof module !== 'undefined') module.exports = { toGrid, detectChange, decide, attend, fieldsOf, CONFIG };

if (require.main === module) {
    // Wake: take the node's eye values, say the line is open, then start probing.
    // The first look is still to come, so the eye is waiting from here. With the
    // filter off there is nothing in hand: every cycle looks.
    (async () => {
        await eyeValues();
        if (CONFIG.deltaEnabled) { waitSince = Date.now(); episode = { reason: 'first frame', at: waitSince }; }
        try { await post({ state: 'open' }); } catch (err) { console.error(`🔴 Could not open the line: ${err.message}`); }
        await cycle();
    })();

    // Recurring captures
    setInterval(cycle, CONFIG.interval);

    // Sleep: stopping the sensor closes the line, said by the eye itself, so the
    // node never has to guess what a silence means.
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.on(signal, async () => {
            // Three seconds for the closing post, and then the eye stops either way.
            try { await post({ state: 'closed' }, 3000); } catch (_) { /* the node will see it go quiet */ }
            process.exit(0);
        });
    }

    console.log('🌙 Sensor loop active. Ctrl+C to disconnect.');
}
