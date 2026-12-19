import { cablePulse } from '../../factory/cable-pulse';
import { socketRise } from '../../factory/floor-cable';
import { serviceDeckRise } from '../../factory/deck-grid';
import type { Point } from '../../game/polyline';
import type { Call, Direction, Grid, Trace } from '../../game/resources/module-grid';
import { cableSamples } from '../fiber';
import { flightTint } from './flight-light';
import type { Flight, FlightTrace } from './flight-trace';
import { halfTrip, returnLiftStart, returnRaised } from './grid-motion';
import type { WorkshopCamera } from '$lib/render/workshop-camera';

// Run from a lift out to the nearest parallel service channel, along
// the joint between sockets, then into the receiver at its actual jack.
function conduit(camera: WorkshopCamera, center: Point, direction: Direction, jack: Point, returning: boolean) {
	const p = camera.onPlane(center, serviceDeckRise), q = camera.onPlane(jack, 0);
	const along = direction % 2 ? 'v' : 'u', across = direction % 2 ? 'u' : 'v';
	const tap = { ...p, z: serviceDeckRise + 9 };
	const channel = { ...tap, z: serviceDeckRise + 3, [across]: p[across] + (q[across] < p[across] ? -0.5 : 0.5) };
	const bend = { ...channel, [along]: q[along] };
	const path = cableSamples([camera.pixel(tap), camera.pixel(channel), camera.pixel(bend),
		camera.pixel({ ...q, z: channel.z }), camera.pixel({ ...q, z: socketRise })]);
	if (returning) path.reverse();
	return path;
}

interface Stroke {
	start: number;
	end: number;
	path: Point[];
	tint: string;
}

export function roofFibers(camera: WorkshopCamera, contacts: ReadonlyMap<number, Point>, pad: number,
	flights: FlightTrace, centers: Point[], grid: Grid, traces: readonly Trace[]) {
	const sends = new Map<number, Flight[]>(), replies = new Map<number, Flight[]>();
	for (const f of flights.legs) {
		if (!contacts.has(f.cable)) continue;
		const outbound = (f.mark.loss?.from ?? f.mark.from) === pad;
		if (!outbound && (f.stopped !== undefined || f.mark.pad !== pad)) continue;
		const index = outbound ? sends : replies;
		const at = outbound ? f.start : f.end;
		if (!index.has(at)) index.set(at, []);
		index.get(at)!.push(f);
	}
	return liftSignals(camera, centers, grid, traces, (send, returning) => {
		const legs = sends.get(send.depart)?.filter(f => f.end === send.arrive);
		if (!legs || legs.length !== 1) return;
		let leg = legs[0];
		if (returning) {
			const back = replies.get(returning.returned)?.filter(f => f.cable === leg.cable);
			if (!back || back.length !== 1) return;
			leg = back[0];
		}
		return { jack: contacts.get(leg.cable)!, tint: flightTint(leg, flights.duplex.has(leg.cable)) };
	});
}

interface Contact { jack: Point; tint: string }

/** The same narrow glass inlay can serve a Call or a fixed Reply bed. */
export function paintFiberChannel(ctx: CanvasRenderingContext2D, path: readonly Point[], tint = '#779aab') {
	ctx.fillStyle = '#112736';
	for (const p of path) ctx.fillRect(p.x - 1, p.y - 1, 3, 3);
	ctx.fillStyle = tint;
	for (const p of path) ctx.fillRect(p.x, p.y, 1, 1);
}

export function lightFiberChannel(ctx: CanvasRenderingContext2D, path: readonly Point[], phase: number, tint: string, reduced: boolean) {
	if (reduced) {
		const alpha = ctx.globalAlpha;
		ctx.globalAlpha = alpha * 0.65;
		ctx.fillStyle = tint;
		for (const p of path) ctx.fillRect(p.x, p.y, 1, 1);
		ctx.globalAlpha = alpha;
		ctx.fillStyle = '#fffce6';
		// Put a steady highlight just before the lip of the receiver.
		const seat = Math.max(0, path.length - 8);
		for (let i = Math.max(0, seat - 6); i < seat; i++)
			ctx.fillRect(path[i].x, path[i].y, 1, 1);
	} else cablePulse(ctx, path, Math.floor(path.length * phase), false, tint, 'follow');
}

/** Only light an installed contact with a measured crossing. Row streams
 * share one departure but each returning row drives its own lift. */
export function liftSignals(camera: WorkshopCamera, centers: Point[], grid: Grid, traces: readonly Trace[],
	contact: (send: Pick<Call, 'depart' | 'arrive' | 'source'>, returning?: Call) => Contact | undefined) {
	const strokes: Stroke[] = [];
	const paths = new Map<string, Point[]>();
	function add(index: number, { jack, tint }: Contact, returning: boolean, start: number, end: number, port = index) {
		if (end <= start) return;
		const key = port + '/' + jack.x + '/' + jack.y + '/' + returning;
		let path = paths.get(key);
		if (!path) {
			path = conduit(camera, centers[port], grid[index]!.direction, jack, returning);
			paths.set(key, path);
		}
		strokes.push({ start, end, path, tint });
	}
	for (const { steps } of traces) for (const [i, step] of steps.entries()) {
		const { index, call } = step;
		const send = call ?? step.unanswered;
		if (!send || send.arrive <= send.depart || grid[index]?.kind !== 'read') continue;
		const leg = contact(send);
		if (!leg) continue;
		if (!step.returnOnly) {
			const sink = step.start + (i ? halfTrip(steps[i - 1], step) : 0);
			add(index, leg, false, sink, send.depart);
		}
		if (!call) continue;
		const back = contact(send, call);
		if (!back) continue;
		const outgoing = step.out === undefined ? 0 : halfTrip(step, steps[i + 1], grid);
		add(index, back, true, returnLiftStart(call), returnRaised(step, outgoing), step.port);
	}
	strokes.sort((a, b) => a.start - b.start);
	// Only expose the fine glass inlay during the measured lift stroke.
	// The external fiber exclusively owns the intervening wire flight.
	return (ctx: CanvasRenderingContext2D, now: number, reduced: boolean) => {
		for (const { start, end, path, tint } of strokes) {
			if (now < start) break;
			if (now >= end) continue;
			paintFiberChannel(ctx, path, reduced ? tint : undefined);
			if (!reduced) lightFiberChannel(ctx, path, (now - start) / (end - start), tint, false);
		}
	};
}
