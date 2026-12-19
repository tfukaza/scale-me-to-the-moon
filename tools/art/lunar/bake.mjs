import {
	links,
	rise,
	nodePitch,
	fiberManifest,
	projectPoint,
	sqliteMount,
	rabbitLift,
	rimHeight,
	rollerHeight,
	queueSlots,
	pickupLenses,
	gatePose,
	brokerShutter,
} from './infrastructure.js';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { artStudio, colors, detailed, enamel, bayer, nearest } from './studio.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
const out = '../../../app/static/lunar/';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
	const page = await artStudio(browser);
	const tiers = [1, 2, 3, 4];
	const stack = (name) => tiers.map((tier) => (tier === 1 ? name : name + tier));
	const names = [
		'tile',
		'pad',
		...Object.keys(links),
		'client',
		'rabbitmq',
		'celery',
		'celeryReturn',
		'sqlite',
		...stack('nodejs'),
		'nodeLoop',
		'nodeLoopReturn',
		...stack('postgresql'),
		'tileE',
		'tileS',
		'tileES',
		'receive',
		'sqliteRead',
		...stack('postgresRead'),
		'rabbitRail',
		'rabbitIn',
		'rabbitOut',
	];
	const strokes = 12;
	const crate = { size: 24, origin: [12, 16] };
	// Top half holds the shared wood and bottom half the lit tape mask.
	// The two last columns are the raw and flat idle comparisons.
	const strip = new PNG({ width: crate.size * (strokes + 3), height: crate.size * 2 });
	// Two static layers and one moving bay for each face of the priority
	// queue. The chassis, crate strip and cable mounts are shared with FIFO.
	const rim = {
		bodyY: projectPoint(0, 0, rabbitLift)[1],
		trackY: projectPoint(0, 0, rimHeight - rollerHeight)[1],
		height: 88,
		originY: 48,
		gate: {
			size: 28,
			originY: 16,
			lenses: pickupLenses(),
			lift: Array.from({ length: strokes + 1 }, (_, i) => projectPoint(0, 0, gatePose(i).height)[1]),
		},
	};
	const rimSheet = new PNG({ width: 480, height: 2 * (rim.height + rim.gate.size) });
	const rimParts = ['rabbitRim', 'rabbitGuard', 'rabbitLeft', 'rabbitRight'];
	async function render(key, phase, study = false) {
		// The press and carousel use two rows so the lifts have enough
		// in-between poses at game speed. Column zero remains the rest pose.
		const returning = key.endsWith('Return');
		const model = key.replace(/Return$|\d+$/, '');
		if (returning && phase) phase += strokes;
		const tier = Number(key.match(/\d+$/)?.[0]) || (study && model === 'sqlite' ? 2 : 1);
		const data = await page.evaluate(
			async (args) => (await import('/models.js')).render(...args),
			[model, tier, phase, study],
		);
		return PNG.sync.read(Buffer.from(data, 'base64'));
	}

	for (const [key, phase, file = key] of [
		['rabbitmq', 0],
		['rabbitIn', 6],
		['rabbitOut', 6],
		['rabbitPriority', 4],
		['client', 9],
		['celery', 10],
		['nodejs2', 7],
		['postgresql', 0, 'postgresIdle'],
		['postgresql', 6],
		['postgresRead', 6],
		['sqlite', 4],
	]) {
		const cropped = new PNG({ width: 1248, height: 1248 });
		PNG.bitblt(await render(key, phase, true), cropped, 16, 16, 1248, 1248, 0, 0);
		writeFileSync(out + file + '.png', PNG.sync.write(cropped));
	}

	const atlas = new PNG({ width: (strokes + 1) * 160, height: names.length * 160 });
	const sheet = new PNG({ width: 480, height: atlas.height });
	for (const [row, key] of [...names, 'crate', ...rimParts].entries()) {
		const packet = key === 'crate';
		const rimPart = rimParts.indexOf(key);
		const machine =
			!key.startsWith('tile') && !packet && key !== 'pad' && !(key in links) && !key.startsWith('rabbit');
		const palette = machine ? enamel : key.startsWith('tile') ? colors : detailed;
		const moving =
			rimPart >= 0
				? rimPart >= 2
				: (machine && !key.startsWith('nodejs')) || (key.startsWith('rabbit') && key !== 'rabbitRail') || packet;
		for (let state = 0; state <= (moving ? strokes : 0); state++) {
			const src = await render(key, state);
			const mask = packet ? await render('crateMask', state) : null;
			if (!state && mask) {
				const sample = new PNG({ width: 192, height: 384 });
				PNG.bitblt(src, sample, 544, 736, 192, 192, 0, 0);
				PNG.bitblt(mask, sample, 544, 736, 192, 192, 0, 192);
				writeFileSync(out + 'crate-study.png', PNG.sync.write(sample));
			}
			if (key === 'fiberNorth') {
				const sample = new PNG({ width: 920, height: 400 });
				PNG.bitblt(src, sample, 180, 584, 920, 400, 0, 0);
				writeFileSync(out + 'fiber.png', PNG.sync.write(sample));
			}
			const scale = src.width / 160;
			let filled = false;
			for (let y = 0; y < 160; y++)
				for (let x = 0; x < 160; x++) {
					const a = [0, 0, 0, 0];
					let tape = 0,
						shade = 0;
					for (let j = 0; j < scale; j++)
						for (let i = 0; i < scale; i++) {
							const p = ((y * scale + j) * src.width + x * scale + i) * 4;
							if (mask && mask.data[p]) {
								tape++;
								shade += mask.data[p];
							}
							for (let k = 0; k < 4; k++) a[k] += src.data[p + k] / (scale * scale);
						}
					if (a[3] < 128) continue;
					if (x === 0 || y === 0 || x === 159 || y === 159)
						throw new Error(`${key} frame ${state} reaches the sprite boundary at ${x},${y}`);
					filled = true;
					const quant = (d) => nearest(a, palette, d);
					const p = ((row * 160 + y) * 480 + x) * 4;
					const pixel = quant(
						(bayer[(y % 4) * 4 + (x % 4)] - 7.5) * (key.startsWith('tile') ? 0.15 : row === 1 ? 0.55 : 1.2),
					);
					if (rimPart >= 0) {
						const gate = rimPart >= 2;
						const w = gate ? rim.gate.size : 160;
						const h = gate ? w : rim.height;
						const u = x - 80 + w / 2,
							v = y - 110 + (gate ? rim.gate.originY : rim.originY);
						if (u < 0 || u >= w || v < 0 || v >= h) throw new Error(key + ' outside rim sheet');
						const top = gate ? 2 * rim.height + (rimPart - 2) * h : rimPart * h;
						const put = (col, rgba) => rimSheet.data.set(rgba, ((v + top) * rimSheet.width + u + col * w) * 4);
						put(gate ? state : 2, pixel);
						if (!state) {
							put(gate ? strokes + 1 : 0, [...a.slice(0, 3), 255]);
							put(gate ? strokes + 2 : 1, quant(0));
						}
						continue;
					}
					if (packet) {
						const u = x - 80 + crate.origin[0],
							v = y - 110 + crate.origin[1];
						if (Math.min(u, v) < 0 || Math.max(u, v) >= crate.size) throw new Error('Crate outside strip');
						const tint = tape >= (scale * scale) / 2 ? Math.round(shade / tape) : 0;
						const put = (column, rgba, luma) => {
							const offset = (v * strip.width + column * crate.size + u) * 4;
							strip.data.set(rgba, offset);
							strip.data.set([luma, luma, luma, 255], offset + strip.width * crate.size * 4);
						};
						const step = (d) => Math.min(255, Math.round((tint + d) / 32) * 32);
						put(state, pixel, step(bayer[(y % 4) * 4 + (x % 4)] * 2 - 15));
						if (!state) {
							put(strokes + 1, [...a.slice(0, 3), 255], tint);
							put(strokes + 2, quant(0), step(0));
						}
						continue;
					}
					atlas.data.set(pixel, ((row * 160 + y) * atlas.width + x + 160 * state) * 4);
					if (!state) {
						sheet.data.set([...a.slice(0, 3), 255], p);
						sheet.data.set(quant(0), p + 640);
						sheet.data.set(pixel, p + 1280);
					}
				}
			if (!filled) throw new Error(`${key} frame ${state} is empty`);
		}
	}
	for (const [file, img] of [
		['atlas', atlas],
		['comparison', sheet],
		['crate-strip', strip],
		['rabbit-rim', rimSheet],
	])
		writeFileSync(out + file + '.png', PNG.sync.write(img));
	writeFileSync(
		'../../../app/src/lib/factory/lunar-atlas.json',
		JSON.stringify(
			{
				names,
				crate,
				rim,
				nodeOffsets: tiers.map((tier) => projectPoint(0, 0, nodePitch * (tier - 1))[1]),
				size: 160,
				origin: [80, 110],
				rise,
				strokes,
				sorterOpen: brokerShutter.lastIndexOf(1),
				fibers: fiberManifest(),
				inlet: projectPoint(-37, 42, rollerHeight),
				corner: projectPoint(42, 42, rollerHeight),
				outlet: projectPoint(42, -37, rollerHeight),
				attachment: projectPoint(sqliteMount.x, sqliteMount.z, 0),
				// Project the two foundation lanes with the model camera.
				track: queueSlots.map(([x, z]) => projectPoint(x, z, rollerHeight)),
			},
			null,
			2,
		) + '\n',
	);
} finally {
	await browser.close();
}
