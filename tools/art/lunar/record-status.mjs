// Run the study app on 5197, then node record-status.mjs. Pass --proof
// to inspect the split views as PNGs on stdout. --intake records the refusal comparison.
import { chromium } from 'playwright';
import { fps } from './capture-rate.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const proof = process.argv.includes('--proof');
const intake = process.argv.includes('--intake');
const browser = await chromium.launch();
const page = await browser.newPage();
try {
	await page.goto((process.env.YARD_URL ?? 'http://127.0.0.1:5197') + '/preview/pallet-yard?level=8', {
		waitUntil: 'networkidle',
	});
	const lengths = await page.evaluate(async (intake) => {
		const { assets, board } = await import('/src/lib/pallet/scene.ts');
		const { ProgressRun, progressPlan } = await import('/src/lib/pallet/progress.ts');
		const { progressScene, stations } = await import('/src/lib/pallet/progress-scene.ts');
		const art = await assets();
		await document.fonts.load('16px "Super Pixel Bitmap"');
		const b = board(900, 550);
		const sites = stations(b);
		// Only the check interval changes. Derive the cut points and delay
		// captions from complete reference runs before animating either one.
		function replay(interval, ledger = false) {
			return new ProgressRun(progressPlan, { ticket: 'queued', linked: true, interval, ledger });
		}
		function measure(interval) {
			const run = replay(interval);
			run.advanceTo(run.duration);
			const j = run.jobs[0];
			if (j.latest?.state !== 'Completed' || j.failures || j.unknown) throw Error('No usable completion');
			return { entry: j.queued, commit: j.done, reply: j.observed, delay: Math.round(j.observed - j.ready) };
		}
		const fast = measure(250),
			slow = measure(1200);
		if (fast.commit !== slow.commit || fast.delay > progressPlan.delayMs || slow.delay <= progressPlan.delayMs)
			throw Error('Polling comparison changed');
		const start = Math.floor(fast.entry) - 20;
		const wait = Math.ceil(fast.commit) + 38;
		const caught = Math.ceil(fast.reply) + 93;
		function intakeReel() {
			const busy = replay(10);
			busy.advanceTo(busy.duration);
			const replies = busy.jobs[0].pollLog;
			const i = replies.findIndex((p) => p.refusedBy === 'api');
			const refused = replies[i],
				next = replies[i + 1];
			if (!refused || next.state !== 'Running' || next.at >= refused.at)
				throw Error('Expected a late response from an earlier poll');
			const stop = Math.ceil(refused.reply),
				after = Math.ceil(next.reply);
			return [
				[
					4,
					stop - 48,
					stop,
					'Which machine gets crowded?',
					'The same two jobs arrive. Node.js admits uploads and status checks together.',
					'intake',
				],
				[
					3,
					stop,
					stop,
					'One upload waits. One poll bounces.',
					'Node.js refused the poll sent at ' +
						Math.ceil(refused.at) +
						' ms. The orange upload still has a place.',
					'customer',
				],
				[
					3,
					after,
					after,
					'How did Running arrive so soon?',
					'That reply belongs to a poll sent at ' + Math.ceil(next.at) + ' ms, before the refusal.',
					'customer',
				],
				[
					5,
					after,
					stop + 110,
					'Change only the polling interval',
					'Watch the intake clear on the right. Both customers still learn when printing finishes.',
					'intake',
				],
			];
		}
		const shots = intake
			? intakeReel()
			: [
					[
						3,
						start,
						start + 120,
						'Follow the diamond',
						'Watch the left slot on each rack. Amber means running.',
						'racks',
					],
					[
						3,
						1200,
						1540,
						'One printer, two jobs',
						'The circle waits in RabbitMQ while Celery prints the diamond.',
						'floor',
					],
					[
						3,
						1540,
						wait,
						'Which copy changes first?',
						'Celery saves the result in PostgreSQL. Watch the diamond turn green.',
						'racks',
					],
					[
						2,
						wait,
						wait,
						'Same job, two answers',
						'The print is ready. The customer still sees the previous reply.',
						'racks',
					],
					[
						4,
						wait,
						caught,
						'Checking every 250 ms',
						'The next reply brings the check mark to the customer.',
						'racks',
					],
					[
						4,
						caught,
						Math.ceil(slow.reply) + 150,
						'How long until the customer knows?',
						'After printing, confirmation takes ' +
							fast.delay +
							' ms on the left and ' +
							slow.delay +
							' ms on the right.',
						'compare',
					],
					[
						4,
						wait,
						wait,
						'Rewind   /   One diamond job',
						'Replace keeps the latest status. Append files a receipt for each change.',
						'history',
					],
				];
		const out = document.createElement('canvas');
		out.width = 960;
		out.height = 540;
		const c = out.getContext('2d');
		c.imageSmoothingEnabled = false;
		const cream = '#ffeed0',
			mint = '#8ee6d4',
			gold = '#ffd084',
			steel = '#acc9da';
		function text(s, x, y, size, col, align = 'left') {
			c.font = size + 'px "Super Pixel Bitmap"';
			c.fillStyle = col;
			c.textAlign = align;
			if (c.measureText(s).width > 922) throw Error('Caption too long: ' + s);
			c.fillText(s, x, y);
		}
		function view(interval, ledger = false) {
			const run = replay(interval, ledger);
			const canvas = document.createElement('canvas');
			const render = progressScene(canvas, b, art, run);
			return { run, canvas, render };
		}
		const busy = view(10),
			normal = view(250),
			sparse = view(1200),
			replaced = view(250),
			appended = view(250, true);
		function panel(model, site, label, index) {
			const x = index * 480;
			const { x: cx, y: cy } = sites[site];
			const db = site === 'db',
				reader = site === 'client';
			const scale = db || reader ? 4 : 3;
			const dx = db ? 37 : reader ? -25 : site === 'api' ? -24 : 0;
			const dy = db || reader ? -19 : site === 'api' ? -35 : -51;
			c.save();
			c.beginPath();
			c.rect(x + 1, 50, 478, 440);
			c.clip();
			c.drawImage(model.canvas, x + 240 - scale * (cx + dx), 270 - scale * (cy + dy), scale * b.w, scale * b.h);
			c.fillStyle = '#0b1622';
			c.fillRect(x + 1, 50, 478, 38);
			text(label, x + 17, 76, 16, index ? mint : gold);
			const record = model.run.jobs[0];
			const status = db ? record.status : reader ? record.latest?.state : undefined;
			if (db || reader)
				text(
					status ?? (reader ? 'No reply' : 'No row'),
					x + 462,
					76,
					15,
					status === 'Completed' ? mint : status === 'Running' ? gold : steel,
					'right',
				);
			c.restore();
		}
		window.capture = (index, t) => {
			const [, from, to, title, note, mode] = shots[index];
			const ms = Math.round(from + (to - from) * t);
			const paused = from === to;
			if (mode !== 'history' && !intake) {
				normal.run.advanceTo(ms);
				normal.render(paused, 0);
			}
			c.fillStyle = '#0b1622';
			c.fillRect(0, 0, 960, 540);
			text('0' + (index + 1), 18, 34, 21, gold);
			text(title, 66, 34, 21, cream);
			text((paused ? 'Paused   ' : '') + ms + ' ms', 942, 33, 16, steel, 'right');
			if (intake) {
				busy.run.advanceTo(ms);
				busy.render(paused, 0);
				normal.run.advanceTo(ms);
				normal.render(paused, 0);
				if (
					paused &&
					(!busy.run.intake.refused.length ||
						busy.run.intake.waiting[0]?.kind !== 'edit' ||
						normal.run.intake.refused.length)
				)
					throw Error('Expected one rejected check beside a waiting upload');
				panel(busy, 'api', 'Node.js   /   Every 10 ms', 0);
				if (mode === 'customer') panel(busy, 'client', 'Customer', 1);
				else panel(normal, 'api', 'Node.js   /   Every 250 ms', 1);
			} else if (mode === 'history') {
				for (const model of [replaced, appended]) {
					model.run.advanceTo(ms);
					model.render(true, 0);
				}
				if (
					replaced.run.records(0).length !== 1 ||
					appended.run.records(0).length !== 3 ||
					replaced.run.jobs[0].done !== appended.run.jobs[0].done
				)
					throw Error('Expected identical work and distinct filing');
				panel(replaced, 'db', 'Replace   /   1 record', 0);
				panel(appended, 'db', 'Append   /   3 records', 1);
			} else if (mode === 'floor') {
				if (normal.run.active !== 0 || !normal.run.queue.depth) throw Error('Expected circle waiting for diamond');
				panel(normal, 'queue', 'RabbitMQ', 0);
				panel(normal, 'worker', 'Celery', 1);
			} else if (mode === 'compare') {
				sparse.run.advanceTo(ms);
				sparse.render(false, 0);
				panel(normal, 'client', 'Every 250 ms', 0);
				panel(sparse, 'client', 'Every 1200 ms', 1);
			} else {
				const j = normal.run.jobs[0];
				if (paused && (j.status !== 'Completed' || j.latest?.state !== 'Running'))
					throw Error('Expected polling lag');
				panel(normal, 'db', 'PostgreSQL', 0);
				panel(normal, 'client', 'Customer', 1);
			}
			text(note, 18, 520, 16, cream);
			c.fillStyle = gold;
			c.fillRect(0, 537, Math.round(960 * t), 3);
			return out.toDataURL().split(',')[1];
		};
		return shots.map((s) => s[0]);
	}, intake);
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
					resolve(import.meta.dirname, '../../../docs/game/recordings', intake ? 'intake.mp4' : 'status.mp4'),
				],
				{ stdio: ['pipe', 'ignore', 'inherit'] },
			);
	const result = encoder && once(encoder, 'exit');
	const pipe = encoder?.stdin ?? process.stdout;
	try {
		for (const [i, seconds] of lengths.entries()) {
			const frames = proof ? 1 : seconds * fps;
			for (let f = 0; f < frames; f++) {
				const t = proof ? [0.8, 0.5, 0.8, 0.5, 0.6, 0.45, 0.5][i] : f / (frames - 1);
				const data = await page.evaluate(([i, t]) => window.capture(i, t), [i, t]);
				if (!pipe.write(Buffer.from(data, 'base64'))) await once(pipe, 'drain');
			}
		}
	} finally {
		encoder?.stdin.end();
	}
	if (result) assert.equal((await result)[0], 0);
} finally {
	await browser.close();
}
