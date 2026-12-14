import { paintSorter } from '../factory/floor-conveyor';
import { unproject, project, floorAspectRatio } from '../factory/isometric';
import { messageHopMs } from '../game/traffic';
import { dock, dockSlot, tray, packet } from './cargo';
import { cableRun, port, fiber } from './fiber';
import { deck, type YardArt, type Board } from './scene';
import { vault, vaultArt } from './vault';
import { receiptArt } from './receipt-art';
import { statusArt, drawStatus, claim, fileSlips } from './status-art';
import type { ProgressRun } from './progress';

// The same five foundations fold into a diamond on a portrait deck.
export function stations({ w, h, compact }: Board) {
	const round = Math.round;
	const point = (x: number, y: number) => ({ x: round(x), y: round(y) });
	return {
		client: point(compact ? Math.max(80, w * 0.19) : w * 0.135, compact ? 205 : h * 0.55),
		api: point(compact ? w * 0.475 : w * 0.37, compact ? h * 0.565 : h * 0.49),
		db: point(compact ? w * 0.78 : w * 0.785, compact ? 155 : Math.max(146, h * 0.305)),
		queue: point(compact ? w * 0.23 : w * 0.54, compact ? h - 65 : h * 0.815),
		worker: point(compact ? w * 0.769 : w * 0.825, compact ? h - 83 : Math.min(h * 0.815, h - 82)),
	};
}

export function statusWiring(b: Board) {
	const { client: d, api: g, db: p, queue: q, worker: w } = stations(b);
	const from = port(d.x, d.y, 'right'),
		to = port(g.x, g.y, b.compact ? 'left' : 'bottom');
	const front = port(q.x, q.y, 'right'),
		rear = port(w.x, w.y, 'bottom');
	// Keep the worker's return fiber on the outside wall, clear of the job feed.
	const upper = project(port(p.x, p.y, 'right', 24));
	const lower = project(port(w.x, w.y, 'top', -24));
	const dx = lower.x - upper.x;
	const across = (lower.y - upper.y) / floorAspectRatio;
	const span = b.w - 18 - upper.x;
	const n = Math.max(1, Math.ceil(((across + dx) / 2 + 66) / (span + 66)));
	const reach = Math.min(span, ((across + dx) / 2 + 36 * (n - 1)) / n);
	const tuck = n === 1 ? 0 : ((across + dx) / 2 - n * reach) / (n - 1);
	const link = [upper];
	for (let k = 1; k <= n * 2; k++) {
		const prev = link[link.length - 1];
		const x = k === n * 2 ? lower.x : upper.x + (k % 2 ? reach : -tuck);
		link.push({ x, y: prev.y + Math.abs(x - prev.x) * floorAspectRatio });
	}
	return {
		'client>api': [from, { x: to.x, y: from.y }, to].map(project),
		'api>db': cableRun(port(g.x, g.y, 'top'), unproject({ x: p.x - 59, y: p.y - 1 }), 'y'),
		'api>queue': cableRun(
			port(g.x, g.y, b.compact ? 'bottom' : 'right'),
			port(q.x, q.y, b.compact ? 'top' : 'left'),
			'x',
		),
		'queue>worker': cableRun(front, rear, 'y'),
		'worker>db': link.reverse(),
	};
}

const noop = () => {};
export function progressScene(canvas: HTMLCanvasElement, b: Board, art: YardArt, run: ProgressRun) {
	const { all, conveyor } = art;
	const { c, a, pad, ground, frame, machine } = deck(canvas, b, art);
	const sites = stations(b);
	const { client: d, api: g, db: p, queue: q, worker: w } = sites;
	const paths = statusWiring(b);
	const lines = new Map<string, ReturnType<typeof fiber>>();
	for (const loc of Object.values(sites)) pad(loc.x, loc.y - 16);
	for (const [name, path] of Object.entries(paths)) {
		if (name === 'worker>db' && !run.design.linked) continue;
		const line = fiber(
			a,
			all,
			name === 'worker>db' ? '#5ce3bb' : name.includes('queue') ? '#f2a865' : '#9bcaeb',
			path,
		);
		line.install();
		lines.set(name, line);
	}
	frame(a, 0, d.x, d.y - 18);
	dock(a, d.x, d.y, 2);
	a.drawImage(all.foundation, 160, 0, 160, 160, q.x - 80, q.y - 126, 160, 160);
	const pending: (typeof run.traffic.stays)[number][] = [];
	const [one, two] = run.jobs;
	const jobs = run.jobs;
	const shelves: never[] = [];
	const tag = (id: number, x: number, y: number) =>
		claim(c, all[receiptArt], Math.round(x), Math.round(y) - 7, id - 1);
	const left = dockSlot(d.x, d.y, 0),
		right = dockSlot(d.x, d.y, 1);
	return (still: boolean, selected: number) => {
		const now = run.now;
		c.drawImage(ground, 0, 0);
		for (const leg of run.traffic.legs) {
			if (leg.t0 > now || now > leg.t1 + 6) continue;
			const width = leg.t1 - leg.t0;
			const elapsed = now - leg.t0;
			const t =
				width > messageHopMs && elapsed < width ? elapsed % messageHopMs : messageHopMs + now - leg.t1;
			lines
				.get(leg.cable)
				?.pulse(
					c,
					t,
					leg.reply,
					leg.key === selected + 1
						? '#ffdc6f'
						: leg.kind === 'read'
							? '#92d6ff'
							: leg.kind === 'job'
								? '#f9b569'
								: '#81efbe',
				);
		}
		let waiting = 0,
			serving = false,
			apiKey = 0,
			reading = false,
			failed = -Infinity,
			rejectedKey = 0;
		for (let i = 0; i < run.traffic.stays.length; i++) {
			const stay = run.traffic.stays[i];
			if (stay.node !== 'api' || stay.arrive > now) continue;
			if (stay.start > now && waiting < 3) {
				pending[waiting] = stay;
				waiting++;
			}
			if (stay.rejected && stay.arrive > failed) {
				failed = stay.arrive;
				rejectedKey = Number(stay.key) - 1;
			}
			if (stay.start <= now && now < stay.end) {
				serving = true;
				apiKey = Number(stay.key) - 1;
				reading = stay.kind === 'read';
			}
		}
		const time = still ? 0 : now;
		const registered = all[statusArt];
		const first = one.latest,
			second = two.latest;
		const check = Math.max(first?.reply ?? -Infinity, second?.reply ?? -Infinity);
		machine('client', d.x, d.y - 16, now - check < 55, time);
		for (let i = 0; i < jobs.length; i++) {
			const j = jobs[i];
			const [x, y] = i ? right : left;
			if (now >= j.start) tray(c, x, y, i, 1, j.final === undefined, true);
			if (j.ack !== undefined) claim(c, all[receiptArt], x + (j.final === undefined ? 10 : 0), y - 8, i);
		}
		drawStatus(
			c,
			registered,
			d.x,
			d.y,
			'client',
			first?.state,
			first?.reply ?? -Infinity,
			second?.state,
			second?.reply ?? -Infinity,
			now,
			still,
		);
		vault(c, all[vaultArt], p.x, p.y, false, shelves, undefined, now, still, -1, false, false, noop);
		fileSlips(c, registered, p.x, p.y, 0, one.records.length);
		fileSlips(c, registered, p.x, p.y, 1, two.records.length);
		drawStatus(
			c,
			registered,
			p.x,
			p.y,
			'store',
			one.status,
			one.done ?? one.running ?? one.queued ?? -Infinity,
			two.status,
			two.done ?? two.running ?? two.queued ?? -Infinity,
			now,
			still,
		);
		machine('nodejs', g.x, g.y - 16, serving, time, now - failed < 55);
		if (serving) packet(c, g.x - 22, g.y + 2, apiKey, !reading);
		for (let i = 0; i < waiting; i++) {
			const stay = pending[i];
			packet(c, g.x - 44, g.y + 11 - 10 * i, Number(stay.key) - 1, stay.kind !== 'read');
		}
		if (now - failed < 36)
			packet(c, g.x - 53, g.y + 14 + (still ? 0 : Math.floor((now - failed) / 2)), rejectedKey, false);
		if (!paintSorter(c, all.sorter, run.queue, q.x, q.y - 16, now, still, 3))
			machine('rabbitmq', q.x, q.y, run.queue.depth > 0, time);
		conveyor.unload(c, run.queue, q.x, q.y - 16, now, still, 5, tag);
		const active = run.active;
		machine('celery', w.x, w.y - 16, active >= 0, time);
		if (active >= 0) claim(c, all[receiptArt], w.x + 23, w.y - 11, active);
	};
}
