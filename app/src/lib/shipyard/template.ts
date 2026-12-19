import type { LineState } from '../game/infrastructure/service-line';
import { finCargo, type FinLoad } from './fin-cargo';
import type { LineTrip } from '../game/infrastructure/line-trip';
import type { ReadRoute } from '../game/infrastructure/service-line';
import { gridCastings, intakeShutterArt, paintBeltJoint, paintCasting, paintDeckEdge, paintDeckLoadWindow, paintDeckRim, rim } from '../pallet/works/grid-floor';
import { serviceDeckRise } from '../factory/deck-grid';
import { moduleArt, serviceLayout } from '../pallet/works/service-grid';
import { groundOffset, WorkshopCamera } from '../pallet/works/workshop-camera';
import { ages, type Age, type Installed, type Service } from './layout';
import { memoryArt, drawMemory } from './memory';

export type Bay = (typeof bays)[number];
export type Table = ReadRoute['first'];
export const bays = ['first', 'fallback'] as const;
export const tables = ['db', 'replica'] as const;
export const title = { api: 'API', render: 'Renderer' } as const;
export const label = { db: 'A', replica: 'B' } as const;
export const housing = [moduleArt, intakeShutterArt, memoryArt] as const;
export type Draft = {
	service: Service;
	bay: Bay;
	routes: Installed;
	carrying?: { x: number; y: number };
};

export type Read = NonNullable<LineTrip['lookup']>;
export function visibleRead(trip: LineTrip | undefined, now: number) {
	const read = trip?.lookup;
	return read && now >= read.at ? read : undefined;
}

// An unexpired local copy may already be stale. Its remaining
// lifetime and the crew's requested revision are separate evidence.
export function memoryLabel(state: LineState, now: number, short = false) {
	if (state.copy) {
		const ms = Math.ceil(state.copy.expiresAt - now);
		const left = ms < 1000 ? ms + ' ms' : Math.ceil(ms / 100) / 10 + ' s';
		const pending = state.fetching ? ' · ' + state.fetching + ' pending' : '';
		return (short ? '' : state.copy.key + ' ') + 'v' + state.copy.version + ' · ' + left + ' left' + pending;
	}
	if (state.fetching) return state.fetching === 1 ? 'Fetching' : 'Fetching ×' + state.fetching;
	return state.memory === 'expired' ? 'Expired' : 'Empty';
}

export function sameFittings(a: Installed[Service], b: Installed[Service]) {
	return (
		a.maxAgeMs === b.maxAgeMs &&
		a.first === b.first &&
		a.fallback === b.fallback &&
		!!a.balance === !!b.balance &&
		!!a.coalesce === !!b.coalesce
	);
}
export function readSlot(program: ReadRoute, read: Read) {
	if (read.source === 'shared') return 3;
	return read.source === 'memory' ? 2 : read.source === program.first ? 0 : 1;
}
export function sourceName(read: Read) {
	if (read.source === 'shared') return read.leader ? 'Shared #' + read.leader : 'Shared read';
	return read.source === 'memory' ? 'RAM' : 'Table ' + label[read.source];
}
// Age at the lookup stays fixed while the response travels to the customer.
export function copyAge(read: Read) {
	if (read.filledAt === undefined) return '';
	const age = read.at - read.filledAt;
	return age < 1000 ? Math.floor(age) + ' ms' : Math.floor(age / 100) / 10 + ' s';
}

// Both the fitted clock and the floor shortcut turn the same way.
export function nextAge(age: Age) {
	return ages[(ages.indexOf(age) + ages.length - 1) % ages.length];
}

// The preferred socket and the alternate never target the same table.
// Only the first socket may exchange their priority. Picking the same
// destination for a fallback cannot silently move the first call.
export function fit(draft: Draft, table: Table): Draft {
	const { service, bay, routes } = draft;
	const { first, fallback } = routes[service];
	if (bay === 'fallback' && first === table) return draft;
	const other = table === 'db' ? 'replica' : 'db';
	const fitted =
		bay === 'first'
			? { first: table, fallback: fallback ? other : undefined }
			: { first: other, fallback: table };
	return { ...draft, routes: { ...routes, [service]: { ...routes[service], ...fitted } } };
}

// A four-tile template sits beyond the edge of the buildable deck. The
// mobile framing keeps both physical tables and the crane in the shot.
const camera = new WorkshopCamera({ w: 0, h: 0 });
const side = camera.pixel({ u: 9, v: -16, z: 0 });
const above = camera.pixel({ u: -13, v: -20, z: 0 });
export function templateSeat(portrait: boolean) {
	return portrait ? above : side;
}
// Discovery selects a reader before sending. Each reader therefore has
// its own inlet and Empty well. A miss never travels to the second Call.
const { order, centers, stride } = serviceLayout;
const sends = [12, 3];
const readers = [false, true].map(pair => gridCastings([
	null, null, pair ? { kind: 'in', direction: 0 } : null, pair ? { kind: 'read', direction: 0 } : null,
	null, { kind: 'empty', direction: 0 }, pair ? { kind: 'reply', direction: 0 } : null, null,
	null, { kind: 'reply', direction: 0 }, pair ? { kind: 'empty', direction: 0 } : null, null,
	{ kind: 'read', direction: 2 }, { kind: 'in', direction: 2 }, null, null,
], 4));
const mids = [8, 7];
export const sockets = [
	...mids.map(index => ({ x: centers[index].x, y: centers[index].y - groundOffset })),
	camera.pixel({ u: 1, v: 1, z: groundOffset + 9 + serviceDeckRise }),
];

export function paintTemplate(
	c: CanvasRenderingContext2D,
	images: Record<string, HTMLImageElement>,
	x: number,
	y: number,
	paired: boolean,
	selected?: Bay,
	ageMs = 0,
	sample?: { slot: number; image: HTMLImageElement; cargo: FinLoad },
	clip = false,
	waiting = false,
	pending?: { slot: number; other: boolean; image: HTMLImageElement },
) {
	const art = { atlas: images[moduleArt], shutters: images[intakeShutterArt] };
	const { cells, outlets } = readers[Number(paired)];
	const chosen = selected && sends[bays.indexOf(selected)];
	paintDeckEdge(c, art, serviceLayout, 'skirt', x, y - groundOffset);
	paintDeckEdge(c, art, serviceLayout, 'rear-rim', x, y - groundOffset);
	for (const index of order) {
		const at = centers[index];
		paintCasting(c, art, cells[index], x + at.x, y + at.y - groundOffset);
		if (chosen !== undefined && readers[1].owners[index] === chosen)
			rim(c, { x: x + at.x, y: y + at.y - groundOffset }, stride, false, '#f2c276');
	}
	paintDeckRim(c, art, serviceLayout, x, y - groundOffset);
	for (const { index, side, connected } of outlets) {
		const at = centers[index];
		paintBeltJoint(c, art, x + at.x, y + at.y - groundOffset, side, connected);
	}
	// Only a measured pending lookup or selected request parks a slip
	// on a Send lift. Only an observed memory value can expose a fin.
	const query = pending ?? (sample && sample.slot < 2 ? sample : undefined);
	paintDeckLoadWindow(c, art, serviceLayout, !!(query || sample), x, y - groundOffset);
	for (let i = 0; query && i < (paired ? 2 : 1); i++) {
		if (i !== query.slot && !pending?.other) continue;
		const at = centers[sends[i]];
		finCargo(c, query.image, x + at.x, y + at.y - groundOffset - 11, 'request', true);
	}
	const front = sockets[2];
	drawMemory(c, images[memoryArt], x + front.x, y + front.y, ageMs, clip, waiting || sample?.slot === 3);
	if (sample?.slot === 2) finCargo(c, sample.image, x + front.x, y + front.y - 27, sample.cargo, true);
	if (sample?.slot === 3)
		finCargo(c, sample.image, x + front.x - 6, y + front.y - (ageMs ? 27 : 17), 'request', true);
}

// The tooling plate is a fixed 1:8 impression of the four-tile master,
// independent of screen size. Stamp it once per fitting, never per Pod.
// This cutaway is used only while inspecting a template. The host and all
// of its status lights stay in the normal floor layer.
export function impression(
	images: Record<string, HTMLImageElement>,
	paired: boolean,
	ageMs = 0,
	clip = false,
) {
	const plate = document.createElement('canvas');
	plate.width = 256;
	plate.height = 168;
	const c = plate.getContext('2d')!;
	c.imageSmoothingEnabled = false;
	paintTemplate(c, images, 128, 109, paired, undefined, ageMs, undefined, clip);
	const token = document.createElement('canvas');
	token.width = 32;
	token.height = 21;
	const ink = token.getContext('2d')!;
	ink.imageSmoothingEnabled = false;
	ink.drawImage(plate, 0, 0, 32, 21);
	return token;
}

export function carriedCall(
	c: CanvasRenderingContext2D,
	images: Record<string, HTMLImageElement>,
	at: { x: number; y: number },
	flip: boolean,
) {
	c.save();
	c.globalAlpha = 0.84;
	const { cells, owners } = readers[1];
	const art = { atlas: images[moduleArt] };
	const slot = Number(flip), middle = centers[mids[slot]];
	for (const i of order) if (owners[i] === sends[slot])
		paintCasting(c, art, cells[i], at.x + centers[i].x - middle.x, at.y + centers[i].y - middle.y);
	c.restore();
}
