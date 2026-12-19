import { pulseReach, type LightSample } from '../factory/cable-pulse';
import type { Point } from '../game/polyline';
import { orbitalPath } from './orbital';
import type { LineLeg } from '../game/infrastructure/service-line';
import type { LineStage, LineTrip } from '../game/infrastructure/line-trip';
import { berth, source, type Wiring } from './layout';

export const endpoint = (id: string) => (id === 'crews' ? source : Number(id));

/** Include the crew's own path, its publication and the table path of
 * a shared read, revealed only when this crew joins the call. */
export function itinerary(network: Wiring, trip: LineTrip, owner?: LineTrip) {
	const contact = new Float64Array(network.plan.length).fill(Infinity);
	contact[source] = trip.at;
	function include(stage: LineStage) {
		if (!stage.leg) return;
		const { from, to, start } = stage.leg;
		for (const id of network.path(endpoint(from), endpoint(to))) contact[id] = Math.min(contact[id], start);
	}
	trip.stages.forEach(include);
	trip.copy?.stages.forEach(include);
	if (owner && trip.lookup) {
		for (const stage of owner.stages) {
			if (!stage.leg || (stage.role !== 'db' && stage.role !== 'replica')) continue;
			const { from, to } = stage.leg;
			for (const id of network.path(endpoint(from), endpoint(to))) {
				contact[id] = Math.min(contact[id], trip.lookup.at);
			}
		}
	}
	return contact;
}

/** The outgoing receipt and asynchronous copy may share any number
 * of tiles. Use two cores up to their actual junction, even when both
 * endpoints are the same distance away and the heads travel together. */
export function splitRuns(saves: readonly LineTrip[], route: (leg: LineLeg) => readonly number[]) {
	const runs = new Map<LineLeg, number>();
	for (const save of saves) {
		const copy = save.copy?.leg;
		if (!copy) continue;
		const receipt = save.stages.find((s) => s.leg?.reply && s.leg.from === copy.from)?.leg;
		if (!receipt) continue;
		const a = route(copy),
			b = route(receipt);
		let i = 0;
		while (i < a.length && a[i] === b[i]) i++;
		if (i > 1) {
			runs.set(copy, -(i - 1));
			runs.set(receipt, i - 1);
		}
	}
	return runs;
}

// Same rockers as the baked hose in tools/art/lunar/shipyard.js. Each elbow
// starts 10 model units from the tile centre, with 4.48-unit control points.
const bend = 10 / (24 * Math.SQRT2);
const control = 4.48 / 10;
export const trunkGlassRise = 5;
const pitch = 28; // One projected tile is (±24, ±14) art pixels.

function deckPoint(
	out: LightSample,
	feet: readonly Point[],
	ports: Uint8Array,
	path: readonly number[],
	pos: number,
	strand: number,
	spacing: number,
) {
	const k = Math.round(pos);
	const id = path[k];
	const mask = ports[id];
	const d = pos - k;
	let x: number, y: number;
	if (
		k > 0 &&
		k < path.length - 1 &&
		Math.abs(d) * spacing < bend &&
		(mask === 3 || mask === 6 || mask === 9 || mask === 12)
	) {
		const a = feet[path[k - 1]],
			b = feet[id],
			c = feet[path[k + 1]];
		const u = (1 + d * spacing / bend) * 0.5,
			v = 1 - u;
		const left = bend / spacing * v * v * (v + 3 * u * control);
		const right = bend / spacing * u * u * (u + 3 * v * control);
		x = b.x + (a.x - b.x) * left + (c.x - b.x) * right;
		y = b.y + (a.y - b.y) * left + (c.y - b.y) * right;
	} else {
		const j = Math.min(path.length - 2, Math.floor(pos));
		const a = feet[path[j]],
			b = feet[path[j + 1]];
		x = a.x + (b.x - a.x) * (pos - j);
		y = a.y + (b.y - a.y) * (pos - j);
	}
	// Two simultaneous departures share the jacket as far as the fork.
	// Separate their cores inside the fabric sleeve, never above the cable.
	const split = strand ? Math.min(2, Math.max(0, (Math.abs(strand) - pos) * pitch * spacing / 4)) : 0;
	out.x = Math.round(x);
	out.y = Math.round(y) - trunkGlassRise + Math.round(split) * Math.sign(strand);
	out.thin = true;
	out.core = split >= 0.5 ? 'split' : 'trunk';
	out.hidden = false;
	out.raised = false;
}

/** Reuse just the lit pixels. A large bank can have thousands of distinct
 * routes. There is no need to rasterize or retain a full path per pair. */
export function beam() {
	const pixels: LightSample[] = Array.from({ length: pulseReach + 1 }, () => ({ x: 0, y: 0 }));
	return { pixels, front: 0, orbital: false, color: '' };
}

export function illuminate(
	run: ReturnType<typeof beam>,
	feet: readonly Point[],
	ports: Uint8Array,
	path: readonly number[],
	leg: Pick<LineLeg, 'start' | 'end' | 'due'>,
	at: number,
	strand: number,
	pose = 0,
	cords?: ReadonlyMap<number, readonly Point[]>,
) {
	const incoming = path[0] === source;
	const lead = incoming || path[path.length - 1] === source ? orbitalPath(incoming, pose) : undefined;
	const extension = Math.max(0, (lead?.length ?? 0) - 1);
	const first = cords?.get(path[0]);
	const last = cords?.get(path[path.length - 1]);
	const entry = first?.length ?? 0, exit = last?.length ?? 0;
	const spacing = cords ? berth : 1;
	const length = entry + exit + (path.length - 1 - Number(!!first) - Number(!!last)) * pitch * spacing;
	const origin = incoming ? extension : 0;
	// The orbital feed and the fabric are sections of one measured flight.
	// An interruption clips it without compressing the remaining distance.
	const t = (at - leg.start) / ((leg.due ?? leg.end) - leg.start);
	const head = Math.round(t * (length + extension));
	run.front = Math.min(head, pulseReach);
	run.orbital = false;
	for (let i = 0; i <= run.front; i++) {
		const p = run.pixels[i];
		const index = head - run.front + i - origin;
		if (lead && (index < 0 || index > length)) {
			const core = lead[incoming ? index + extension : index - length];
			p.x = feet[source].x + core.x;
			p.y = feet[source].y + core.y;
			p.thin = true;
			p.core = undefined;
			p.raised = core.raised;
			p.hidden = core.hidden;
			run.orbital ||= !!core.raised;
		} else if ((first && index < entry) || (last && index >= length - exit)) {
			const leaving = first && index < entry;
			const pixels = leaving ? first : last!;
			const step = leaving ? index : Math.max(0, length - index - 1);
			p.x = pixels[step].x;
			p.y = pixels[step].y;
			p.thin = true;
			p.core = undefined;
			if (leaving && strand) {
				// A shared lead can itself reach the fork. Follow the same
				// bend on two sides of its centre until the panel divides it.
				const a = pixels[Math.max(0, step - 3)];
				const b = pixels[Math.min(pixels.length - 1, step + 3)];
				const dx = b.x - a.x, dy = b.y - a.y;
				const spacing = Math.min(1.3, step / 2, (entry - step) / 2) * Math.sign(strand);
				const normal = spacing / (Math.hypot(dx, dy) || 1);
				p.x += Math.round(dy * normal);
				p.y -= Math.round(dx * normal);
				p.core = 'split';
			}
			p.hidden = p.raised = false;
		} else {
			const pos = Number(!!first) + (index - entry) / (pitch * spacing);
			deckPoint(p, feet, ports, path, pos, strand, spacing);
		}
	}
}
