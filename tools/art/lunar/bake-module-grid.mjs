import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';

process.chdir(import.meta.dirname);
// The deck's height above its floor, read from the catalog (deck-grid.ts imports it without an extension, which
// plain Node cannot follow).
const catalog = readFileSync('../../../app/src/lib/game/placeables/catalog.ts', 'utf8');
const serviceDeckRise = Number(/platformDeck = \{[^}]*\brise: ([\d.]+)/.exec(catalog)?.[1]);
assert.ok(serviceDeckRise > 0, 'No platform deck rise in the catalog');
const path = '../../../app/static/machines/module-grid.webp';
const manifest = '../../../app/src/lib/floor/deck/module-grid.json';
const width = 104, height = 80, columns = 39;
const exits = [0, 1, 3];
const rows = [];
for (const kind of ['socket', 'ethernet', 'query', 'hit', 'miss', 'park', 'router', 'turn', 'reply', 'empty', 'pack', 'splitter', 'merge']) {
	for (let dir = 0; dir < (kind === 'socket' ? 1 : 4); dir++) {
		if (kind === 'router' || kind === 'splitter') {
			for (const found of exits) for (const miss of exits) rows.push([kind, dir, found * 4 + miss]);
			continue;
		}
		for (let mask = 0; mask < 16; mask++) {
			if (['socket', 'ethernet', 'query', 'hit', 'miss', 'park'].includes(kind) && mask) continue;
			if (kind === 'reply' || kind === 'empty') {
				const facing = mask === 0 ? 0 : (Math.log2(mask & -mask) + 2) % 4;
				if (dir !== facing) continue;
			} else if (mask & (1 << dir)) continue;
			rows.push([kind, dir, mask]);
		}
	}
}

// Opaque art pixels replace exactly what a second render of the assembled
// machine changes. This includes the area uncovered by a moving mechanism.
function delta(rest, frame, detail) {
	for (let i = 0; i < frame.data.length; i += 4) {
		if (rest.data.readUInt32LE(i) === frame.data.readUInt32LE(i)) frame.data.writeUInt32LE(0, i);
		else assert.ok(frame.data[i + 3], 'Unexpected transparent attachment ' + detail);
	}
	return frame;
}

async function bake(page, spec) {
	const [kind, dir, mask] = spec;
	const key = kind === 'empty' || kind === 'reply' ? kind + ':' + mask : spec.join(':');
	async function draw(drive, pose, proof) {
		const raw = await page.evaluate(async args => (await import('/module-grid.js')).moduleFrame(...args),
			[...spec, drive, pose, proof]);
		return raster(PNG.sync.read(Buffer.from(raw, 'base64')), 4, key);
	}
	const rest = await draw();
	if (kind === 'turn' && mask === 0) {
		let orange = 0;
		for (let i = 0; i < rest.data.length; i += 4) {
			const [r, g, b, a] = rest.data.subarray(i, i + 4);
			if (a && r > 150 && r - g > 45 && r - b > 85) orange++;
		}
		assert.ok(orange > 8, 'Missing enamel on straight belt ' + dir);
	}
	const layers = { [key]: [rest] };
	if (kind === 'socket' || kind === 'park') return layers;
	// At an exposed edge a moving jaw may uncover the deck. Remove
	// those pixels from the casting and give the drive its own idle
	// silhouette. A transparent patch can never erase a stamped base.
	const body = new PNG({ width, height });
	rest.data.copy(body.data);
	layers[key] = [body];
	async function strip(drive) {
		const frames = [];
		for (let pose = 0; pose < 4; pose++) frames.push(await draw(drive, pose));
		const idle = new PNG({ width, height, fill: true });
		let movingEdge = false;
		for (let i = 0; i < rest.data.length; i += 4) {
			const color = rest.data.readUInt32LE(i);
			if (rest.data[i+3] && frames.some(f => !f.data[i+3])) {
				assert.ok(body.data[i+3], 'Two drives uncover one edge');
				idle.data.writeUInt32LE(color, i);
				body.data.writeUInt32LE(0, i);
				movingEdge = true;
			} else for (const f of frames) {
				if (f.data.readUInt32LE(i) === color) f.data.writeUInt32LE(0, i);
			}
		}
		for (const [pose, f] of frames.entries()) {
			const actual = await draw(drive, pose);
			for (let i = 0; i < rest.data.length; i += 4) {
				const source = f.data[i+3] || idle.data[i+3] ? f : rest;
				assert.equal(source.data.readUInt32LE(i), actual.data.readUInt32LE(i), key + ':' + drive);
			}
		}
		if (movingEdge) layers[key + ':' + drive + ':idle'] = [idle];
		layers[key + ':' + drive] = frames;
		return frames;
	}
	if (kind === 'router' || kind === 'splitter') {
		await strip('inlet');
		for (const side of new Set([Math.floor(mask / 4), mask % 4])) {
			if (kind === 'router') await strip('sort' + side);
			await strip('out' + side);
		}
	} else if (kind === 'query') {
		await strip('inlet');
		await strip('send');
		await strip('keys');
		const lamps = [];
		for (let state = 0; state < 7; state++) lamps.push(delta(rest, await draw('', -1, state)));
		attachments[key + ':proof'] = lamps;
	} else if (kind === 'hit' || kind === 'miss') {
		await strip('return');
		await strip('belt' + dir);
	} else {
		for (let side = 0; side < 4; side++) {
			const outlet = ['turn', 'ethernet', 'pack', 'merge'].includes(kind) && side === dir;
			if ((mask & (1 << side)) || outlet) await strip('belt' + side);
		}
		const tool = await strip('tool');
		if (kind === 'pack') {
			// Paint the near jaw over the load. Take the color at each masked
			// pixel from the assembled frame, including shadows at the edges.
			const jaws = [];
			for (let pose = 0; pose < tool.length; pose++) {
				const jaw = await draw('jaw', pose);
				for (let i = 0; i < jaw.data.length; i += 4) {
					if (!jaw.data[i + 3]) continue;
					const frame = tool[pose].data[i + 3] ? tool[pose] : rest;
					jaw.data.writeUInt32LE(frame.data.readUInt32LE(i), i);
				}
				jaws.push(jaw);
			}
			attachments[key + ':jaw'] = jaws;
		}
	}
	return layers;
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const baked = [];
const attachments = {};
try {
	const pages = await Promise.all([artStudio(browser), artStudio(browser), artStudio(browser)]);
	// Each page caches materials in creation order. A fixed assignment
	// keeps equal-depth fragments stable across independent bakes.
	await Promise.all(pages.map(async (page, worker) => {
		for (let i = worker; i < rows.length; i += pages.length) {
			baked[i] = await bake(page, rows[i]);
			if (i % 20 === 0) console.log(i, 'of', rows.length);
		}
	}));
	for (let dir = 0; dir < 4; dir++) for (const coupled of [false, true]) {
		const data = await pages[0].evaluate(async ([direction, connected]) =>
			(await import('/module-grid.js')).beltJoint(direction, connected), [dir, coupled]);
		const key = 'joint:' + dir + ':' + Number(coupled);
		attachments[key] = [raster(PNG.sync.read(Buffer.from(data, 'base64')), 4, key)];
	}
	for (const kind of ['ethernet', 'query']) for (let dir = 0; dir < 4; dir++) {
		const key = 'housing:' + kind + ':' + dir;
		const data = await pages[0].evaluate(async ([k, outward]) =>
			(await import('/module-grid.js')).connectorHousing(k, outward), [kind, dir]);
		attachments[key] = [raster(PNG.sync.read(Buffer.from(data, 'base64')), 4, key)];
	}
	for (let dir = 0; dir < 4; dir++) {
		const key = 'intake-berth:' + dir;
		const data = await pages[0].evaluate(async direction =>
			(await import('/module-grid.js')).intakeBerth(direction), dir);
		attachments[key] = [raster(PNG.sync.read(Buffer.from(data, 'base64')), 4, key)];
	}
	for (const faces of [1, 2, 3]) {
		const data = await pages[0].evaluate(async ([mask, rise]) =>
			(await import('/module-grid.js')).deckSkirting(mask, rise), [faces, serviceDeckRise]);
		const key = 'skirt:' + faces;
		attachments[key] = [raster(PNG.sync.read(Buffer.from(data, 'base64')), 4, key)];
	}
	for (const tip of [false, true]) for (const faces of tip ? [1, 2] : [1, 2, 3]) {
		const [rim, lit, rear] = await pages[0].evaluate(async ([mask, atTip]) => {
			const { deckRim } = await import('/module-grid.js');
			return [deckRim(mask, false, false, atTip), deckRim(mask, false, true, atTip), deckRim(mask, true, true, atTip)];
		}, [faces, tip]);
		const variant = tip ? ':tip:' : ':';
		for (const [part, data] of [['rim', rim], ['rear-rim', rear]]) {
			const key = part + variant + faces;
			attachments[key] = [raster(PNG.sync.read(Buffer.from(data, 'base64')), 4, key)];
		}
		const key = 'rim-light' + variant + faces;
		const glass = delta(attachments['rim' + variant + faces][0], raster(PNG.sync.read(Buffer.from(lit, 'base64')), 4, key), key);
		let gray = 0;
		for (let i = 0; i < glass.data.length; i += 4) {
			const [r, g, b, alpha] = glass.data.subarray(i, i + 4);
			if (alpha && Math.min(r, g, b) >= 135 && Math.max(r, g, b) - Math.min(r, g, b) <= 32) gray++;
		}
		assert.ok(gray >= 40, 'The light gray trim must remain visible on each rim');
		attachments[key] = [glass];
	}
	attachments['load-window'] = [];
	for (const occupied of [false, true]) {
		const data = await pages[0].evaluate(async value => (await import('/module-grid.js')).deckLoadWindow(value), occupied);
		attachments['load-window'].push(raster(PNG.sync.read(Buffer.from(data, 'base64')), 4, 'load-window'));
	}
	const amber = [0, 0];
	const glass = attachments['load-window'][1].data;
	for (let i = 0; i < glass.length; i += 4) {
		const [r, g, b, alpha] = glass.subarray(i, i + 4);
		if (alpha && r > 175 && r - g > 25 && g - b > 35) amber[Number(i / 4 % width >= width / 2)]++;
	}
	assert.ok(amber.every(count => count >= 4), 'Both occupied panes must show amber through their bezels');
} finally { await browser.close(); }

// Keep the result independent of the order workers finish.
baked.push(Object.fromEntries(Object.entries(attachments).sort(([a], [b]) => a < b ? -1 : 1)));

// Pack complete strips, sharing identical drives between
// castings with different sets of neighboring inputs.
const index = {}, positions = new Map(), cells = [];
// Pack longer drives first. Use the single resting poses to fill the
// gaps between strips instead of adding transparent cells at row ends.
const used = [];
for (const [key, frames] of baked.flatMap(Object.entries).sort((a, b) => b[1].length - a[1].length)) {
	const hash = createHash('sha256');
	for (const frame of frames) hash.update(frame.data);
	const id = hash.digest('hex');
	if (!positions.has(id)) {
		let row = used.findIndex(n => n + frames.length <= columns);
		if (row < 0) row = used.push(0) - 1;
		positions.set(id, [used[row] * width, row * height]);
		for (const frame of frames) cells[row * columns + used[row]++] = frame;
	}
	index[key] = positions.get(id);
}
const sheet = new PNG({ width: columns * width, height: Math.ceil(cells.length / columns) * height });
assert.ok(sheet.height <= 4096, 'Atlas too tall: ' + sheet.height);
cells.forEach((cell, i) => {
	if (cell) PNG.bitblt(cell, sheet, 0, 0, width, height, i % columns * width, Math.floor(i / columns) * height);
});
const data = execFileSync('cwebp', ['-quiet', '-lossless', '-m', '6', '-o', '-', '--', '-'], {
	input: PNG.sync.write(sheet), maxBuffer: 8_000_000,
});
const json = '{\n' + Object.keys(index).sort().map(key => '\t"' + key + '": ' + JSON.stringify(index[key])).join(',\n') + '\n}\n';
console.log(sheet.width, sheet.height, data.length, 'bytes');
if (process.argv.includes('--verify')) {
	assert.ok(readFileSync(path).equals(data));
	assert.equal(readFileSync(manifest, 'utf8'), json);
} else {
	writeFileSync(path, data);
	writeFileSync(manifest, json);
}
