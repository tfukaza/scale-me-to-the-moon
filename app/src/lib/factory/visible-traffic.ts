import type { Point } from '$lib/game/polyline';
import type { FloorFrame, FloorRoute } from './floor-renderer';
import { floorAspectRatio } from './isometric';
import { cablePhase, visiblePacketCount, visitPackets } from './traffic-animation';

interface Lane {
	route: FloorRoute;
	reply: boolean;
	count: number;
	offset: number;
	ingress: boolean;
}

/** Sample visible traffic across the entire map. Reserving the ingress first still leaves the
 * last bays represented when a small screen cannot show every busy cable at once. */
export class VisibleTraffic {
	private bounds = new WeakMap<
		Point[],
		{ left: number; right: number; top: number; bottom: number; offset: number }
	>();
	private lanes: Lane[] = [];
	private activeLanes = 0;
	private previous?: FloorFrame;

	update(f: FloorFrame) {
		const old = this.previous;
		this.previous = f;
		if (
			old &&
			old.frame === f.frame &&
			old.scale === f.scale &&
			old.routes === f.routes &&
			old.flow === f.flow &&
			old.replyFlow === f.replyFlow &&
			old.ingressId === f.ingressId
		)
			return;
		this.activeLanes = 0;
		if (this.lanes.length > f.routes.length * 2) this.lanes.length = f.routes.length * 2;
		const v = f.frame,
			scale = f.scale ?? 1;
		let desired = 0,
			reserved = 0;
		for (const r of f.routes) {
			const sends = f.flow.get(r.id),
				replies = f.replyFlow.get(r.id);
			if (r.down || !(sends || replies)) continue;
			let b = this.bounds.get(r.pts);
			if (!b) {
				b = {
					left: Infinity,
					right: -Infinity,
					top: Infinity,
					bottom: -Infinity,
					offset: cablePhase(r.id),
				};
				for (const p of r.pts) {
					b.left = Math.min(b.left, p.x);
					b.right = Math.max(b.right, p.x);
					b.top = Math.min(b.top, p.y);
					b.bottom = Math.max(b.bottom, p.y);
				}
				this.bounds.set(r.pts, b);
			}
			if (
				b.left > v.left + v.width ||
				b.right < v.left ||
				b.top > v.top + v.height ||
				b.bottom < v.top
			)
				continue;
			const ingress = !!f.ingressId && r.id.startsWith(f.ingressId + '>');
			for (let dir = 0; dir < 2; dir++) {
				const count = visiblePacketCount((dir ? replies : sends) ?? 0, r.length, scale);
				if (!count) continue;
				const lane = this.lanes[this.activeLanes++];
				if (lane) {
					lane.route = r;
					lane.reply = !!dir;
					lane.count = count;
					lane.offset = b.offset;
					lane.ingress = ingress;
				} else {
					this.lanes.push({ route: r, reply: !!dir, count, offset: b.offset, ingress });
				}
				if (ingress) reserved += count;
				else desired += count;
			}
		}
		const budget = Math.max(
			24,
			Math.min(900, Math.floor((v.width * v.height * scale * scale) / 8500)),
		);
		if (desired + reserved <= budget) return;
		const ingressFraction = reserved ? Math.min(1, budget / reserved) : 1;
		const otherFraction = desired ? Math.max(0, budget - reserved) / desired : 0;
		let ingressRemainder = 0.5,
			otherRemainder = 0.5;
		for (let i = 0; i < this.activeLanes; i++) {
			const lane = this.lanes[i];
			const share = lane.ingress
				? ingressRemainder + lane.count * ingressFraction
				: otherRemainder + lane.count * otherFraction;
			lane.count = Math.floor(share);
			if (lane.ingress) ingressRemainder = share - lane.count;
			else otherRemainder = share - lane.count;
		}
	}
	paint(
		elapsedMs: number,
		scale: number,
		request: (x: number, y: number) => void,
		reply: (x: number, y: number) => void,
	) {
		for (let i = 0; i < this.activeLanes; i++) {
			const lane = this.lanes[i];
			visitPackets(
				lane.route.pts,
				lane.route.length,
				lane.count,
				elapsedMs / packetTravelMs(lane.route.length, scale) + lane.offset,
				lane.reply,
				scale,
				lane.reply ? reply : request,
			);
		}
	}
}

// At overview zoom a short bay cable spans only a few CSS pixels. Keep a trip readable
// there and keep long trunks moving when the player zooms into their middle.
export function packetTravelMs(length: number, scale: number) {
	return Math.max(560, Math.min(4400, length * scale * 12));
}

const stampSize = 13;

export function packetStamp(reply: boolean) {
	const stamp = document.createElement('canvas');
	stamp.width = stampSize;
	stamp.height = Math.round(stampSize * floorAspectRatio);
	const ctx = stamp.getContext('2d')!;
	const ink = '#102a31',
		color = reply ? '#69d6ff' : '#a2ff73';
	for (let y = 0; y < stamp.height; y++)
		for (let x = 0; x < stamp.width; x++) {
			const dx = x - (stamp.width - 1) / 2;
			const dy = (y - (stamp.height - 1) / 2) / floorAspectRatio;
			const r = dx * dx + dy * dy;
			if (r > 39) continue;
			ctx.fillStyle = r > 23 ? ink : color;
			if (r < 4) ctx.fillStyle = reply ? '#225773' : '#edffcd';
			ctx.fillRect(x, y, 1, 1);
		}
	return stamp;
}

export function packetDiameter(zoom: number) {
	// Add two screen pixels to a ten-unit world dot so it stays visible in the overview.
	return Math.round(10 + 2 / zoom);
}
