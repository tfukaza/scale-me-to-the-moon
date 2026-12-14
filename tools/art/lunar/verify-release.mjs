import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { base, services, stacks, aliases, families, pitch, key, out, prefix } from './release-catalog.mjs';
import vents from '../../../app/src/lib/factory/machine-vents.json' with { type: 'json' };
import ports from '../../../app/src/lib/factory/ethernet-loom.json' with { type: 'json' };

const factory = '../../../app/src/lib/factory/';
function rows(file, name) {
	const source = readFileSync(factory + file, 'utf8');
	const list = source.match(new RegExp('const ' + name + '\\s*=\\s*\\[([^\\]]+)\\]'));
	assert(list, name);
	return Array.from(list[1].matchAll(/['"]([^'"]+)['"]/g), (m) => m[1]);
}
assert.deepEqual(rows('MachineBadge.svelte', 'families'), base);
assert.deepEqual(rows('service-art.ts', 'serviceArt'), services);
assert.deepEqual(rows('../technologies.ts', 'stackArt'), stacks);

const load = (file) => PNG.sync.read(readFileSync(out + file + '.png'));
function cell(image, width, height, index, name, border = false) {
	assert.equal(image.width % width, 0, name);
	assert.equal(image.height % height, 0, name);
	const col = index % (image.width / width),
		row = Math.floor(index / (image.width / width));
	const c = new PNG({ width, height });
	PNG.bitblt(image, c, col * width, row * height, width, height, 0, 0);
	let solid = 0;
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			if (!c.data[(y * width + x) * 4 + 3]) continue;
			if (border && (!x || !y || x === width - 1 || y === height - 1)) assert.fail(name + ' clipped in cell ' + index);
			solid++;
		}
	assert(solid, name + ' missing cell ' + index);
	return c;
}
const models = new Set(Object.values(families).flat());
const registered = new Set([...base, ...services, ...stacks].map((id) => aliases[id] ?? id));
assert.deepEqual(models, new Set([...registered, 'postgresql-read', 'sqlite-read']));
const checked = [];
for (const art of models) {
	for (let i = 1; i <= (pitch(art) ? 4 : 1); i++) {
		const name = key(art, i);
		const rise = (i - 1) * pitch(art),
			h = 132 + rise;
		const img = load(prefix(art) + 'motion/' + name);
		assert.deepEqual([img.width, img.height], [816, 3 * h], name);
		const path = vents[name];
		assert.equal(path?.length, 36, name);
		const rows = [[], [], []];
		for (let f = 0; f < 18; f++) {
			const c = cell(img, 136, h, f, name, true);
			if (!f && !art.endsWith('-read'))
				assert(c.data.equals(load(prefix(art) + name).data), name + ' preview differs from idle');
			const x = path[f * 2] + 68,
				y = path[f * 2 + 1] + 100 + rise;
			let anchored = false;
			for (let dy = -6; dy <= 6; dy++)
				for (let dx = -6; dx <= 6; dx++) {
					if (c.data[((y + dy) * 136 + x + dx) * 4 + 3]) anchored = true;
				}
			assert(anchored, name + ' vent floats in cell ' + f + ' at ' + x + ',' + y);
			rows[Math.floor(f / 6)].push(createHash('sha256').update(c.data).digest('hex'));
		}
		for (const [r, poses] of rows.entries()) assert(new Set(poses).size > 1, name + ' frozen row ' + r);
		assert.equal(new Set(rows.map((r) => r.join(''))).size, 3, name + ' repeated state');
		checked.push(name);
	}
}
assert.deepEqual(new Set(Object.keys(vents)), new Set(checked));
for (const [file, ids, cols] of [
	['control-atlas', base, 4],
	['service-atlas', services, 1],
	['stack/badges', stacks, 4],
]) {
	const image = load(file);
	assert.deepEqual([image.width, image.height], [24 * cols, 24 * ids.length]);
	for (const [i, id] of ids.entries())
		for (let j = 0; j < (pitch(aliases[id] ?? id) ? cols : 1); j++) cell(image, 24, 24, i * cols + j, id);
}
for (const type of ['web', 'render'])
	for (const stage of [
		'ready',
		'failed',
		'draining',
		'starting',
		'starting-1',
		'starting-2',
		'starting-3',
		'starting-4',
		'starting-5',
	]) {
		const name = 'pods/' + type + '-' + stage;
		cell(load(name), 64, 64, 0, name, true);
	}
for (const [file, w, h, n] of [
	['lifts', 136, 132, 55],
	['foundation', 160, 160, 6],
	['sorter', 160, 160, 36],
	['overload', 64, 96, 32],
]) {
	const image = load(file);
	for (let i = 0; i < n; i++) if (file !== 'lifts' || i !== 52) cell(image, w, h, i, file, file === 'overload');
}
const sockets = Object.values(ports.urls).flat();
assert.equal(new Set(sockets).size, 8);
for (const url of sockets) {
	const image = PNG.sync.read(readFileSync(out + '..' + url));
	assert(image.data[(ports.origin.y * image.width + ports.origin.x) * 4 + 3], url + ' socket');
}

// Each sleeve has a registered enamel plane under its art. Check the
// entire cropped rectangle, including the optical path used by traffic.
const loom = PNG.sync.read(readFileSync(out + '..' + ports.sheet));
const half = loom.height / 2;
assert(Number.isInteger(half));
const used = new Uint8Array(loom.width * half);
function sleeve(key) {
	const tile = ports.pieces[key];
	assert(tile, 'Missing sleeve ' + key);
	const { x, y, w, h, ox, oy, dip } = tile;
	assert([x, y, w, h, ox, oy, dip].every(Number.isInteger), key + ' off grid');
	assert(x >= 0 && x + w <= loom.width && y >= 0 && y + h <= half, key + ' exceeds sheet');
	let solid = 0, tinted = 0;
	for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) {
		const i = row * loom.width + col;
		assert(!used[i], key + ' overlaps another sleeve');
		used[i] = 1;
		const mask = (used.length + i) * 4;
		const alpha = loom.data[i * 4 + 3];
		if (alpha) solid++;
		if (loom.data[mask + 3]) {
			const coverage = loom.data[mask];
			assert(alpha && coverage && coverage === loom.data[mask + 1] && coverage === loom.data[mask + 2], key + ' mask');
			tinted++;
		}
	}
	assert(tinted > 0 && tinted < solid, key + ' missing enamel or exposed hardware');
	return (u, v) => {
		const col = ox + Math.round(u), row = oy + Math.round(v);
		assert(col >= 0 && col < w && row >= 0 && row < h, key + ' misplaced centreline');
		assert(loom.data[((row + y) * loom.width + col + x) * 4 + 3], key + ' hole at ' + u + ',' + v);
	};
}
for (const direction of ['se', 'ne']) for (const span of [0, 24, 48, 72, 96]) {
	const key = direction + (span || '');
	const sample = sleeve(key);
	const { w, dip } = ports.pieces[key];
	assert.equal(w, span || 24);
	for (let u = -w / 2; u < w / 2; u++)
		sample(u, (direction === 'se' ? u : -u) * 14 / 24 + dip * (1 + Math.cos(2 * Math.PI * u / w)) / 2);
}
for (const direction of ['se', 'ne']) for (let shift = -12; shift <= 12; shift++) {
	if (!shift) continue;
	const key = direction + ':' + shift;
	const sample = sleeve(key);
	for (let j = 0; j <= 48; j++) {
		const t = j / 48, u = 24 * t - 12, v = shift * t * t * (3 - 2 * t);
		const dip = ports.pieces[key].dip * Math.sin(Math.PI * t) ** 2;
		sample(u + v, (direction === 'se' ? u - v : v - u) * 14 / 24 + dip);
	}
}
for (const key of ['h', 'v']) {
	const sample = sleeve(key);
	for (let i = -32; i < 32; i++) sample(key === 'h' ? i : 0, key === 'v' ? i : 0);
}
for (const r of [3, 6, 8, 12]) for (const a of [-1, 1]) for (const b of [-1, 1]) {
	const sample = sleeve([a, b, r].join(','));
	for (let j = 0; j <= 24; j++) {
		const theta = j * Math.PI / 48;
		const x = a * r * (1 - Math.sin(theta)), z = b * r * (1 - Math.cos(theta));
		if (r === 8) sample(x, z); // Flat scaling diagram
		else sample(x - z, (x + z) * 14 / 24);
	}
}
console.log(
	'Verified ' +
		checked.length +
		' motion sheets (' +
		checked.length * 18 +
		' cells), vent anchors, stills, badges, pods, lifts, foundations, overload, jacks and cable sleeves.'
);
