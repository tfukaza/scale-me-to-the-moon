import { moduleArt, paintService, serviceArt } from './works/service-grid';
import { intakeShutterArt } from './works/grid-floor';
import { sqliteMountArt } from './sqlite-mount';
import { kitCargoArt, prepareKitCargo } from './kit-cargo';
import { statusArt } from './status-art';
import { machineColumn } from '../factory/machine-cycle';
import { receiptArt, catchSlip, printSlips } from './receipt-art';
import { drawWheel, wheelArt } from './wheel';
import { Tracking } from './tracking';
import { vaultArt, vault, landing, chamberSlot, pocket, bufferSlot } from './vault';
import { sorterArt, drawRouter } from './sorter';
import { edgeArt, drawEdge, swing } from './edge';
import { packet, prepareCargo, cargoArt, dock, dockSlot, tray, box } from './cargo';
import type { CrateFinish } from '../factory/lunar-crates';
import { conveyorPainter, paintSorter } from '../factory/floor-conveyor';
import { queueCarton } from './queue-carton';
import { paintSheet, paintCell } from '../factory/yard-paint';
import { deckShadowSheet, deckVariant, stampCompactShadow, stampShadow } from '../factory/deck-sprites';
import { rim } from '../factory/lunar-atlas.json';
import { timings, type Yard, type Side } from './yard';
import { fiber, wiring } from './fiber';
import { ethernetArt } from '../factory/ethernet-jack';
import { messageHopMs } from '../game/traffic';
import type { Foundation } from './works/workshop-camera';

/** Simulated ms per real ms in the two free-running yard previews. */
export const yardPace = 0.085;
export const progressPace = 0.26;
type Point = [number, number];
type Pen = CanvasRenderingContext2D;
const round = Math.round;
const sides: Side[] = [0, 1];
export function bay(b: Board, i: number): Point {
	return dockSlot(b.dock, b.mid, i);
}
// The exposed plinth and its pointer surface share a contact at the feet.
export const foundationPlate = [0, 0, 160, 160, -80, -110] as const;
const images = ['client', 'stack/rabbitmq', 'stack/celery'];
export async function assets(crateFinish?: CrateFinish) {
	const all: Record<string, HTMLImageElement> = {};
	await Promise.all(
		[
			...ethernetArt,
			paintSheet,
			deckShadowSheet,
			cargoArt,
			kitCargoArt,
			sqliteMountArt,
			vaultArt,
			edgeArt,
			wheelArt,
			receiptArt,
			statusArt,
			sorterArt,
			...serviceArt,
			'/machines/pallet-frames.png',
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
	prepareKitCargo(all[kitCargoArt]);
	return { all, conveyor: await conveyorPainter(all['rabbit-rim'], 'Dither', crateFinish === 'steel' ? queueCarton : undefined) };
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
export function board(w: number, h: number, single = false): Board {
	const compact = w < 660;
	// With no expansion pad the press and crane can share the middle of
	// the deck. Leave a stagger on narrow floors to expose both sockets.
	if (single) {
		const mid = round(h * (compact ? 0.65 : 0.62));
		return {
			w,
			h,
			compact,
			mid,
			dock: compact ? 67 : round(w * 0.15),
			gate: round(w * (compact ? 0.48 : 0.45)),
			store: round(w * (compact ? 0.75 : 0.8)),
			rows: [compact ? Math.max(176, mid - 116) : mid - 60, mid + 40],
			link: round(w * 0.91),
		};
	}
	return {
		w,
		h,
		dock: compact ? 67 : round(w * 0.126),
		gate: round(w * (compact ? 0.49 : 0.365)),
		store: round(w * (compact ? 0.735 : 0.692)),
		link: round(w * (compact ? 0.91 : 0.894)),
		mid: round(h / 2),
		rows: [Math.max(compact ? 173 : 143, round(h / 2) - round(h * 0.236)), round(h / 2) + round(h * 0.236)],
		compact,
	};
}

export type YardArt = Awaited<ReturnType<typeof assets>>;

// Four tiles across. Move the tips of the baked shadow out by (24, 14)
// in native pixels while preserving the texture on the existing
// dither grid. Meet halfway along the diagonals without stacking alpha.
// The four-tile plate covers the 80×28 opening between these strips.
function platformShadow(a: Pen, sheet: HTMLImageElement, x: number, y: number) {
	a.drawImage(sheet, 0, 0, 80, 128, x - 120, y - 76, 80, 128);
	a.drawImage(sheet, 112, 0, 80, 128, x + 40, y - 76, 80, 128);
	a.drawImage(sheet, 56, 0, 80, 76, x - 40, y - 90, 80, 76);
	a.drawImage(sheet, 56, 76, 80, 52, x - 40, y + 14, 80, 52);
}

export function deck(canvas: HTMLCanvasElement, b: Board, { all }: YardArt) {
	const { w, h, compact } = b;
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
	// Cool peripheral falloff and a restrained pool of work light on the steel.
	const shade = a.createRadialGradient(w / 2, h * 0.48, 0, w / 2, h * 0.48, Math.max(w, h) * 0.63);
	shade.addColorStop(0, '#14263b38');
	shade.addColorStop(0.56, '#0c192b7b');
	shade.addColorStop(1, '#081224de');
	a.fillStyle = shade;
	a.fill();
	function frame(ctx: Pen, index: number, x: number, y: number) {
		ctx.drawImage(all['pallet-frames'], index * 160, 0, 160, 224, x - 80, y - 178, 160, 224);
	}
	const pad = (x: number, y: number, empty = false, platform = false, overhang = false, task = false,
		footprint?: Pick<Foundation, 'tiles' | 'depth'>) => {
		// This plate has its own wall and feet. Its bottom projects two
		// pixels below the 3×3 mount datum. The cables are laid afterward.
		if (task) {
			stampCompactShadow(a, all[deckShadowSheet], x, y);
			return;
		}
		if (platform) return platformShadow(a, all[deckShadowSheet], x, y + 2);
		// The crane cantilevers beyond the deck. A painted allocation
		// there would float in space and cross the suspended fiber pair.
		const width = overhang ? 0 : footprint?.tiles ?? (compact ? 4 : 5);
		const depth = footprint?.depth ?? width;
		a.globalAlpha = empty ? 0.93 : 0.58;
		for (let i = 0; i < width; i++)
			for (let j = 0; j < depth; j++) {
				const edges = Number(!j) + 2 * Number(i === width - 1) + 4 * Number(j === depth - 1) + 8 * Number(!i);
				if (!edges) continue;
				const cell = paintCell(edges, deckVariant(i, j), empty ? 'owned' : 'allocation');
				a.drawImage(
					all[paintSheet],
					cell.x,
					cell.y,
					48,
					28,
					x + 24 * (i - j - (width - depth) / 2) - 24,
					y + 14 * (i + j - (width + depth) / 2),
					48,
					28,
				);
			}
		a.globalAlpha = 1;

		stampShadow(a, all[deckShadowSheet], x, y);
		const [sx, sy, w, h, dx, dy] = foundationPlate;
		a.drawImage(all.foundation, sx, sy, w, h, x + dx, y + dy, w, h);
		stampShadow(a, all[deckShadowSheet], x, y, true);
	};
	function machine(name: string, x: number, y: number, work: boolean, screenMs: number, hot = false) {
		if (!name) return;
		const frame = machineColumn(screenMs, work);
		c.drawImage(all[name], frame * 136, (hot ? 2 : work ? 1 : 0) * 132, 136, 132, x - 68, y - 116, 136, 132);
	}
	function service(x: number, y: number, progress = -1) {
		paintService(c, { atlas: all[moduleArt], shutters: all[intakeShutterArt] }, x, y, progress);
	}
	return { c, a, ground, frame, pad, machine, service };
}

export function scene(canvas: HTMLCanvasElement, b: Board, art: Awaited<ReturnType<typeof assets>>, yard: Yard) {
	const { all, conveyor } = art;
	const { dock: d, gate: g, store: p, rows, mid: m } = b;
	const { c, a, ground, frame, pad, machine, service } = deck(canvas, b, art);
	const pads = yard.layout.pads;
	const cables = wiring(b, pads[0] !== 'empty');
	const inlet = fiber(a, all, '#a7c5c5', cables.inlet);
	const lines = cables.lines.map((path, i) => fiber(a, all, i ? '#f2a865' : '#92c7de', path));

	const bridge = fiber(a, all, '#5fe2bb', cables.bridge);
	const hasB = yard.level.machines.length > 0 || yard.layout.pads[1] !== 'empty';
	const connected = yard.layout.track !== 'none';
	pad(d, m - 16);
	pad(g, m - 16, false, !yard.book && !yard.level.interval);
	for (const i of sides) if (!i || hasB) pad(p, rows[i] - 16, pads[i] === 'empty');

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
	const tracking = new Tracking(c, yard.trays);
	function paint(still: boolean, selected = -1) {
		tracking.begin(selected);
		const pinned = yard.trays[selected];
		const now = yard.engine.now,
			time = still ? 0 : now / yardPace;
		c.drawImage(ground, 0, 0);
		// All the optical cores are behind the housings.
		for (const item of yard.transfers)
			if (!item.done)
				bridge.pulse(
					c,
					now - item.at - (item.remove ? timings.purge : timings.copy),
					false,
					item.remove ? '#ff9883' : '#a1ffba',
				);
		for (const t of yard.trays) {
			const elapsed = now - t.start;
			const trace = pinned === t ? '#ffe261' : t.order.editor ? '#fff4ce' : undefined;
			const color = trace ?? (t.order.write ? '#ffb360' : '#7bffd9');
			if (t.stage === 'miss' || t.stage === 'fill')
				bridge.pulse(c, elapsed - timings.upstream, t.stage === 'miss', trace);
			if (t.stage === 'arrive') inlet.pulse(c, elapsed - timings.dock, false, color);
			if (t.stage === 'forward') lines[t.side].pulse(c, elapsed - timings.sort, false, color);
			if (t.stage === 'return') {
				const error = t.droppedAt !== undefined || (!!t.receipt && t.receipt.count !== 1);
				lines[error ? t.landing : t.side].pulse(c, elapsed - timings.pack, true, error ? '#ff6542' : trace);
				inlet.pulse(c, elapsed - timings.pack - messageHopMs - timings.relay, true, error ? '#ff6542' : trace);
			}
		}

		for (let i = 0; i < yard.trays.length; i++) {
			const t = yard.trays[i],
				o = t.order;
			const [x, y] = bay(b, i);
			const ready = now < o.at,
				returned = t.stage === 'done' && now >= t.end + 18;
			if (ready || (returned && t.droppedAt === undefined)) {
				tray(
					c,
					x,
					y,
					o.key,
					ready ? o.version : t.actual || o.version,
					ready ? !!o.write : o.write ? !t.actual : !!t.actual,
					!!o.write,
				);
				tracking.mount(t, x, y);
			}
			c.fillStyle = ready ? '#aec6d1' : !returned ? '#faca7b' : t.reason ? '#ff887a' : '#8ce7ad';
			if (t.droppedAt !== undefined || (returned && t.receipt && t.reason)) {
				c.fillStyle = '#ff644d';
				for (let j = -4; j <= 4; j++) {
					c.fillRect(x + j, y - 11 + j, 2, 2);
					c.fillRect(x + j, y - 11 - j, 2, 2);
				}
			} else if (!ready) c.fillRect(x - 3, y - 4, 6, 2);
		}
		machine(
			'client',
			d,
			m - 16,
			now - yard.result.lastAt < 50 || now - yard.line.lastAdmission < timings.dock,
			time,
		);
		if (yard.book) {
			const y = m - 16;
			// The standard FIFO bed and priority rim have different mounting heights.
			c.drawImage(all.foundation, 160, 0, 160, 160, g - 80, y - 110, 160, 160);
			const mount = y;
			if (!paintSorter(c, all.sorter, yard.line, g, mount, now, still, 12))
				machine('rabbitmq', g, mount + 16, yard.line.depth > 0, time);
			conveyor.unload(c, yard.line, g, y, now, still, 24);
			catchSlip(c, all[receiptArt], g, m, yard.book.policy, yard.routed, now, still, tracking.mount);
		} else if (yard.level.interval) {
			// One head drives two independent rails, both on the same foundation.
			const rise = 32;
			for (const row of sides) {
				const y = m - 16 - row * rise;
				const rail = row ? conveyor : conveyor.lower;
				rail.railing(c, g, y, false);
				if (!row) frame(c, 1, g, y);
				if (row === 1) {
					const mount = y + rim.bodyY;
					if (!paintSorter(c, all.sorter, yard.line, g, mount, now, still, 12))
						machine('rabbitmq', g, mount + 16, yard.line.depth > 0, time);
				}
				// Compress the release stroke to clear the next 75 ms handoff.
				const deck = yard.decks[row];
				rail.unload(c, deck, g, y, now, still, 24, tracking.queue);
				// Immediate solo dispatches never enter a waiting slot, but still open the inlet.
				const taken = yard.routed;
				const lit = taken && Number(!!taken.order.urgent) === row && now - taken.dispatched < 36;
				frame(c, 3 + row + (lit ? 2 : 0), g - 51, y - 4);
			}
			drawWheel(c, all[wheelArt], g, m, yard, still);
		} else {
			const age = now - yard.line.lastDispatch;
			const routed = yard.routed;
			service(g, m, age >= 0 && age < timings.sort ? still ? 0.5 : age / timings.sort : -1);
			if (routed && age >= 0 && age < timings.sort) tracking.mount(routed, g - 28, m - 7, true);
			drawRouter(
				c,
				all[sorterArt],
				g,
				m,
				routed?.side ?? 0,
				age < timings.sort ? (still ? 0.5 : age / timings.sort) : -1,
			);
		}
		for (const i of sides) {
			if (i && !hasB) continue;
			const pad = yard.layout.pads[i],
				job = yard.busy[i],
				y = rows[i],
				q = yard.waiting[i];
			const purge = yard.layout.track === 'purge';
			let phase = connected ? 0 : -1;
			if (connected) {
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
			}
			if (pad === 'primary' || pad === 'replica')
				vault(
					c,
					all[vaultArt],
					p,
					y,
					pad === 'replica',
					yard.shelves[i],
					job,
					now,
					still,
					phase,
					purge,
					now - yard.overflowAt[i] < 85,
					tracking.mount,
				);
			else if (pad === 'edge') {
				drawEdge(
					c,
					all[edgeArt],
					p,
					y,
					yard.shelves[i],
					job,
					now,
					still,
					phase,
					purge,
					now - yard.overflowAt[i] < 85,
					tracking.mount,
				);
			} else {
				c.fillStyle = '#f2ce8d';
				c.fillRect(p - 10, y - 42, 21, 5);
				c.fillRect(p - 2, y - 50, 5, 21);
			}
			if (yard.book && i === 0) printSlips(c, all[receiptArt], p, y, yard.book, now, still);
			for (let j = 0; j < q.length; j++) {
				const o = q[j].order;
				const [x0, y0] = bufferSlot(pad, p, y);
				packet(c, x0, y0 - j * 12, o.key, !!o.write);
				tracking.mount(q[j], x0, y0 - j * 12, true);
			}
		}
		// Cartons only move on local lifting gear. The network carries light alone.
		for (const item of yard.transfers) {
			if (item.done) continue;
			const elapsed = now - item.at;
			const lag = item.remove ? timings.purge : timings.copy;

			if (item.remove) continue;
			if (elapsed < lag) {
				const v = still ? 1 : Math.min(1, elapsed / 40);
				const [x, y] = chamberSlot(pads[0], p, rows[0]);
				box(c, x, y + 6 - round(6 * v), item.key, item.version);
			} else if (elapsed >= lag + messageHopMs) {
				const amount = still ? 0 : (elapsed - lag - messageHopMs) / timings.apply;
				let idx = 0;
				const items = yard.shelves[1];
				while (idx < items.length && items[idx].key !== item.key) idx++;
				const [x, y] = chamberSlot(pads[1], p, rows[1]);
				const [tx, ty] = pocket(pads[1], p, rows[1], idx);
				box(
					c,
					round(x + (tx - x) * amount),
					round(y + (ty - y) * amount - 10 * Math.sin(Math.PI * amount)),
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
				elapsed = now - t.start;
			let pos: Point,
				loaded = !!o.write,
				version = o.version;
			if (t.droppedAt !== undefined) {
				const age = now - t.droppedAt;
				if (age < 40) {
					const progress = still ? 0 : age / 40;
					const [x0, y0] = bufferSlot(pads[t.landing], p, rows[t.landing]);
					const x = x0 - round(31 * progress),
						y = y0 - 12 * (yard.level.buffer ?? 1) + round(50 * progress * progress - 17 * progress);
					c.globalAlpha = Math.min(1, (40 - age) / 12);
					packet(c, x, y, o.key, !!o.write);
					tracking.mount(t, x, y, true);
					c.globalAlpha = 1;
				}
				continue;
			}
			switch (t.stage) {
				case 'arrive':
					if (elapsed < timings.dock) {
						pos = lift(ix, Math.min(1, elapsed / 18));
					} else if (elapsed >= timings.dock + messageHopMs) {
						if (!yard.level.interval && !yard.book) {
							packet(c, g - 28, m - 7, o.key, !!o.write);
							tracking.mount(t, g - 28, m - 7, true);
						}
						continue;
					} else continue;
					break;
				case 'forward':
					if (elapsed < timings.sort) {
						continue;
					} else if (elapsed >= timings.sort + messageHopMs) {
						const [bx, by] = bufferSlot(pads[k], p, rows[k]);
						const [sx, sy] = landing(pads[k], p, rows[k]);
						const progress = still
							? 0
							: Math.max(0, (2 * (elapsed - timings.sort - messageHopMs)) / timings.unload - 1);
						if (yard.busy[k] || progress < 0.12) {
							packet(c, bx, by - 12 * yard.waiting[k].length, o.key, !!o.write);
							tracking.mount(t, bx, by - 12 * yard.waiting[k].length, true);
							continue;
						}
						pos = [round(bx + (sx - bx) * progress), round(by + (sy - by) * progress)];
					} else continue;
					break;
				case 'service':
					// Each machine draws its own load and gripper in a single pose.
					if (pads[k] !== 'empty') continue;
					pos = landing(pads[k], p, rows[k]);
					break;
				case 'miss':
				case 'fill': {
					const miss = t.stage === 'miss';
					const sending = elapsed < timings.upstream;
					if (!sending && elapsed < timings.upstream + messageHopMs) continue;
					const i = miss === sending ? 1 : 0;
					const amount = still
						? 0.5
						: sending
							? elapsed / timings.upstream
							: 1 - (elapsed - timings.upstream - messageHopMs) / timings.stage;
					pos = swing(c, all[edgeArt], p, rows[i], pads[i] === 'edge', amount);
					loaded = !miss;
					version = t.actual;
					break;
				}
				case 'return': {
					const second = timings.pack + messageHopMs + timings.relay;
					if (elapsed < timings.pack) {
						// Pack replies on the corner shoe so the next arrival has a free lift.
						const travel = still ? 1 : Math.min(1, (elapsed * 2) / timings.pack);
						pos =
							pads[k] === 'empty'
								? landing(pads[k], p, rows[k])
								: swing(c, all[edgeArt], p, rows[k], pads[k] === 'edge', 0.45 * travel);
					} else if (elapsed >= second + messageHopMs) pos = lift(ix, 1);
					else if (elapsed >= timings.pack + messageHopMs && elapsed < second) {
						if (!yard.level.interval && !yard.book) {
							packet(c, g, m + 9, o.key, !!o.write);
							tracking.mount(t, g, m + 9, true);
						}
						continue;
					} else continue;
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
			tracking.mount(t, x, y + 7);
		}
	}
	return Object.assign(paint, { hit: (x: number, y: number) => tracking.hit(x, y) });
}
