// Render actual campaign replays on the shared art grid. Seek the existing
// playhead for a deterministic camera cut. No synthetic machine events.
import { chromium } from 'playwright';
import { recordingLayouts } from './recording-layouts.mjs';
import { site } from './campaign-site.mjs';
import { fps } from './capture-rate.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const output = resolve(import.meta.dirname, '../../../docs/game/recordings/flight-workshop.mp4');
const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await page.goto(site + '/campaign', {
		waitUntil: 'networkidle',
	});
	const cuts = await page.evaluate(async (layouts) => {
		const dir = '/src/lib/pallet/works/';
		const { workshopBoards } = await import(dir + 'workshop-boards.ts');
		const { Playback } = await import(dir + 'playback.ts');
		const { board } = await import('/src/lib/pallet/scene.ts');
		const { printFloor, worksArt } = await import(dir + 'floor.ts');
		const art = await worksArt();
		const w = 800,
			h = 450;
		const screen = document.createElement('canvas');
		screen.width = w;
		screen.height = h;
		const ctx = screen.getContext('2d');
		ctx.imageSmoothingEnabled = false;
		await document.fonts.load('16px "Super Pixel Bitmap"');
		function caption(txt, x, y, size = 15, tone = '#d6dcd8', align = 'left') {
			ctx.font = size + 'px "Super Pixel Bitmap"';
			ctx.textAlign = align;
			ctx.fillStyle = tone;
			ctx.fillText(txt, x, y);
		}
		const frames = [
			[
				'first-server/1',
				0,
				68,
				'01   /   Store',
				'Save the new nozzle. The dock prints a receipt after the write.',
			],
			[
				'first-server/1',
				74,
				140,
				'02   /   Clone',
				'An empty tray comes back full. The master stays on the shelf.',
			],
			[
				'edge-cdn/2',
				0,
				110,
				'03   /   CDN',
				'The first read fills the cache. The next copy comes from the edge.',
			],
			[
				'morning-edition/2',
				0,
				159,
				'04   /   Replica',
				'Public reads use the replica. The editor needs the latest kit.',
			],
			[
				'dispatch/1',
				0,
				5400,
				'05   /   RabbitMQ',
				'Two nozzle turns, one tank turn. Both presses share the queue.',
			],
		].map(([key, start, end, title, note]) => {
			const shift = workshopBoards.find((s) => s.key === 'kits/' + key);
			const play = new Playback(shift, layouts[key]);
			if (!play.passed) throw Error(key);
			const field = document.createElement('canvas');
			const coords =
				shift.card.pads.length === 3
					? [
							[140, 165],
							[395, 213],
							[651, 182],
						]
					: [
							[102, 175],
							[308, 196],
							[518, 158],
							[697, 222],
						];
			const render = printFloor(
				field,
				board(w, 324),
				coords.map(([x, y]) => ({ x, y })),
				art,
				play,
			);
			return { play, render, field, coords, start, end, title, note };
		});
		window.expose = ([i, f]) => {
			const { play, render, field, coords, start, end, title, note } = frames[i];
			const t = start + (end - start) * f;
			play.seek(t);
			render(t, false);
			ctx.fillStyle = '#101820';
			ctx.fillRect(0, 0, w, h);
			ctx.drawImage(field, 0, 60);
			caption(title, 22, 36, 21);
			caption('Scale Me to the Moon    /    v0.3', w - 21, 35, 15, '#a5b7c1', 'right');
			for (const [j, [x, y]] of coords.entries()) {
				caption(play.shift.card.pads[j].name, x, y + 117, 14, '#dbe5e6', 'center');
			}
			caption(note, 22, 420, 15);
			caption(Math.round(t) + ' ms', w - 22, 420, 15, '#9cd9c1', 'right');
			ctx.fillStyle = '#86ab9e';
			ctx.fillRect(0, h - 4, Math.floor((w * (i + f)) / frames.length), 4);
			return screen.toDataURL().split(',')[1];
		};
		return frames.length;
	}, recordingLayouts);
	const encoder = spawn(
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
			'scale=1600:900:flags=neighbor',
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
			output,
		],
		{ stdio: ['pipe', 'ignore', 'inherit'] },
	);
	const exit = once(encoder, 'exit');
	try {
		for (let i = 0; i < cuts; i++)
			for (let frame = 0; frame < fps * 5; frame++) {
				const data = await page.evaluate((args) => window.expose(args), [i, frame / (fps * 5 - 1)]);
				if (!encoder.stdin.write(Buffer.from(data, 'base64'))) await once(encoder.stdin, 'drain');
			}
	} finally {
		encoder.stdin.end();
	}
	assert.equal((await exit)[0], 0);
	console.log(output);
} finally {
	await browser.close();
}
