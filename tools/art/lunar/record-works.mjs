// A deterministic review cut. Only the playhead and the caption change here.
// Start the study Vite server first. Use --proof for one still per scene.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
const proof = process.argv.includes('--proof');
const fps = 30;
const returns = process.argv.includes('--returns');
try {
	const p = await browser.newPage();
	await p.goto((process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-works', {
		waitUntil: 'networkidle',
	});
	const lengths = await p.evaluate(async (returns) => {
		const { shifts } = await import('/src/lib/pallet/works/catalog.ts');
		const { Playback, timestamp } = await import('/src/lib/pallet/works/playback.ts');
		const { worksArt, printFloor } = await import('/src/lib/pallet/works/floor.ts');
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
	}, returns);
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
						returns ? '../../../docs/game/recordings/returns.mp4' : '../../../docs/game/recordings/works.mp4',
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
					[i, proof ? (returns ? 0.94 : 0.46) : j / (frames - 1)],
				);
				const bytes = Buffer.from(data, 'base64');
				if (proof) writeFileSync((returns ? '/tmp/works-return' : '/tmp/works-proof') + i + '.png', bytes);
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
