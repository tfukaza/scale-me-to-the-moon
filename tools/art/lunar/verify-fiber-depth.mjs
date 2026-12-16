// Pixel-for-pixel desktop comparison using the same glass, pulse, severed
// tips and loss burst as the floor. The down-right segment is in front.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { site } from './campaign-site.mjs';

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1360, height: 810 }, deviceScaleFactor: 1.25 });
	await page.routeWebSocket('**/*', () => {});
	await page.goto(site + '/workshops/eclipse-relay', { waitUntil: 'networkidle' });
	const result = await page.evaluate(async () => {
		const { ethernetArt } = await import('/src/lib/factory/ethernet-jack.ts');
		const { fiber } = await import('/src/lib/pallet/fiber.ts');
		const { crossingDepth } = await import('/src/lib/pallet/works/fiber-depth.ts');
		const { paintPacketBurst } = await import('/src/lib/pallet/works/packet-burst.ts');
		const all = {};
		await Promise.all(ethernetArt.map(async url => {
			const image = new Image();
			image.src = url;
			await image.decode();
			all[url] = image;
		}));
		const art = document.createElement('canvas');
		art.width = 160;
		art.height = 120;
		const c = art.getContext('2d', { willReadFrequently: true });
		c.imageSmoothingEnabled = false;
		const paths = [
			[{ x: 32, y: 32 }, { x: 128, y: 88 }],
			[{ x: 32, y: 88 }, { x: 128, y: 32 }],
		];
		const cables = paths.map((path, i) => fiber(c, all, i ? '#bda89e' : '#5ce3bb', path));
		const painters = cables.map(line => line.switchable());
		const read = () => new Uint32Array(c.getImageData(0, 0, art.width, art.height).data.buffer);
		function scene(future, order) {
			const dynamic = new Map(), fixed = new Map();
			for (const i of order) {
				if (future.includes(i)) dynamic.set(i, painters[i]);
				else fixed.set(i, pen => cables[i].install(pen));
			}
			const depth = crossingDepth(paths, [0, 1], fixed, dynamic, art.width, art.height);
			return (cut = -1, pulse = -1, burst = -1) => {
				c.clearRect(0, 0, art.width, art.height);
				const broken = id => cut === id;
				for (const [i, draw] of fixed) {
					const behind = depth.clip(c, i);
					draw(c);
					if (behind) c.restore();
				}
				for (const [i, draw] of dynamic) {
					const behind = depth.clip(c, i, broken);
					draw(c, broken(i));
					if (behind) c.restore();
				}
				if (pulse >= 0) {
					const behind = depth.clip(c, pulse, broken);
					cables[pulse].pulse(c, 2);
					if (behind) c.restore();
				}
				if (burst >= 0) {
					const behind = depth.clip(c, burst, broken);
					const p = cables[burst].impact(false);
					paintPacketBurst(c, p.x, p.y, 80, false);
					if (behind) c.restore();
				}
				return read();
			};
		}
		// Paint each strand in isolation or in the known rear-to-front
		// order. This reference never uses a crossing mask.
		function reference(order, cut = -1) {
			c.clearRect(0, 0, art.width, art.height);
			for (const i of order) {
				if (i === cut) painters[i](c, true);
				else cables[i].install(c);
			}
			return read();
		}
		const diff = (a, b, mask) => a.reduce((sum, v, i) => sum + Number(v !== b[i] && (!mask || !!mask[i])), 0);
		const base = reference([1, 0]);
		const front = reference([0]);
		const intact = [], cuts = [];
		for (const order of [[0, 1], [1, 0]]) {
			for (const future of [[], [0], [1], [0, 1]]) {
				const draw = scene(future, order);
				intact.push(diff(base, draw()));
				for (const i of future) cuts.push(diff(reference([1, 0], i), draw(i)));
				intact.push(diff(base, draw())); // rewind
			}
		}
		// Spread six up-going lanes under six down-going lanes. The
		// farthest two intersections are outside the old center mask.
		const { planFibers, fiberColors } = await import('/src/lib/pallet/works/fiber-bundles.ts');
		const ids = Array.from({ length: 12 }, (_, i) => i);
		const colors = ids.map(i => fiberColors[i % fiberColors.length]);
		const bank = planFibers(ids.map(i => paths[i < 6 ? 0 : 1]), colors, ids);
		const leads = bank.paths.map((p, i) => fiber(c, all, colors[i], p));
		const fixed = new Map(ids.map(i => [i, pen => leads[i].install(pen)]));
		const depth = crossingDepth(bank.paths, ids, fixed, new Map(), art.width, art.height);
		c.clearRect(0, 0, art.width, art.height);
		for (const lead of leads.slice(0, 6)) lead.install(c);
		const upper = read();
		for (const i of ids.slice(6)) {
			const behind = depth.clip(c, i);
			leads[i].install(c);
			if (behind) c.restore();
		}
		const installed = read();
		for (const i of ids.slice(6)) {
			const behind = depth.clip(c, i);
			for (let t = 0; t <= 4; t += 0.25) leads[i].pulse(c, t);
			if (behind) c.restore();
		}
		const lit = read();
		// Tight S bends can swap front and rear twice within one mask.
		// Compare actual full-room coverage against all leads before clipping.
		const { relayLab } = await import('/src/lib/pallet/works/eclipse-relay.ts');
		const { Playback } = await import('/src/lib/pallet/works/playback.ts');
		const { geometry } = await import('/src/lib/pallet/works/floor.ts');
		const { loom } = await import('/src/lib/pallet/works/loom.ts');
		const { buildingTiles } = await import('/src/lib/pallet/works/workshop-deck.ts');
		const { cableKey } = await import('/src/lib/pallet/works/cable-key.ts');
		const lab = relayLab[0], { pads, sockets, site } = lab.card;
		const { wires } = new Playback(lab, sockets.map(() => 1));
		const { b, positions } = geometry(1440, 900, 1.25, pads.length, false, true, false, undefined, false, [], false, 0, site);
		const tasks = new Set(pads.flatMap((pad, i) => buildingTiles(pad) === 2 ? [i] : []));
		const routes = loom(b.w, b.h, positions, wires, undefined, undefined, tasks);
		const keys = wires.map(([i, j]) => cableKey(i, j));
		const physical = planFibers(routes, keys.map(() => fiberColors[1]), keys);
		const room = document.createElement('canvas');
		room.width = b.w;
		room.height = b.h;
		const pen = room.getContext('2d', { willReadFrequently: true });
		pen.imageSmoothingEnabled = false;
		const installedLeads = new Map();
		for (const [i, path] of physical.paths.entries()) {
			const lead = fiber(pen, all, fiberColors[1], path);
			installedLeads.set(keys[i], ctx => lead.install(ctx));
			lead.install();
		}
		const coverage = () => pen.getImageData(0, 0, b.w, b.h).data;
		const expected = coverage();
		const crossings = crossingDepth(physical.paths, keys, installedLeads, new Map(), b.w, b.h);
		pen.clearRect(0, 0, b.w, b.h);
		for (const [key, install] of installedLeads) {
			const behind = crossings.clip(pen, key);
			install(pen);
			if (behind) pen.restore();
		}
		const actual = coverage();
		let holes = 0;
		for (let i = 3; i < expected.length; i += 4) {
			if (expected[i] > 235 && actual[i] === 0) holes++;
		}
		const draw = scene([0, 1], [0, 1]);
		return {
			leads: installedLeads.size, holes,
			bankOverlap: diff(upper, installed, upper), bankPulseOverlap: diff(upper, lit, upper),
			bankRearPulse: diff(installed, lit),
			intact: Math.max(...intact), cuts: Math.max(...cuts),
			frontPulse: diff(base, draw(-1, 0), front),
			rearPulse: diff(base, draw(-1, 1)), pulseOverlap: diff(base, draw(-1, 1), front),
			frontBurst: diff(draw(0), draw(0, -1, 0)),
			rearBurst: diff(draw(1), draw(1, -1, 1)), burstOverlap: diff(draw(1), draw(1, -1, 1), front),
		};
	});
	console.log(result);
	assert.equal(result.leads, 168);
	assert.equal(result.holes, 0);
	for (const key of ['intact', 'cuts', 'pulseOverlap', 'burstOverlap', 'bankOverlap', 'bankPulseOverlap']) assert.equal(result[key], 0, key);
	for (const key of ['frontPulse', 'rearPulse', 'frontBurst', 'rearBurst', 'bankRearPulse']) assert.ok(result[key] > 0, key);
} finally {
	await browser.close();
}
