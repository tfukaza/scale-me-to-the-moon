// A deterministic review cut. Only the playhead and the caption change here.
// Start the study Vite server first. Use --proof for one still per scene.
import { chromium } from 'playwright';
import { fps } from './capture-rate.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
const proof = process.argv.includes('--proof');
const models = process.argv.includes('--models');
const kits = process.argv.includes('--kits');
const returns = process.argv.includes('--returns');
try {
	const p = await browser.newPage();
	await p.goto((process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-works', {
		waitUntil: 'networkidle',
	});
	const mode = models ? 'models' : kits ? 'kits' : returns ? 'returns' : 'works';
	const lengths = await p.evaluate(async (mode) => {
		const models = mode === 'models',
			kits = mode === 'kits' || models,
			returns = mode === 'returns';
		const { shifts, experiments, extras } = await import('/src/lib/pallet/works/catalog.ts');
		const { Playback, timestamp } = await import('/src/lib/pallet/works/playback.ts');
		const { worksArt, printFloor, examine } = await import('/src/lib/pallet/works/floor.ts');
		const { board } = await import('/src/lib/pallet/scene.ts');
		const art = await worksArt();
		await document.fonts.load('16px "Super Pixel Bitmap"');
		const out = document.createElement('canvas');
		out.width = 960;
		out.height = 540;
		const c = out.getContext('2d');
		c.imageSmoothingEnabled = false;
		const b = board(960, 422);
		const segments = [
			[
				'catalog/2',
				[2, 0],
				4,
				0,
				155,
				'Catalog   /   Bypass',
				'20 connections. Pallet 20 spends 108 ms waiting inside PostgreSQL.',
			],
			[
				'catalog/2',
				[2, 2],
				4,
				0,
				155,
				'Catalog   /   PgBouncer',
				'4 connections. The same pallet now waits 108 ms at the pool in Node.js.',
			],
			[
				'dispatch/1',
				[1, 1, 0],
				5,
				350,
				8400,
				'Dispatch   /   Two rush turns, one routine',
				'The same two workers meet both pickups. Watch the orange-taped parcels.',
			],
			[
				'premiere/2',
				[1, 0, 1, 1, 1],
				4,
				0,
				4600,
				'Premiere   /   Private output',
				'The public inlet fails at 2 s. Both encoders can still reach S3.',
			],
			[
				'breaking-news/3',
				[1, 1, 1, 1],
				5,
				0,
				466,
				'Breaking news   /   Write lease',
				'Reject the isolated edit. After writer loss, wait 60 ms to take the lease.',
			],
			[
				'celebrity/2',
				[2, 1, 2, 0],
				5,
				0,
				4300,
				'Landing day   /   Split by audience',
				'Copy posts for small groups. Read the big publisher directly.',
			],
		];
		const clips = segments.map(([key, pins, seconds, start, end, title, note]) => {
			const shift = shifts.find((s) => s.key === key);
			const play = new Playback(shift, pins);
			if (play.passed !== (pins[0] !== 2 || key !== 'catalog/2' || pins[1] !== 0))
				throw Error('Fixture changed ' + key);
			const coords = {
				3: [
					[152, 213],
					[480, 314],
					[800, 180],
				],
				4: [
					[130, 219],
					[401, 256],
					[736, 128],
					[785, 325],
				],
				5: [
					[116, 220],
					[335, 218],
					[574, 126],
					[581, 331],
					[830, 230],
				],
			}[shift.card.pads.length].map(([x, y]) => ({ x, y }));
			const scene = document.createElement('canvas');
			const render = printFloor(scene, b, coords, art, play);
			return { play, render, scene, coords, seconds, start, end, title, note };
		});
		function text(label, x, y, px, color, center = false) {
			c.font = px + 'px "Super Pixel Bitmap"';
			c.fillStyle = color;
			const w = Math.ceil(c.measureText(label).width);
			if (center) {
				x -= Math.floor(w / 2);
				c.fillStyle = '#132331';
				c.fillRect(x - 8, y - px - 3, w + 16, px + 10);
				c.fillStyle = color;
			}
			if (x < 0 || x + w >= 960) throw Error('Caption too long ' + label);
			c.fillText(label, x, y);
		}
		if (kits) {
			const launch = experiments[1],
				twin = experiments[2],
				spare = extras.get(twin),
				surge = extras.get(launch);
			const orange = experiments[3],
				engine = extras.get(orange);
			const scenes = (
				models
					? [
							[
								orange,
								[0, 0, 1],
								false,
								104,
								194,
								'Orange cones   /   Embedded parts',
								'Two copied cones and two index updates. Saving one change takes 51 ms.',
							],
							[
								orange,
								[1, 0, 0],
								false,
								104,
								336,
								'Orange cones   /   Linked cones',
								'The edit takes 15 ms. Scanning all six blueprints pushes the last reply to 108 ms.',
							],
							[
								orange,
								[1, 0, 1],
								true,
								0,
								332,
								'Orange cones   /   Index the cone key',
								'Four models now have orange cones. The slowest of four replies takes 92 ms.',
							],
							[
								engine,
								[0, 1, 2],
								true,
								0,
								332,
								'Engine recall   /   Index the engine key',
								'This time the engines change. The cone stays in each blueprint.',
							],
						]
					: [
							[
								launch,
								[62, 1, 0, 0],
								false,
								155,
								985,
								'Launch window   /   One empty socket',
								'Five parts were packed early. Nobody fetched the nose cone.',
							],
							[
								launch,
								[62, 1, 1, 0],
								true,
								155,
								1100,
								'Launch window   /   A complete box',
								'Green lights show five saved parts. Blue marks a clone made on request.',
							],
							[
								surge,
								[46, 1, 17, 1],
								false,
								1890,
								2820,
								'A bigger fleet   /   Old stock',
								'The nose cone changed. The CDN still returns the previous revision.',
							],
							[
								surge,
								[46, 1, 17, 2],
								true,
								1890,
								2820,
								'A bigger fleet   /   Purge on change',
								'Four saved parts, one fresh master and one shared copy.',
							],
							[
								twin,
								[0, 0],
								false,
								0,
								216,
								'Twin engines   /   Match positions',
								'The first tank meets the first nozzle. Their connectors disagree.',
							],
							[
								twin,
								[1, 1],
								false,
								0,
								296,
								'Twin engines   /   One stamp on every part',
								'Four possible pairs. Two engines fit but the order contains two extras.',
							],
							[
								twin,
								[2, 2],
								true,
								0,
								216,
								'Twin engines   /   Match connectors',
								'Two compatible engines arrive despite reversed input order.',
							],
							[
								spare,
								[2],
								false,
								0,
								285,
								'The spare nozzle   /   Connector alone',
								'Diamond connectors agree. The batch stripes differ.',
							],
							[
								spare,
								[4],
								false,
								0,
								285,
								'The spare nozzle   /   Stripes alone',
								'The same spare now meets the wrong tank.',
							],
							[
								spare,
								[6],
								true,
								0,
								245,
								'The spare nozzle   /   Compound key',
								'Two gauges keep both engines and leave the spare nozzle behind.',
							],
						]
			).map(([shift, pins, expected, start, end, title, note]) => {
				const play = new Playback(shift, pins);
				if (play.passed !== expected) throw Error('Changed kit fixture ' + title);
				const coords = [
					[120, 224],
					[420, 198],
					[137, 414],
					[405, 417],
					[770, 415],
					[772, 186],
				].map(([x, y]) => ({ x, y }));
				const joint = shift === twin || shift === spare;
				if (joint || models) coords.splice(2, 4, { x: 769, y: 166 }, { x: 800, y: 395 });
				const scene = document.createElement('canvas');
				const render = printFloor(scene, board(960, 530), coords, art, play);
				const box = document.createElement('canvas');
				box.width = 320;
				box.height = 108;
				const upstream = models || shift === spare ? 3 : joint ? 2 : shift === launch ? 2 : 5;
				return { play, scene, coords, render, box, upstream, start, end, title, note };
			});
			window.capture = (index, f) => {
				const { play, scene, coords, render, box, upstream, start, end, title, note } = scenes[index];
				// Hold the first incompatible pair briefly after the ram recoils.
				const reject = play.receipt.marks[play.problem];
				const hold = reject?.pair ? reject.at + 33 : undefined;
				const speed = !models && index === 1 ? 0.53 : 0.81;
				let t = f / speed;
				if (hold !== undefined) {
					const stop = (hold - start) / (end - start);
					t = t < stop * 0.74 ? t / 0.74 : Math.max(stop, (t - 0.26) / 0.74);
				}
				const time = Math.round(start + Math.min(1, t) * (end - start));
				play.seek(time);
				render(time, false);
				const saved = models
					? index === 0 || time < 210 || f < 0.62
					: index === 1 && f < 0.75 && !!play.stations[0].last?.stored;
				examine(box, art, play, time, false, saved);
				c.fillStyle = '#0c151f';
				c.fillRect(0, 0, 960, 540);
				text(title, 18, 31, 20, '#f2e1be');
				text(timestamp(time), 824, 31, 15, '#9fcfef');
				for (const [i, pad] of [upstream, 1, 0].entries()) {
					const { x, y } = coords[pad];
					const dy = pad === 0 ? 213 : models && pad === 3 ? 127 : 144;
					c.drawImage(scene, x - 79, y - dy, 158, 119, 320 * i + 2, 48, 316, 238);
					text(play.shift.card.pads[pad].name, i * 320 + 160, 275, 13, '#f2e1be', true);
				}
				c.drawImage(box, 4, 288, 640, 216);
				const m = play.stations[0].last;
				const state = play.currentPair?.pair
					? 'At the press'
					: models
						? play.edit
							? 'Writing'
							: saved
								? 'Blueprint rows'
								: 'Delivery'
						: saved
							? 'Saved box'
							: m?.slip
								? m.slip.complete
									? m.slip.late
										? 'Late'
										: 'Complete'
									: 'Check contents'
								: 'Blueprint';
				text(state, 664, 336, 18, !m?.slip ? '#9fcfef' : m.slip.complete ? '#a3ecce' : '#ff9986');
				if (models) {
					const details = (
						play.edit?.text ?? (saved ? (m?.models ?? play.preview.models).description : m.text)
					).split(' · ');
					for (const [i, label] of details.slice(0, 6).entries()) text(label, 664, 365 + i * 24, 13, '#e2ecf3');
				} else if (m?.slip) {
					const details = (saved ? m.stored.text : m.text).split(' · ');
					for (const [i, label] of details.slice(0, 6).entries()) text(label, 664, 365 + i * 24, 13, '#e2ecf3');
				} else if (play.currentPair?.pair) {
					for (const [i, label] of play.currentPair.text.split(' · ').entries())
						text(label, 664, 365 + i * 24, 13, '#e2ecf3');
				} else text('Waiting for a reply', 664, 373, 13, '#e2ecf3');
				text(
					!models && saved
						? 'Before the request, five slots are already filled. The nose cone is still open.'
						: note,
					18,
					524,
					15,
					'#f3c975',
				);
				c.fillStyle = '#f2c276';
				c.fillRect(0, 537, Math.floor((960 * (index + f)) / scenes.length), 3);
				return out.toDataURL().split(',')[1];
			};
			return scenes.map(() => (models ? 6 : 5));
		}
		if (returns) {
			// Compare the same customer gantry. Use only integral magnification
			// and a shared clock within each pair, without redrawing the results.
			const pairs = [
				[
					'celebrity/2',
					'Landing day   /   Did the right boxes arrive?',
					730,
					1170,
					['Read every author', [0, 0, 0, 0], 'All ten arrive. Reader 3 misses the deadline.'],
					['Read the small lists alone', [2, 1, 4, 0], 'The 256-follower publisher has no route.'],
				],
				[
					'celebrity/2',
					'Landing day   /   The publisher just posted again',
					2520,
					2880,
					['Keep the cached copy', [2, 1, 2, 1], 'Redis still holds #9. The new #11 is missing.'],
					['Purge on publication', [2, 1, 2, 2], 'Eight list entries and two direct matches.'],
				],
				[
					'history-store/3',
					'Activity history   /   Five days into a new month',
					0,
					92,
					['Read one partition', [2, 1, 0], 'Five events arrived. Five seats stay empty.'],
					['Fill the page', [2, 1, 1], 'Five more come from the previous month.'],
				],
			].map(([key, title, start, end, ...sides]) => {
				const shift = shifts.find((s) => s.key === key);
				return {
					title,
					start,
					end,
					sides: sides.map(([label, pins, caption]) => {
						const play = new Playback(shift, pins);
						const scene = document.createElement('canvas');
						const coords = clips.find((c) => c.coords.length === shift.card.pads.length).coords;
						const render = printFloor(scene, b, coords, art, play);
						return { label, caption, scene, render, play, point: coords[0] };
					}),
				};
			});
			window.capture = (index, f) => {
				const { title, start, end, sides } = pairs[index];
				const t = Math.round(start + Math.min(1, f / 0.82) * (end - start));
				c.fillStyle = '#0c151f';
				c.fillRect(0, 0, 960, 540);
				text(title, 18, 33, 20, '#f2e1be');
				text(timestamp(t), 813, 32, 15, '#9fcfef');
				for (const [i, side] of sides.entries()) {
					const { label, caption, scene, render, play, point } = side;
					play.seek(t);
					render(t, false);
					const x = 240 + 480 * i;
					text(label, x, 74, 16, '#b2d9f8', true);
					c.drawImage(scene, point.x - 108, point.y - 208, 216, 181, x - 216, 94, 432, 362);
					const m = play.stations[0].last;
					let summary = 'Awaiting reply';
					if (m?.slip)
						summary = m.text
							.split(' · ')
							.slice(0, m.slip.late ? 4 : 3)
							.join(' · ');
					text(summary, x, 484, 14, m?.slip?.late || (m?.slip && !m.slip.complete) ? '#ff9986' : '#a3ecce', true);
					text(caption, x, 517, 13, '#f2e1be', true);
				}
				return out.toDataURL().split(',')[1];
			};
			return [6, 6, 6];
		}
		window.capture = (index, f) => {
			const { play, render, scene, coords, start, end, title, note } = clips[index];
			const time = Math.min(play.receipt.duration, start + Math.min(1, f * 1.06) * (end - start));
			play.seek(time);
			render(time, false);
			c.fillStyle = '#0c151f';
			c.fillRect(0, 0, 960, 540);
			c.drawImage(scene, 0, 50);
			text(title, 18, 32, 20, '#f2e1be');
			text(timestamp(time), 790, 32, 15, '#9fcfef');
			for (const [i, { x, y }] of coords.entries()) {
				const m = play.stations[i];
				text(play.shift.card.pads[i].name, x, y + 106, 13, m.reject || m.loss ? '#ff9986' : '#f3e3cb', true);
			}
			const slip = play.receipt.marks[play.at(time)];
			if (slip) {
				let s = play.shift.card.pads[slip.pad].name + '   /   ' + slip.text;
				if (s.length > 103) s = s.slice(0, 102) + '…';
				text(s, 18, 496, 13, '#b5c7d3');
			}
			text(note, 18, 524, 16, '#f3c975');
			c.fillStyle = '#f2c276';
			c.fillRect(0, 537, Math.floor((960 * (index + f)) / clips.length), 3);
			return out.toDataURL().split(',')[1];
		};
		return clips.map((c) => c.seconds);
	}, mode);
	const encoder = proof
		? null
		: spawn(
				'ffmpeg',
				[
					'-loglevel',
					'error',
					'-y',
					'-f',
					'image2pipe',
					'-framerate',
					String(fps),
					'-vcodec',
					'png',
					'-i',
					'pipe:0',
					'-vf',
					'scale=1920:1080:flags=neighbor',
					'-an',
					'-c:v',
					'libx264',
					'-preset',
					'fast',
					'-crf',
					'15',
					'-pix_fmt',
					'yuv420p',
					'-movflags',
					'+faststart',
					resolve(
						import.meta.dirname,
						models
							? '../../../docs/game/recordings/blueprints.mp4'
							: kits
								? '../../../docs/game/recordings/kits.mp4'
								: returns
									? '../../../docs/game/recordings/returns.mp4'
									: '../../../docs/game/recordings/works.mp4',
					),
				],
				{ stdio: ['pipe', 'ignore', 'inherit'] },
			);
	const result = encoder && once(encoder, 'exit');
	try {
		for (const [i, length] of lengths.entries()) {
			const frames = proof ? 1 : length * fps;
			for (let j = 0; j < frames; j++) {
				const data = await p.evaluate(
					([i, t]) => window.capture(i, t),
					[i, proof ? (models || kits || returns ? 0.94 : 0.46) : j / (frames - 1)],
				);
				const bytes = Buffer.from(data, 'base64');
				if (proof)
					writeFileSync(
						(models
							? '/tmp/works-models'
							: kits
								? '/tmp/works-kits'
								: returns
									? '/tmp/works-return'
									: '/tmp/works-proof') +
							i +
							'.png',
						bytes,
					);
				else if (!encoder.stdin.write(bytes)) await once(encoder.stdin, 'drain');
			}
		}
	} finally {
		encoder?.stdin.end();
	}
	if (result) assert.equal((await result)[0], 0);
} finally {
	await browser.close();
}
