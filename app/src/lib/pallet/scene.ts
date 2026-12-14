import { tray, box, shelf } from './cargo';
import { conveyorPainter, paintSorter } from '../factory/floor-conveyor';
import { usesRim } from '../factory/lunar-transit';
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
	const x = b.compact ? Math.min(86, round(b.w * 0.235)) : b.dock;
	return [x + ((i % 3) - 1) * 43, b.mid - 126 - (2 - Math.floor(i / 3)) * 34];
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
		dock: compact ? 55 : round(w * 0.126),
		gate: round(w * (compact ? 0.49 : 0.365)),
		store: round(w * (compact ? 0.735 : 0.692)),
		link: round(w * (compact ? 0.91 : 0.894)),
		mid: round(h / 2),
		rows: [round(h / 2) - round(h * 0.236), round(h / 2) + round(h * 0.236)],
		compact,
	};
}
interface Road {
	points: Point[];
	length: number;
}
function road(...points: Point[]): Road {
	const steps: Point[] = [];
	for (let j = 1; j < points.length; j++) {
		const [x, y] = points[j - 1],
			dx = points[j][0] - x,
			dy = points[j][1] - y,
			n = Math.max(Math.abs(dx), Math.abs(dy));
		for (let i = 0; i < n; i++) steps.push([round(x + (dx * i) / n), round(y + (dy * i) / n)]);
	}
	steps.push(points.at(-1)!);
	return { points: steps, length: steps.length };
}
function rollers(c: Pen, r: Road, tint: string) {
	const layers: [number, number, string][] = [
		[12, 6, '#101923'],
		[11, 3, '#47535b'],
		[10, 0, tint],
		[8, 0, '#172632'],
		[6, 0, '#364652'],
	];
	for (const [size, dy, color] of layers) {
		c.fillStyle = color;
		for (const [x, y] of r.points) c.fillRect(x - size, y - size + dy, 2 * size, 2 * size);
	}
	for (let j = 6; j < r.length - 5; j += 9) {
		const [x, y] = r.points[j],
			vert = Math.abs(r.points[j + 4][1] - y) > 2;
		c.fillStyle = '#52606a';
		c.fillRect(x - (vert ? 5 : 1), y - (vert ? 1 : 5), vert ? 10 : 2, vert ? 2 : 10);
	}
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
	const cables = wiring(b);
	// Each ticket has a reserved slot at the crane. Keep the same slot on return.
	for (let i = 0; i < yard.trays.length; i++) {
		const [x, y] = bay(b, i);
		a.fillStyle = '#101e27';
		a.fillRect(x - 22, y - 28, 44, 36);
		a.fillStyle = '#8298a1';
		a.fillRect(x - 21, y - 27, 42, 30);
		a.fillStyle = '#273844';
		a.fillRect(x - 20, y - 26, 40, 28);
		a.fillStyle = '#455665';
		a.fillRect(x - 19, y, 38, 3);
		for (let j = -16; j < 18; j += 8) {
			a.fillStyle = '#50616c';
			a.fillRect(x + j, y - 21, 3, 19);
		}
	}
	const inlet = fiber(a, all, '#a7c5c5', cables.inlet);
	const lines = cables.lines.map((path, i) => fiber(a, all, i ? '#f2a865' : '#92c7de', path));
	const bridge = fiber(a, all, '#5fe2bb', cables.bridge);
	const hasB = yard.level.machines.length > 0 || yard.layout.pads[1] !== 'empty';
	const connected = yard.layout.track !== 'none';
	const pad = (x: number, y: number) => a.drawImage(all.foundation, 0, 0, 160, 160, x - 80, y - 110, 160, 160);
	if (yard.level.interval) {
		// Intake and pickup elevators flank a recessed rack. Four rollers per row.
		rollers(a, road([g - 53, m], [g - 82, m + 30], [g - 82, m + 85]), '#886442');
		rollers(a, road([g + 53, m], [g + 82, m + 30], [g + 82, m + 85]), '#886442');
		for (let r = 0; r < 2; r++) {
			const y = m + 56 + 35 * r;
			rollers(a, road([g - 79, y], [g + 79, y]), '#ddac68');
			for (let i = -2; i <= 2; i++) {
				a.fillStyle = '#1a2932';
				a.fillRect(g + i * 39 - 1, y - 17, 3, 28);
				a.fillStyle = '#d4b885';
				a.fillRect(g + i * 39 - 1, y - 15, 2, 5);
			}
		}
	}
	pad(d, m - 16);
	pad(g, m - 16);
	for (const i of sides) if (!i || hasB) pad(p, rows[i] - 16);
	inlet.install();
	for (const i of sides) if (!i || hasB) lines[i].install();
	if (connected) bridge.install();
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
			if (ready || returned)
				tray(
					c,
					x,
					y,
					o.key,
					ready ? o.version : t.actual || o.version,
					ready ? !!o.write : o.write ? !t.actual : !!t.actual,
					!!o.write,
				);
			if (o.editor || o.urgent) mark(x + 13, y - 23, o.urgent ? '#ff9321' : '#f6edbe');
			c.fillStyle = ready ? '#aec6d1' : !returned ? '#faca7b' : t.reason ? '#ff887a' : '#8ce7ad';
			c.fillRect(x - 15, y + 4, 30, 2);
			if (i === selected) {
				c.strokeStyle = '#fff0a7';
				c.lineWidth = 2;
				c.strokeRect(x - 20, y - 27, 40, 32);
			}
		}
		machine('client', d, m - 16, now - yard.result.lastAt < 50, time);
		if (yard.level.interval) {
			const y = m - 16,
				raise = usesRim(yard.line);
			if (raise) conveyor.railing(c, g, y, false);
			else c.drawImage(all.foundation, 160, 0, 160, 160, g - 80, y - 110, 160, 160);
			const mount = y + (raise ? rim.bodyY : 0);
			if (!paintSorter(c, all.sorter, yard.line, g, mount, now, still))
				machine('rabbitmq', g, mount + 16, yard.line.depth > 0, time);
			if (raise) conveyor.railing(c, g, y, true);
		} else machine('nodejs', g, m - 16, now - yard.line.lastDispatch < 55, time);
		if (yard.level.interval) {
			// Keep the actual ticket and pallet together, including during out-of-order pickups.
			for (const row of sides) {
				const jobs = yard.racks[row];
				for (let col = 0; col < jobs.length; col++) {
					const job = jobs[col],
						o = job.order;
					const tx = g + 57 - col * 38,
						ty = m + 63 + row * 35;
					tray(c, tx, ty, o.key, o.version, !!o.write, !!o.write);
					if (o.urgent) mark(tx + 9, ty - 16, '#ff972b');
				}
			}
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
				time,
				q.length >= 2,
			);
			if (pad !== 'empty') shelf(c, p, y + 9, yard.shelves[i]);
			else {
				c.fillStyle = '#f2ce8d';
				c.fillRect(p - 10, y - 42, 21, 5);
				c.fillRect(p - 2, y - 50, 5, 21);
			}
			for (let j = 0; j < q.length; j++) {
				const o = q[j].order;
				tray(c, p - 68 - (j % 3) * 22, y + 32 - 12 * Math.floor(j / 3), o.key, o.version, !!o.write, !!o.write);
			}
		}
		// Cartons only move on local lifting gear. The network carries light alone.
		for (const item of yard.transfers) {
			if (item.done) continue;
			const elapsed = now - item.at;
			const lag = item.remove ? timings.purge : timings.copy;
			bridge.pulse(c, elapsed - lag, false, item.remove ? '#ff9883' : '#a1ffba');
			if (elapsed < lag) {
				const x = p + 34,
					y = rows[0] + 31;
				if (item.remove) {
					c.fillStyle = '#f4b2a1';
					c.fillRect(x - 10, y - 13, 21, 10);
					c.fillStyle = '#522c36';
					c.fillRect(x - 6, y - 9, 13, 3);
				} else box(c, x, y, item.key, item.version);
			} else if (elapsed >= lag + messageHopMs && !item.remove)
				box(c, p + 34, rows[1] + 26, item.key, item.version);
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
			switch (t.stage) {
				case 'arrive':
					inlet.pulse(c, elapsed - timings.dock, false, payloadColor);
					if (elapsed < timings.dock) {
						const [x, y] = bay(b, ix),
							v = Math.min(1, elapsed / 18);
						pos = [round(x + (d + 12 - x) * v), round(y - 7 + (m + 10 - y) * v)];
					} else if (elapsed >= timings.dock + messageHopMs) pos = [g - 18, m + 3];
					else continue;
					break;
				case 'forward':
					lines[k].pulse(c, elapsed - timings.sort, false, payloadColor);
					if (elapsed < timings.sort) {
						const alpha = 1 - elapsed / timings.sort;
						if (t.pickup >= 0) {
							const startX = g + 57 - (t.pickup % 4) * 38,
								startY = m + 56 + Math.floor(t.pickup / 4) * 35;
							const progress = 1 - alpha;
							if (progress < 0.5) pos = [round(startX + (g + 82 - startX) * progress * 2), startY];
							else if (progress < 0.8) pos = [g + 82, round(startY + ((m + 30 - startY) * (progress - 0.5)) / 0.3)];
							else pos = [g + 53 + round(29 * alpha * 5), m + round(30 * alpha * 5)];
						} else pos = [g + round(15 - 33 * alpha), m + 3];
					} else if (elapsed >= timings.sort + messageHopMs) pos = [p - 34 - round((1 - u) * 45), rows[k] + 25];
					else continue;
					break;
				case 'service': {
					const i = yard.busy[0] === t ? 0 : 1,
						y = rows[i];
					pos = [p - 34, y + 25];
					const items = yard.shelves[i];
					let idx = 0;
					while (idx < items.length && items[idx].key !== o.key) idx++;
					if ((o.write && yard.layout.pads[i] === 'primary') || (!o.write && idx < items.length)) {
						const amount = o.write ? u : 1 - u;
						loaded = false;
						const x = round(p - 32 + amount * (1 + idx * 31));
						const top = round(y + 27 - amount * 26 - 20 * 4 * amount * (1 - amount));
						tray(c, p - 34, y + 32, o.key, version, false, !!o.write);
						box(c, x, top, o.key, o.write ? version : items[idx].version);
						continue;
					}
					break;
				}
				case 'miss':
				case 'fill': {
					const miss = t.stage === 'miss';
					bridge.pulse(c, elapsed - timings.upstream, miss);
					if (elapsed < timings.upstream) pos = [p - 34, rows[miss ? 1 : 0] + 25];
					else if (elapsed >= timings.upstream + messageHopMs) pos = [p - 34, rows[miss ? 0 : 1] + 25];
					else continue;
					loaded = !miss;
					version = t.actual;
					break;
				}
				case 'return': {
					const second = timings.pack + messageHopMs + timings.relay;
					lines[k].pulse(c, elapsed - timings.pack, true);
					inlet.pulse(c, elapsed - second, true);
					if (elapsed < timings.pack) pos = [p - 34, rows[k] + 25];
					else if (elapsed >= second + messageHopMs) pos = [d - 9, m + 12];
					else if (elapsed >= timings.pack + messageHopMs && elapsed < second) pos = [g, m + 6];
					else continue;
					loaded = o.write ? !t.actual : !!t.actual;
					version = t.actual || o.version;
					break;
				}
				case 'done': {
					const [tx, ty] = bay(b, ix),
						v = (now - t.end) / 18;
					pos = [round(d - 9 + (tx - d + 9) * v), round(m + 12 + (ty - m - 19) * v)];
					loaded = o.write ? !t.actual : !!t.actual;
					version = t.actual || o.version;
					break;
				}
			}
			const [x, y] = pos;
			tray(c, x, y + 7, o.key, version, loaded, !!o.write);
			if (o.urgent || o.editor) mark(x + 15, y - 18, o.urgent ? '#ff972b' : '#fff6cb');
			if (t.stage === 'done') mark(x, y - 29, t.reason ? '#ff7b6f' : '#8df5b1');
		}
	};
}
