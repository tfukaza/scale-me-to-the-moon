// Verify the actual shipping pixels without a browser or a new Three.js bake.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { nodePitch, projectPoint, gatePose, queueSlots, rabbitLift, rimHeight } from './infrastructure.js';
import { cranePath, rig } from './crane-rig.js';

const read = (file) => PNG.sync.read(readFileSync('../../../app/static/lunar/' + file + '.png'));
const { names, size, strokes, nodeOffsets, crate, track, rim } = JSON.parse(
	readFileSync('../../../app/src/lib/factory/lunar-atlas.json', 'utf8'),
);
const atlas = read('atlas');
const comparison = read('comparison');
assert.equal(new Set(names).size, names.length);
assert.equal(atlas.width, size * (strokes + 1));
assert.equal(atlas.height, size * names.length);
assert.equal(comparison.width, 3 * size);
assert.equal(comparison.height, atlas.height);

function alpha(row, phase, x, y) {
	return atlas.data[((row * size + y) * atlas.width + phase * size + x) * 4 + 3];
}

let frames = 0;
for (const [row, name] of names.entries()) {
	const still = /^(tile|pad|fiber|rabbitRail|nodejs)/.test(name);
	for (let phase = 0; phase <= strokes; phase++) {
		let visible = false;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				const opacity = alpha(row, phase, x, y);
				if (!opacity) continue;
				visible = true;
				if (opacity !== 255 || x === 0 || y === 0 || x === size - 1 || y === size - 1)
					assert.fail(`${name} pose ${phase} has a partial or clipped pixel at ${x},${y}`);
			}
		assert.equal(visible, !still || !phase, `${name} pose ${phase} has unexpected coverage`);
		if (visible) frames++;
	}
}

for (const [index, offset] of nodeOffsets.entries()) {
	const suffix = index ? String(index + 1) : '';
	const rack = names.indexOf('nodejs' + suffix);
	assert.ok(
		rack >= 0 && names.includes('postgresql' + suffix) && names.includes('postgresRead' + suffix),
		'Incomplete stack ' + (index + 1),
	);
	assert.equal(offset, projectPoint(0, 0, index * nodePitch)[1]);
	// Scan through the solid middle of the assembled server. No background
	// should show between the moving lid and the rack at any height.
	for (let phase = 0; phase <= 2 * strokes; phase++) {
		const row = names.indexOf(phase > strokes ? 'nodeLoopReturn' : 'nodeLoop');
		assert.ok(row >= 0);
		const col = phase > strokes ? phase - strokes : phase;
		for (let x = size / 2 - 22; x < size / 2 + 22; x++) {
			let bottom = -1,
				top = size;
			for (let y = 0; y < size; y++) {
				if (alpha(rack, 0, x, y)) top = Math.min(top, y);
				if (alpha(row, col, x, y)) bottom = y + offset;
			}
			assert.ok(bottom >= top - 1 && top < size, `Rack ${index + 1} separates at pose ${phase}, column ${x}`);
		}
	}
}

// Check the raised rail independently of the shared body and crates. Each
// slot must have a supporting roller at rest and a clear opening below it.
const conveyor = read('rabbit-rim');
const gate = rim.gate;
assert.equal(conveyor.width, 3 * size);
assert.equal(conveyor.height, 2 * (rim.height + gate.size));
assert.equal(rim.bodyY, projectPoint(0, 0, rabbitLift)[1]);
assert.equal(track.length, queueSlots.length);
for (const [slot, [x, z]] of queueSlots.entries()) {
	const [u, v] = track[slot];
	assert.deepEqual([u, v + rim.trackY], projectPoint(x, z, rimHeight));
	const guard = (y) =>
		conveyor.data[
			((rim.height + rim.originY + v + rim.trackY + y) * conveyor.width + 2 * size + size / 2 + u) * 4 + 3
		];
	assert.equal(guard(0), 0, 'Guard covers a waiting crate at slot ' + slot);
	assert.equal(guard(10), 255, 'Missing lip below slot ' + slot);
}
for (const side of [0, 1]) {
	const offset = 2 * rim.height + side * gate.size;
	for (let frame = 0; frame <= strokes; frame++) {
		const pose = gatePose(frame);
		assert.equal(gate.lift[frame], projectPoint(0, 0, pose.height)[1]);
		let pixels = 0;
		for (let y = 0; y < gate.size; y++)
			for (let x = 0; x < gate.size; x++) {
				const p = ((offset + y) * conveyor.width + frame * gate.size + x) * 4;
				if (!conveyor.data[p + 3]) continue;
				assert.ok(x && y && x < gate.size - 1 && y < gate.size - 1, 'Clipped roller');
				pixels++;
			}
		assert.ok(pixels, 'Empty gate pose ' + frame);
		const centre =
			((offset + gate.originY + gate.lift[frame]) * conveyor.width + frame * gate.size + gate.size / 2) * 4;
		if (pose.open === 1) assert.equal(conveyor.data[centre + 3], 0, 'Gate failed to retract');
		if (pose.open === 0) assert.equal(conveyor.data[centre + 3], 255, 'Missing support');
	}
}

for (const [name, count] of [
	['crate-strip', strokes + 3],
	['crate-study', 1],
]) {
	const img = read(name);
	const h = img.height / 2;
	assert.equal(img.width, h * count);
	if (name === 'crate-strip') assert.equal(h, crate.size);
	for (let col = 0; col < count; col++) {
		let wood = 0,
			tape = 0;
		for (let y = 0; y < h; y++)
			for (let x = 0; x < h; x++) {
				const i = (y * img.width + col * h + x) * 4;
				const mask = i + img.width * h * 4;
				if (img.data[mask]) {
					assert.ok(img.data[i + 3], `${name} tape escapes pose ${col}`);
					tape++;
				} else if (img.data[i + 3]) wood++;
				if (img.data[i + 3]) assert.ok(x && y && x < h - 1 && y < h - 1, `${name} clipped pose ${col}`);
			}
		assert.ok(wood > tape && tape > 0, `${name} missing tape or wood in pose ${col}`);
	}
}
// The terminal strip is common to every lift position. A gap here leaves
// a broken cable at every camera height, even when the still looks fine.
const crane = read('crane-sheet');
const { paths, ...layout } = JSON.parse(readFileSync('../../../app/src/lib/factory/lunar-crane.json', 'utf8'));
assert.deepEqual(layout, rig);
const { width, height, columns, poses, origin, tail } = rig;
const assembly = read('crane-life');
assert.equal(assembly.width, width * 7);
assert.equal(assembly.height, height * 3);
assert.equal(paths.length, poses);
assert.equal(crane.width, columns * width);
assert.equal(crane.height, Math.ceil((poses + 3) / columns) * height);
function opaque(cell, x, y) {
	const i = (Math.floor(cell / columns) * height + y) * crane.width + (cell % columns) * width + x;
	return crane.data[i * 4 + 3] === 255;
}
for (let cell = 0; cell < poses + 2; cell++) {
	const strip = cell < poses ? 0 : cell - poses + 1;
	let cables = 0;
	for (let x = 0; x < width; x++) {
		assert.ok(!opaque(cell, x, 0), 'Clipped boom');
		const u = x - tail.x;
		const joined = u >= 0 && u < tail.width && opaque(poses + 2, strip * tail.width + u, 0);
		assert.equal(opaque(cell, x, height - 1), joined, 'Cable gap at lift ' + cell);
		if (joined) {
			if (!opaque(cell, x - 1, height - 1)) cables++;
			for (let y = 0; y < tail.height; y++)
				assert.ok(opaque(poses + 2, strip * tail.width + u, y), 'Broken vertical jacket');
		}
	}
	assert.equal(cables, 2);
	if (cell >= poses) continue;
	const path = paths[cell];
	assert.deepEqual(
		path,
		cranePath(cell).map((n) => n || 0),
	);
	for (let i = 0; i < path.length; i += 2) {
		const x = origin[0] + path[i],
			y = origin[1] + path[i + 1];
		if (y < height) assert.ok(opaque(cell, x, y), 'Light escapes crane at pose ' + cell);
		else assert.ok(opaque(poses + 2, x - tail.x, y - height), 'Light escapes cable tail');
	}
}
console.log(
	`Verified ${frames} atlas frames, ${poses} crane poses, ${nodeOffsets.length} stack heights, ${track.length} drop gates and both masked crate sheets.`,
);
