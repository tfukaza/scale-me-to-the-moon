import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio } from './studio.mjs';
import { raster } from './raster.mjs';
import assert from 'node:assert/strict';
import { YardSheet } from './yard-sheet.mjs';
process.chdir(import.meta.dirname);
const manifest = '../../../app/src/lib/pallet/works/uplink.json';
const path = '../../../app/static/machines/pallet-uplink.png';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
let contact, landing, base, glass, freight;
const frames = [],
	proofs = [],
	claims = [],
	prints = [],
	belts = [],
	cassettes = [];
const atlas = new YardSheet();
const reader = {};
const shutters = [];
function bed(image) {
	const frame = atlas.add(image);
	frame[4] -= 16;
	frame[5] -= 16;
	return frame;
}
const backstop = {};
// Preserve the full assembled silhouette, including occlusion by the
// roller. A transparent pixel in the patch always keeps its original ink.
function difference(frame, under) {
	for (let j = 0; j < frame.data.length; j += 4) {
		if (frame.data.readUInt32LE(j) === under.data.readUInt32LE(j)) frame.data.fill(0, j, j + 4);
		else assert.equal(frame.data[j + 3], 255);
	}
	return frame;
}
try {
	const page = await artStudio(browser);
	for (let i = 0; i < 11; i++) {
		const step = i > 5 ? i - 5 : i;
		const {
			data,
			contact: position, glass: points,
		} = await page.evaluate(
			async (args) => (await import('/pallet-uplink.js')).uplink(...args),
			[step, i > 5],
		);
		if (!i) { contact = position; glass = points; }
		else assert.deepEqual(position, contact);
		const frame = raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'lift ' + i);
		frames.push(bed(frame));
		if (!i) base = frame;
		else {
			// Keep just the moving ink, lamp and paper on the fixed serializer.
			const raw = await page.evaluate(
				async (args) => (await import('/pallet-uplink.js')).uplink(...args).data,
				[step, i > 5, true],
			);
			const patch = raster(PNG.sync.read(Buffer.from(raw, 'base64')), 6, 'printer ' + i);
			prints.push(bed(difference(patch, base)));
		}
		if (i) {
			for (const kind of ['proof', 'claim']) {
				const proof = await page.evaluate(
					async ([n, late, type]) => (await import('/pallet-uplink.js')).uplink(n, late, false, type),
					[step, i > 5, kind],
				);
				assert.deepEqual(proof.contact, contact);
				const sheet = raster(PNG.sync.read(Buffer.from(proof.data, 'base64')), 6, kind + ' ' + step);
				(kind === 'claim' ? claims : proofs).push(bed(difference(sheet, frame)));
			}
		}
	}
	const parcel = await page.evaluate(async () => (await import('/pallet-uplink.js')).consignment());
	freight = atlas.add(raster(PNG.sync.read(Buffer.from(parcel, 'base64')), 6, 'case'));
	for (const direction of [-1, 1]) for (let phase = 0; phase < 4; phase++) {
		const raw = await page.evaluate(async ([d, n]) =>
			(await import('/pallet-uplink.js')).uplink(0, false, false, false, 0, d, n).data, [direction, phase]);
		belts.push(bed(difference(raster(PNG.sync.read(Buffer.from(raw, 'base64')), 6, 'belt ' + phase), base)));
	}
	for (let step = 1; step <= 6; step++) {
		const raw = await page.evaluate(async n =>
			(await import('/pallet-uplink.js')).uplink(0, false, false, false, n / 6).data, step);
		shutters.push(bed(difference(raster(PNG.sync.read(Buffer.from(raw, 'base64')), 6, 'door ' + step), base)));
	}
	for (const count of [2, 4, 8]) {
		const { data, bays } = await page.evaluate(
			async (n) => (await import('/pallet-uplink.js')).cassette(n), count,
		);
		assert.equal(bays.length, count);
		const plate = atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'adapter ' + count));
		cassettes.push({ plate, bays });
	}
	const { data, bays } = await page.evaluate(async () => (await import('/pallet-uplink.js')).landing());
	assert.equal(bays.length, 2);
	const plate = atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'return drawer'));
	// The wider drawer frame has 12 extra pixels of clearance on each side.
	plate[4] -= 12;
	landing = { plate, bays };
	for (const [kind, count] of Object.entries({ jack: 7, lens: 9, clip: 1, slip: 1 })) {
		const strip = reader[kind] = [];
		for (let step = 0; step < count; step++) {
			const raw = await page.evaluate(async ([name, n]) =>
				(await import('/pallet-uplink.js')).intakePart(name, n), [kind, step]);
			strip.push(atlas.add(raster(PNG.sync.read(Buffer.from(raw, 'base64')), 6, kind + '/' + step)));
		}
	}
	for (const kind of ['base', 'open', 'closed']) {
		const { data, seats } = await page.evaluate(async name =>
			(await import('/pallet-uplink.js')).backstop(name), kind);
		const frame = atlas.add(raster(PNG.sync.read(Buffer.from(data, 'base64')), 6, 'backstop ' + kind));
		frame[4] -= 24;
		backstop[kind] = frame;
		if (kind === 'base') backstop.seats = seats;
		else assert.deepEqual(seats, backstop.seats);
	}
} finally {
	await browser.close();
}
const sheet = atlas.pack(448);
const contents = JSON.stringify({ frames, contact, freight, belts, cassettes, landing, prints, proofs, claims, reader, backstop, shutters, glass });
if (process.argv.includes('--verify')) {
	assert.ok(PNG.sync.read(readFileSync(path)).data.equals(sheet.data));
	assert.equal(readFileSync(manifest, 'utf8').trim(), contents);
} else {
	writeFileSync(path, PNG.sync.write(sheet));
	writeFileSync(manifest, contents + '\n');
}
