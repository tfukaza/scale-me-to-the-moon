import { cabinet, cabinetRise, cabinetSheet } from '../shipyard/fabric';
import { housing, paintTemplate } from '../shipyard/template';
import { magazine, tray, trayArt } from '../shipyard/tray';
import { beam, illuminate } from '../shipyard/cable-run';
import { drawArchive } from '../shipyard/archive';
import { vaultArt, vaultCell } from '../pallet/vault';
import { fittingArt } from '../pallet/works/platform-art';
import { finArt, finCargo, hostLift, signal, type FinLoad } from '../shipyard/fin-cargo';
import {
	hostArt,
	scaleHost,
	windowArt,
	type MemoryPose,
	type ScaleHostPhase,
} from '../pallet/works/scale-host';
import { cablePulse } from '../factory/cable-pulse';
import { cableUnderpassArt, paintUnderpass } from '../factory/cable-underpass';
import { cablePieces, cableSheet } from '../factory/ethernet-jack';
import { ages } from '../shipyard/layout';
import { memoryArt, drawMemory } from '../shipyard/memory';
import { stampDeckTile, deckTileSheet } from '../factory/deck-sprites';
import type { Entry } from './types';
import { hostCycle, overloadCycle } from '../shipyard/floor';
import { messageHopMs } from '../game/traffic';
import { webTiming } from '../game/pace';
import { at, cycle, span, storageMs, stroke } from './timing';

/** Free-running host loop at gallery frame i, on the floor's own cycle. */
const loop = (i: number, overload = false) => (at(i) / (overload ? overloadCycle : hostCycle)) % 1;
/** One fiber leg at the Shipyard's close-up pace. */
const legMs = messageHopMs / webTiming.pace;
const legTime = (i: number) => (i ? at(i - 1) * webTiming.pace : -1);

const phase: ScaleHostPhase[] = [
	'ready',
	'busy',
	'overload',
	'starting',
	'warming',
	'warm',
	'offline',
	'unavailable',
	'empty',
	'disabled',
];
const labels = [
	'Ready',
	'Working',
	'Overload',
	'Booting',
	'Starting Pod',
	'Warm',
	'Offline',
	'Unavailable',
	'Empty',
	'Disabled',
];
const play = { href: '/campaign?chapter=sky-prints&goal=5', label: 'Sky prints' };
const windows: { name: string; pose: MemoryPose; phase: ScaleHostPhase; reserved?: boolean }[] = [
	{ name: 'RAM · empty', pose: 'cold', phase: 'ready' },
	{ name: 'RAM · fetching', pose: 'fetching', phase: 'busy' },
	{ name: 'RAM · blue fins', pose: 'blue', phase: 'busy' },
	{ name: 'RAM · orange fins', pose: 'orange', phase: 'busy' },
	{ name: 'RAM · expired', pose: 'expired', phase: 'ready' },
	{ name: 'RAM · reserved under load', pose: 'orange', phase: 'overload', reserved: true },
	{ name: 'Read clip · open', pose: 'open', phase: 'ready' },
	{ name: 'Read clip · sharing', pose: 'sharing', phase: 'ready' },
	{ name: 'Read clip · busy', pose: 'sharing', phase: 'busy', reserved: true },
];
const hosts: Entry[] = (['api', 'render'] as const).map((role) => ({
	id: role === 'api' ? 'api-host' : 'renderer-host',
	group: role === 'api' ? 'Compute' : 'Workers',
	name: role === 'api' ? 'Application Pod host' : 'Render host',
	family: 'Pod socket · 1 × 1',
	description:
		role === 'api'
			? 'One host fits one Node.js Pod. The green spindle seats when the Pod is ready. An optional RAM window shows the last drawing kept by that Pod.'
			: 'One Pod turns a saved drawing into a print. Its ivory slide rises during a cold fetch. The window shows the last local copy until expiry or restart.',
	source: 'app/src/lib/pallet/works/scale-host.ts',
	play: role === 'api' ? { href: '/campaign?chapter=moonshot&goal=1', label: 'Moonshot' } : play,
	art: [hostArt[role], windowArt, fittingArt, finArt],
	width: 48,
	height: 64,
	frames: cycle(hostCycle),
	variants: [...labels, ...labels.map((name) => name + ' · reserved'), ...windows.map((w) => w.name),
		'Read ticket', ...(role === 'api' ? ['Save · blue fins', 'Save · orange fins'] : [])],
	draw(c, images, frame, variant = 0) {
		const reader = windows[variant - 2 * phase.length];
		const working = variant - 2 * phase.length - windows.length;
		const shown = working >= 0 ? 'busy' : reader?.phase ?? phase[variant % phase.length];
		scaleHost(
			c,
			images[hostArt[role]],
			24,
			48,
			shown,
			working < 0 && (reader ? !!reader.reserved : variant >= phase.length),
			loop(frame, shown === 'overload'),
			false,
			role,
			images[windowArt],
			reader?.pose,
		);
		if (working >= 0) hostLift(c, images[fittingArt], images[finArt], 24, 48, role === 'render',
			working === 0 ? 'request' : working === 1 ? 'blue' : 'orange', Math.min(1, at(frame) / hostCycle), true);
	},
}));

const loads: FinLoad[] = ['blue', 'orange', 'request', 'receipt'];
const feet = [
	{ x: 24, y: 29 },
	{ x: 48, y: 43 },
	{ x: 72, y: 57 },
	{ x: 72, y: 29 },
	{ x: 24, y: 57 },
];
const ports = new Uint8Array([1, 15, 4, 2, 8]);
const paths = [
	[0, 1, 2],
	[2, 1, 0],
	[0, 1, 3],
	[3, 1, 0],
];
const ray = beam();
const copyRay = beam();
const exposure = { start: 0, end: messageHopMs };
const cutExposure = { start: 0, end: messageHopMs / 2, due: messageHopMs };
const publicationPath = [3, 1, 4];
const templateSamples = [
	{ name: 'First read · address', slot: 0, cargo: 'request' },
	{ name: 'Fallback · address', slot: 1, cargo: 'request' },
	{ name: 'Local copy · blue fins', slot: 2, cargo: 'blue' },
	{ name: 'Local copy · orange fins', slot: 2, cargo: 'orange' },
	{ name: 'Sharing an in-flight read', slot: 3, cargo: 'request' },
] as const;
const fittings = ages.flatMap((age) =>
	['One reader', 'Failover'].map((service) => service + (age ? ' · RAM ' + age / 1000 + ' s' : ' · no RAM')),
);
export const yard: Entry[] = [
	...hosts,
	...hosts.map((host, i): Entry => ({
		...host,
		id: i ? 'render-cabinet' : 'api-cabinet',
		name: i ? 'Render cabinet' : 'API cabinet',
		family: 'Server cabinet · 2 × 2',
		description: 'An individual Pod socket on a freestanding cabinet. Use Fiber to connect it to a Fabric panel.',
		source: 'app/src/lib/shipyard/fabric.ts',
		art: [...host.art, cabinetSheet],
		width: 112, height: 108, play,
		draw(c, images, frame, variant) {
			cabinet(c, images[cabinetSheet], 56, 72, !!i);
			c.save();
			c.translate(56 - 24, 72 - cabinetRise - 48);
			host.draw(c, images, frame, variant);
			c.restore();
		},
	})),
	{
		id: 'pod-template',
		name: 'Pod template',
		group: 'Compute',
		family: 'Node.js · 4 × 4',
		description:
			'Fit one read program across a service. Each Pod can keep local copies for opens or prints. Fit a clip to share overlapping reads for the same drawing on one Pod. The tables stay shared.',
		source: 'app/src/lib/shipyard/template.ts',
		play,
		art: [...housing, finArt],
		width: 256,
		height: 168,
		variants: [...fittings, ...templateSamples.map((s) => s.name)],
		draw(c, images, _f, v = 0) {
			const sample = templateSamples[v - fittings.length];
			if (sample) {
				paintTemplate(
					c,
					images,
					128,
					109,
					true,
					undefined,
					1000,
					{
						slot: sample.slot,
						cargo: sample.cargo,
						image: images[finArt],
					},
					sample.slot === 3,
				);
				return;
			}
			paintTemplate(c, images, 128, 109, !!(v % 2), undefined, ages[v >> 1]);
		},
	},
	{
		id: 'pod-clip',
		name: 'Read clip',
		group: 'Modules',
		family: 'Pod · 2 × 2',
		description:
			'One Pod can send one table read for several crews asking for the same drawing. The clip closes while they wait. Add RAM to reuse the answer after it comes back.',
		source: 'app/src/lib/shipyard/memory.ts',
		play,
		art: [memoryArt],
		width: 78,
		height: 65,
		variants: ['Open', 'Sharing'].flatMap((state) =>
			ages.map((age) => state + (age ? ' · RAM ' + age / 1000 + ' s' : ' · no RAM')),
		),
		draw(c, images, _f, v = 0) {
			drawMemory(c, images[memoryArt], 39, 43, ages[v % ages.length], true, v >= ages.length);
		},
	},
	{
		id: 'pod-memory',
		name: 'Pod memory',
		group: 'Modules',
		family: 'Pod · 2 × 2',
		description:
			'Each API or renderer Pod keeps its own copy until the timer runs out or its Pod restarts. A longer lifetime saves reads but can send an older print.',
		source: 'app/src/lib/shipyard/memory.ts',
		play,
		art: [memoryArt],
		width: 78,
		height: 65,
		variants: ['1 second', '5 seconds', '30 seconds'],
		draw(c, images, _f, v = 0) {
			drawMemory(c, images[memoryArt], 39, 43, ages[v + 1]);
		},
	},
	{
		id: 'deck-tile',
		name: 'Platform tile',
		group: 'Infrastructure',
		family: 'Deck · 1 × 1',
		description:
			'The same steel tile supports equipment bays and cable aisles. Each exposed tile edge has a finished wall.',
		source: 'app/src/lib/factory/deck-sprites.ts',
		play: { href: '/workshops/eclipse-relay', label: 'Eclipse relay' },
		art: [deckTileSheet],
		width: 48,
		height: 42,
		variants: ['Interior', 'East wall', 'South wall', 'Corner'],
		still: 0,
		draw(c, images, _f, v = 0) {
			stampDeckTile(c, images[deckTileSheet], 0, 0, v, 24, 0);
		},
	},
	{
		id: 'fiber-underpass',
		name: 'Cable underpass',
		group: 'Network',
		family: 'Fiber and Fabric',
		description: 'An open steel channel carries a through-cable under a machine foundation. The same cable emerges on the far side.',
		source: 'tools/art/lunar/jacks.js',
		art: [cableUnderpassArt, cableSheet, deckTileSheet],
		play: { href: '/workshops/launch-grid?size=100&hybrid=1', label: 'Everything app' },
		width: 96, height: 76, frames: 1,
		variants: ['Fiber · right wall', 'Fiber · bottom wall', 'Fabric · right wall', 'Fabric · bottom wall'],
		draw(c, images, _frame, variant = 0) {
			const right = variant % 2 === 0;
			const fabric = variant >= 2;
			const x = 48, y = 39, dx = right ? 24 : -24;
			cablePieces([{ x: x - dx, y: y - 14 }, { x: x + dx, y: y + 14 }],
				(sx, sy, w, h, px, py) => c.drawImage(images[cableSheet], sx, sy, w, h, px, py, w, h),
				fabric ? 'fabric' : 'fiber');
			stampDeckTile(c, images[deckTileSheet], 0, 0, 3, x - dx / 2, y - 29);
			paintUnderpass(c, images[cableUnderpassArt], { x, y, face: right ? 'right' : 'bottom', size: Number(fabric) });
		},
	},
	{
		id: 'fabric-trunk',
		name: 'Fabric trunk',
		group: 'Network',
		family: 'Optical core',
		description:
			'Fabric joins panels. Use regular fiber between a building and a panel. A longer run covers more ground in the same hop. A read carries only an address. On the return trip the light shows the fins the service actually found.',
		variants: [
			'Save · blue fins',
			'Save · orange fins',
			'Read · address',
			'Return · receipt',
			'Return · blue fins',
			'Return · orange fins',
			'Fork · receipt and copy',
			'Cut mid-crossing',
			'Idle',
			'Disconnected',
		],
		source: 'app/src/lib/shipyard/cable-run.ts',
		play,
		art: [trayArt],
		width: 96,
		height: 72,
		frames: span(legMs),
		still: 1 + Math.round((0.625 * legMs) / at(1)),
		draw(c, images, frame, v = 0) {
			const f = legTime(frame);
			for (let i = 0; i < feet.length; i++)
				tray(c, images[trayArt], ports[i] + (v === 9 ? 16 : 0), feet[i].x, feet[i].y);
			if (v >= 8 || (v === 7 && f >= cutExposure.end)) return;
			if (v === 6) {
				illuminate(ray, feet, ports, paths[3], exposure, f, 1);
				illuminate(copyRay, feet, ports, publicationPath, exposure, f, -1);
				cablePulse(c, ray.pixels, ray.front, false, signal.receipt, 'single');
				cablePulse(c, copyRay.pixels, copyRay.front, false, signal.orange, 'single');
				return;
			}
			const path = paths[Number(v >= 3 && v < 6) + (v === 1 || v === 5 ? 2 : 0)];
			illuminate(ray, feet, ports, path, v === 7 ? cutExposure : exposure, f, 0);
			cablePulse(c, ray.pixels, ray.front, false, signal[loads[v % 4]], 'single');
		},
	},
	{
		id: 'queue-magazine',
		name: 'Queue gauge',
		group: 'Workers',
		family: 'Waiting & refusals',
		description:
			'Each row marks a longer wait line at this host. The red pin trips only when a new request is refused. A busy machine can still have an empty queue.',
		variants: ['1–2 waiting', '3–6 waiting', '7+ waiting', 'Full · refusal'],
		source: 'app/src/lib/shipyard/tray.ts',
		play,
		art: [hostArt.api, trayArt],
		width: 58,
		height: 60,
		frames: cycle(overloadCycle),
		draw(c, images, f, v = 0) {
			scaleHost(c, images[hostArt.api], 29, 44, 'overload', false, loop(f, true), false);
			magazine(c, images[trayArt], 29, 44, v === 0 ? 1 : v === 1 ? 3 : 7, v === 3 ? at(f) : Infinity, false);
		},
	},
	{
		id: 'drawing-archive',
		name: 'Drawing archive',
		group: 'Storage',
		family: 'PostgreSQL · 3 × 3',
		description:
			'The primary stores one table. A separate read-only copy can receive the committed drawings asynchronously on a different power feed.',
		art: [vaultArt, finArt],
		width: vaultCell.width,
		height: vaultCell.height,
		frames: span(storageMs),
		source: 'app/src/lib/shipyard/archive.ts',
		play,
		variants: ['Primary · write', 'Primary · read', 'Standby · apply copy', 'Standby · read', 'Waiting calls', 'Refused call'],
		draw(c, images, f, v = 0) {
			const status = v >= 4;
			const write = v % 2 === 0;
			drawArchive(c, images[vaultArt], images[finArt], vaultCell, v === 2 || v === 3,
				!status && f > 0, !status && write, Math.max(0, stroke(f, storageMs)), false, 'blue', write ? 'orange' : 'blue',
				false, false, status ? Math.min(3, Math.floor(at(f) / 120)) : 0, v === 5);
		},
	},
	{
		id: 'fin-pallet',
		name: 'Fin pallet',
		group: 'Parts',
		description:
			'A save carries the actual fins. A read carries the address. A reply can bring back an older variant even when the customer asked for the latest.',
		variants: ['Blue fins', 'Orange fins', 'Read ticket', 'Save receipt'],
		art: [finArt],
		width: 32,
		height: 32,
		source: 'app/src/lib/shipyard/fin-cargo.ts',
		play,
		draw(c, images, _f, v = 0) {
			finCargo(c, images[finArt], 16, 24, loads[v]);
		},
	},
];
