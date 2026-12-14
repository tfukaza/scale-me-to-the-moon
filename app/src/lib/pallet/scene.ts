import { chamber, packet, prepareCargo, cargoArt, dock, dockSlot, shelfSlot, tray, box, shelf } from './cargo';
import { conveyorPainter, paintSorter } from '../factory/floor-conveyor';
import { deckShadowSheet, stampShadow } from '../factory/deck-sprites';
import { rim } from '../factory/lunar-atlas.json';
import { timings, type Yard, type Side } from './yard';
import { fiber, wiring } from './fiber';
import { ethernetArt } from '../factory/ethernet-jack';
import { messageHopMs } from '../game/traffic';
type Point = [number, number];
type Pen = CanvasRenderingContext2D;
const round = Math.round;
const sides: Side[] = [0, 1];
export function bay(b: Board, i: number): Point {
	return dockSlot(b.dock, b.mid, i);
}
const images = [
	'client',
	'stack/nodejs',
	'stack/postgresql',
	'stack/postgresql-read',
	'stack/postgresql-replica',
	'stack/cloudflare',
	'stack/rabbitmq',
];
export async function assets() {
	const all: Record<string, HTMLImageElement> = {};
	await Promise.all(
		[
			...ethernetArt,
			deckShadowSheet,
			cargoArt,
			'/machines/pallet-frames.png',
			'/machines/lifts.png',
			...images.map(
				(k) => '/machines/' + (k === 'client' ? 'motion/client' : k.replace('stack/', 'stack/motion/')) + '.png',
			),
			'/machines/foundation.png',
			'/machines/deck-repeat.png',
			'/lunar/rabbit-rim.png',
			'/machines/sorter.png',
		].map(async (path) => {
			const img = new Image();
			img.src = path;
			await img.decode();
			all[path] = img;
			all[path.split('/').at(-1)!.split('.')[0]] = img;
		}),
	);
	prepareCargo(all[cargoArt]);
	return { all, conveyor: await conveyorPainter(all['rabbit-rim'], 'Dither') };
}
export interface Board {
	w: number;
	h: number;
	dock: number;
	gate: number;
	store: number;
	link: number;
	mid: number;
	rows: [number, number];
	compact: boolean;
}
export function board(w: number, h: number): Board {
	const compact = w < 660;
	return {
		w,
		h,
		dock: compact ? 67 : round(w * 0.126),
		gate: round(w * (compact ? 0.49 : 0.365)),
		store: round(w * (compact ? 0.735 : 0.692)),
		link: round(w * (compact ? 0.91 : 0.894)),
		mid: round(h / 2),
		rows: [round(h / 2) - round(h * 0.236), round(h / 2) + round(h * 0.236)],
		compact,
	};
}
const artKey = { primary: 'postgresql', edge: 'cloudflare', replica: 'postgresql-replica', empty: '' };
export function scene(canvas: HTMLCanvasElement, b: Board, art: Awaited<ReturnType<typeof assets>>, yard: Yard) {
	const { all, conveyor } = art;
	const { dock: d, gate: g, store: p, rows, mid: m, w, h, compact } = b;
	const c = canvas.getContext('2d')!;
	canvas.width = w;
	canvas.height = h;
	c.imageSmoothingEnabled = false;
	const ground = document.createElement('canvas');
	ground.width = w;
	ground.height = h;
	const a = ground.getContext('2d')!;
	a.imageSmoothingEnabled = false;
	a.fillStyle = '#0b1825';
	a.fillRect(0, 0, w, h);
	for (let i = 0; i < 170; i++) {
		a.fillStyle = i % 4 ? '#486180' : '#a9c7cd';
		a.fillRect((i * 191) % w, (i * i * 73) % h, i % 6 ? 1 : 2, 1);
	}
	const cut = compact ? 18 : 74;
	for (let y = 0; y < h; y++) {
		const margin = Math.max(0, cut - 2 * Math.min(y, h - y));
		a.fillStyle = '#213543';
		a.fillRect(margin, y, w - 2 * margin, 1);
	}
	a.fillStyle = a.createPattern(all['deck-repeat'], 'repeat')!;
	a.beginPath();
	a.moveTo(cut, 5);
	a.lineTo(w - cut, 5);
	a.lineTo(w - 5, cut / 2 + 5);
	a.lineTo(w - 5, h - cut / 2 - 7);
	a.lineTo(w - cut, h - 7);
	a.lineTo(cut, h - 7);
	a.lineTo(5, h - cut / 2 - 7);
	a.lineTo(5, cut / 2 + 5);
	a.closePath();
	a.fill();
	a.fillStyle = '#12233499';
	a.fill();
	const cables = wiring(b, yard.layout.pads[0] !== 'empty');
	function frame(ctx: Pen, index: number, x: number, y: number) {
		ctx.drawImage(all['pallet-frames'], index * 160, 0, 160, 224, x - 80, y - 178, 160, 224);
	}
	const inlet = fiber(a, all, '#a7c5c5', cables.inlet);
	const lines = cables.lines.map((path, i) => fiber(a, all, i ? '#f2a865' : '#92c7de', path));

	const bridge = fiber(a, all, '#5fe2bb', cables.bridge);
	const hasB = yard.level.machines.length > 0 || yard.layout.pads[1] !== 'empty';
	const connected = yard.layout.track !== 'none';
	const pad = (x: number, y: number) => {
		stampShadow(a, all[deckShadowSheet], x, y);
		a.drawImage(all.foundation, 0, 0, 160, 160, x - 80, y - 110, 160, 160);
		stampShadow(a, all[deckShadowSheet], x, y, true);
	};
	pad(d, m - 16);
	pad(g, m - 16);
	for (const i of sides) if (!i || hasB) pad(p, rows[i] - 16);

	inlet.install();
	for (const i of sides) if (!i || hasB) lines[i].install();
	if (connected) bridge.install();
	frame(a, 0, d, m - 18);
	dock(a, d, m, yard.trays.length);
	function lift(index: number, v: number): Point {
		const [x, y] = bay(b, index);
		const mast = d + 48,
			top = m - 145;
		if (v < 0.3) return [round(x + ((mast - x) * v) / 0.3), round(y - 7 + ((top - y + 7) * v) / 0.3)];
		return [mast, round(top + ((m - top - 25) * (v - 0.3)) / 0.7)];
	}
	function stroke(t: number) {
		return Math.round(4 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))));
	}
	function machine(name: string, x: number, y: number, work: boolean, now: number, hot = false) {
		if (!name) return;
		const frame = Math.floor(now / (work ? 10 : 56)) % 6;
		c.drawImage(all[name], frame * 136, (hot ? 2 : work ? 1 : 0) * 132, 136, 132, x - 68, y - 116, 136, 132);
	}
	function mark(x: number, y: number, color: string) {
		c.fillStyle = '#131b23';
		c.fillRect(x - 5, y - 5, 11, 11);
		c.fillStyle = color;
		c.fillRect(x - 3, y - 3, 7, 7);
	}
	return (still: boolean, selected = -1) => {
		const now = yard.engine.now,
			time = still ? 0 : now;
		c.drawImage(ground, 0, 0);
		for (let i = 0; i < yard.trays.length; i++) {
			const t = yard.trays[i],
				o = t.order;
			const [x, y] = bay(b, i);
			const ready = now < o.at,
				returned = t.stage === 'done' && now >= t.end + 18;
			if (ready || (returned && t.droppedAt === undefined))
				tray(
					c,
					x,
					y,
					o.key,
					ready ? o.version : t.actual || o.version,
					ready ? !!o.write : o.write ? !t.actual : !!t.actual,
					!!o.write,
				);
			c.fillStyle = ready ? '#aec6d1' : !returned ? '#faca7b' : t.reason ? '#ff887a' : '#8ce7ad';
			if (t.droppedAt !== undefined) {
				c.fillStyle = '#ff644d';
				for (let j = -4; j <= 4; j++) {
					c.fillRect(x + j, y - 11 + j, 2, 2);
					c.fillRect(x + j, y - 11 - j, 2, 2);
				}
			} else if (!ready) c.fillRect(x - 3, y - 4, 6, 2);
			if (i === selected) mark(x, y - 26, '#fff0a7');
		}
		machine(
			'client',
			d,
			m - 16,
			now - yard.result.lastAt < 50 || now - yard.line.lastAdmission < timings.dock,
			time,
		);
		if (yard.level.interval) {
			// One head drives two independent rails, both on the same foundation.
			const rise = 32;
			for (const row of sides) {
				const y = m - 16 - row * rise;
				conveyor.railing(c, g, y, false);
				if (!row) frame(c, 1, g, y);
				if (row === 1) {
					const mount = y + rim.bodyY;
					if (!paintSorter(c, all.sorter, yard.line, g, mount, now, still, 12))
						machine('rabbitmq', g, mount + 16, yard.line.depth > 0, time);
				}
				// Compress the release stroke to clear the next 75 ms handoff.
				const deck = yard.decks[row];
				conveyor.unload(c, deck, g, y, now, still, 24);
				frame(c, 3 + row + (!still && now - deck.lastDispatch < 36 ? 2 : 0), g - 51, y - 4);
			}
		} else {
			const age = now - yard.line.lastDispatch;
			if (!still && age >= 0 && age < timings.sort) {
				const pose = Math.floor((24 * age) / timings.sort);
				c.drawImage(all.lifts, 0, 8 * 132, 136, 132, g - 68, m - 132, 136, 132);
				c.drawImage(all.lifts, (pose % 6) * 136, Math.floor(pose / 6) * 132, 136, 132, g - 68, m - 132, 136, 132);
			} else machine('nodejs', g, m - 16, false, time);
		}
		for (const i of sides) {
			if (i && !hasB) continue;
			const pad = yard.layout.pads[i],
				job = yard.busy[i],
				y = rows[i],
				q = yard.waiting[i];
			machine(
				pad === 'primary' && job && !job.order.write ? 'postgresql-read' : artKey[pad],
				p,
				y - 16,
				!!job,
				job && !still ? (60 * (now - job.start)) / (job.end - job.start) : time,
				q.length >= 2,
			);
			if (pad !== 'empty') {
				const rise = job && !still ? stroke((now - job.start) / (job.end - job.start)) : 0;
				shelf(c, p, y, yard.shelves[i], rise, now - yard.overflowAt[i] < 85);
				if (connected) {
					const purge = yard.layout.track === 'purge';
					let phase = 0;
					for (const item of yard.transfers) {
						if (item.done) continue;
						const lag = item.remove ? timings.purge : timings.copy;
						const age = now - item.at;
						const amount = i === 0 ? age / lag : (age - lag - messageHopMs) / timings.apply;
						if (amount >= 0 && amount <= 1) phase = still ? 2 : stroke(amount);
					}
					// On misses the edge jaws draw in the fetched record even on a fetch-only link.
					if (!phase)
						for (const tray of yard.trays) {
							if (tray.stage !== 'fill' && tray.stage !== 'miss') continue;
							const sending = (tray.stage === 'fill') === (i === 0);
							const age = now - tray.start;
							const t = sending ? age / timings.upstream : (age - timings.upstream - messageHopMs) / timings.stage;
							if (t >= 0 && t <= 1) {
								phase = still ? 2 : stroke(t);
								break;
							}
						}
					chamber(c, p, y, purge, phase);
				}
			} else {
				c.fillStyle = '#f2ce8d';
				c.fillRect(p - 10, y - 42, 21, 5);
				c.fillRect(p - 2, y - 50, 5, 21);
			}
			for (let j = 0; j < q.length; j++) {
				const o = q[j].order;
				packet(c, p - 49, y + 12 - j * 12, o.key, !!o.write);
			}
		}
		// Cartons only move on local lifting gear. The network carries light alone.
		for (const item of yard.transfers) {
			if (item.done) continue;
			const elapsed = now - item.at;
			const lag = item.remove ? timings.purge : timings.copy;
			bridge.pulse(c, elapsed - lag, false, item.remove ? '#ff9883' : '#a1ffba');
			if (item.remove) continue;
			if (elapsed < lag) {
				const v = still ? 1 : Math.min(1, elapsed / 40);
				box(c, p + 29, rows[0] + 8 - round(10 * v), item.key, item.version);
			} else if (elapsed >= lag + messageHopMs) {
				const amount = still ? 0 : (elapsed - lag - messageHopMs) / timings.apply;
				box(
					c,
					p + 29 - round(49 * amount),
					rows[1] + 6 - round(6 * amount + 16 * Math.sin(Math.PI * amount)),
					item.key,
					item.version,
				);
			}
		}
		for (let ix = 0; ix < yard.trays.length; ix++) {
			const t = yard.trays[ix],
				o = t.order;
			if (now < o.at || t.stage === 'sort' || t.stage === 'wait' || (t.stage === 'done' && now - t.end >= 18))
				continue;
			const k = t.side,
				elapsed = now - t.start,
				u = elapsed / (t.end - t.start || 1);
			let pos: Point,
				loaded = !!o.write,
				version = o.version;
			const payloadColor = o.write ? '#ffb360' : '#7bffd9';
			if (t.droppedAt !== undefined) {
				const age = now - t.droppedAt;
				if (age < 40) {
					const progress = still ? 0 : age / 40;
					const x = p - 49 - round(24 * progress),
						y =
							rows[t.landing] +
							12 -
							12 * (yard.level.buffer ?? 1) +
							round(50 * progress * progress - 17 * progress);
					c.globalAlpha = Math.min(1, (40 - age) / 12);
					packet(c, x, y, o.key, !!o.write);
					c.globalAlpha = 1;
				}
				if (t.stage === 'return') lines[t.landing].pulse(c, elapsed - timings.pack, true, '#ff6542');
				continue;
			}
			switch (t.stage) {
				case 'arrive':
					inlet.pulse(c, elapsed - timings.dock, false, payloadColor);
					if (elapsed < timings.dock) {
						pos = lift(ix, Math.min(1, elapsed / 18));
					} else if (elapsed >= timings.dock + messageHopMs) pos = [g - 18, m + 3];
					else continue;
					break;
				case 'forward':
					lines[k].pulse(c, elapsed - timings.sort, false, payloadColor);
					if (elapsed < timings.sort) {
						continue;
					} else if (elapsed >= timings.sort + messageHopMs) pos = [p - 29, rows[k] + 14];
					else continue;
					break;
				case 'service': {
					const i = yard.busy[0] === t ? 0 : 1,
						y = rows[i];
					const mount = y + 14 - (still ? 0 : 2 * stroke(u));
					pos = [p - 29, mount];
					const items = yard.shelves[i];
					let idx = 0;
					while (idx < items.length && items[idx].key !== o.key) idx++;
					if ((o.write && yard.layout.pads[i] === 'primary') || (!o.write && idx < items.length)) {
						const amount = still ? 0.5 : o.write ? u : 1 - u;
						loaded = false;
						const [tx, ty] = shelfSlot(p, y, idx);
						const x = round(p - 29 + amount * (tx - p + 29));
						const top = round(mount + amount * (ty - mount) - 20 * 4 * amount * (1 - amount));
						tray(c, p - 29, mount + 7, o.key, version, false, !!o.write);
						box(c, x, top, o.key, o.write ? version : items[idx].version);
						continue;
					}
					break;
				}
				case 'miss':
				case 'fill': {
					const miss = t.stage === 'miss';
					bridge.pulse(c, elapsed - timings.upstream, miss);
					if (elapsed < timings.upstream) pos = [p + 29, rows[miss ? 1 : 0]];
					else if (elapsed >= timings.upstream + messageHopMs) pos = [p + 29, rows[miss ? 0 : 1]];
					else continue;
					loaded = !miss;
					version = t.actual;
					break;
				}
				case 'return': {
					const second = timings.pack + messageHopMs + timings.relay;
					lines[k].pulse(c, elapsed - timings.pack, true);
					inlet.pulse(c, elapsed - second, true);
					if (elapsed < timings.pack) pos = [p - 29, rows[k] + 14];
					else if (elapsed >= second + messageHopMs) pos = lift(ix, 1);
					else if (elapsed >= timings.pack + messageHopMs && elapsed < second) pos = [g, m + 6];
					else continue;
					loaded = o.write ? !t.actual : !!t.actual;
					version = t.actual || o.version;
					break;
				}
				case 'done': {
					pos = lift(ix, 1 - (now - t.end) / 18);
					loaded = o.write ? !t.actual : !!t.actual;
					version = t.actual || o.version;
					break;
				}
			}
			const [x, y] = pos;
			if ((t.stage === 'done' || t.stage === 'return' || t.stage === 'arrive') && x === d + 48 && y >= m - 145)
				frame(c, 2, x, y + 4);
			tray(c, x, y + 7, o.key, version, loaded, !!o.write);
			if (o.editor) mark(x + 8, y - 12, '#fff6cb');
		}
	};
}
