import { cableJackFacing, cableSections, focusedCableSheet, jacketSheet, type JackFacing } from './ethernet-jack';
import { cableJacket } from './cable-colors';
import { raisedCable } from './floor-cable';
import type { FloorRoute } from './floor-renderer';
import type { Point } from '../game/polyline';

export interface Lead {
	route: FloorRoute;
	parts: ReturnType<typeof cableSections>;
	count: number;
	closing: boolean;
	manual: boolean;
	at: number;
	seen: number;
}

export interface LeadJack {
	readonly lead: Lead;
	readonly point: Point;
	readonly facing: JackFacing;
	readonly end: boolean;
	readonly owner: string;
}

export function seatedJack({ lead, end }: LeadJack) {
	return lead.count > 0 && (!end || lead.count === lead.parts.length);
}

function parts(r: FloorRoute) {
	return cableSections(raisedCable(r.pts).mounts, r.fabric ? 'fabric' : 'fiber');
}
function duration(lead: Lead) {
	return Math.min(440, 135 + 19 * lead.parts.length);
}

export function paintLead(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, lead: Lead, focused = false) {
	const { route } = lead;
	const jacket = focused ? focusedCableSheet(sheet, route.down || !!route.mismatch)
		: route.fabric ? sheet : jacketSheet(sheet, cableJacket(route));
	for (let i = 0; i < lead.count; i++) {
		const { sx, sy, w, h, x, y } = lead.parts[i];
		ctx.drawImage(jacket, sx, sy, w, h, x, y, w, h);
	}
}

// Keep cut cables only through retraction. Manual edits run on presentation
// time even when paused, automatic provisioning follows the floor clock.
export class LinkMotion {
	readonly leads = new Map<string, Lead>();
	readonly frontJacks = new Map<string, LeadJack[]>();
	readonly rearJacks: LeadJack[] = [];
	moving = false;
	// Swap buffers only when membership changes. TrafficPlayback caches
	// its route lookup by array identity.
	connected: FloorRoute[] = [];
	private spare: FloorRoute[] = [];
	private previous?: readonly FloorRoute[];
	private generation = 0;

	update(routes: readonly FloorRoute[], now: number, clock: number, still: boolean, manual: boolean) {
		const time = manual ? now : clock;
		let dirty = false;
		let changedJacks = false;
		let refresh = routes !== this.previous;
		if (routes !== this.previous || still) {
			this.generation++;
			for (const route of routes) {
				const old = this.leads.get(route.id);
				if (!old) {
					const sections = parts(route);
					const complete = !this.previous || still;
					this.leads.set(route.id, {
						route, parts: sections, at: complete ? -Infinity : time,
						count: complete ? sections.length : 0, seen: this.generation, manual, closing: false,
					});
					dirty = true;
					changedJacks = true;
					continue;
				}
				if (old.closing) this.reverse(old, time, manual);
				const prior = old.route;
				const path = prior.pts;
				if (prior.fabric !== route.fabric || path !== route.pts && (path.length !== route.pts.length ||
					path.some((p, i) => p.x !== route.pts[i].x || p.y !== route.pts[i].y))) {
					old.parts = parts(route);
					dirty = true;
					changedJacks = true;
				}
				changedJacks ||= prior.yardStart !== route.yardStart || prior.yardEnd !== route.yardEnd ||
					prior.walls?.[0] !== route.walls?.[0] || prior.walls?.[1] !== route.walls?.[1];
				dirty ||= prior.down !== route.down || prior.jacket !== route.jacket || prior.mismatch !== route.mismatch;
				old.route = route;
				old.seen = this.generation;
			}
			for (const lead of this.leads.values()) {
				if (lead.seen !== this.generation && !lead.closing) this.reverse(lead, time, manual);
			}
			this.previous = routes;
		}
		this.moving = false;
		for (const [id, lead] of this.leads) {
			const t = still ? 1 : Math.min(1, Math.max(0, ((lead.manual ? now : clock) - lead.at) / duration(lead)));
			const count = Math.round(lead.parts.length * (lead.closing ? 1 - t : t));
			if (lead.closing && !count) {
				this.leads.delete(id);
				dirty = true;
				changedJacks = true;
				continue;
			}
			if (t === 1) lead.at = -Infinity;
			else this.moving ||= lead.manual || !manual;
			refresh ||= count === lead.parts.length && count !== lead.count;
			dirty ||= count !== lead.count;
			lead.count = count;
		}
		if (refresh) {
			this.spare.length = 0;
			for (const route of routes) {
				const lead = this.leads.get(route.id)!;
				if (lead.count === lead.parts.length) this.spare.push(route);
			}
			const prior = this.connected;
			this.connected = this.spare;
			this.spare = prior;
		}
		if (changedJacks) this.indexJacks();
		return dirty;
	}
	private indexJacks() {
		this.frontJacks.clear();
		this.rearJacks.length = 0;
		for (const lead of this.leads.values()) {
			const { route } = lead;
			if (route.fabric) continue;
			const { mounts } = raisedCable(route.pts);
			if (mounts.length < 2) continue;
			const owners = route.id.split('>');
			for (let i = 0; i < 2; i++) {
				if (i ? route.yardEnd : route.yardStart) continue;
				const end = !!i;
				const facing = route.walls?.[i] ?? cableJackFacing(mounts, end);
				const owner = owners[i];
				const jack = { lead, facing, end, owner, point: mounts[end ? mounts.length - 1 : 0] };
				if (facing === 'top' || facing === 'left') this.rearJacks.push(jack);
				else {
					let attached = this.frontJacks.get(owner);
					if (!attached) this.frontJacks.set(owner, attached = []);
					attached.push(jack);
				}
			}
		}
	}
	private reverse(lead: Lead, time: number, manual: boolean) {
		lead.closing = !lead.closing;
		lead.manual = manual;
		const fraction = lead.count / Math.max(1, lead.parts.length);
		lead.at = time - duration(lead) * (lead.closing ? 1 - fraction : fraction);
	}
}
