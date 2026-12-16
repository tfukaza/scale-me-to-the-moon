import vents from './machine-vents.json';
import type { FloorNode } from './floor-renderer';
import { elapsedFrames } from '../ui/animation-frames';
import { workHold } from './machine-cycle';

export const exhaustSheet = '/machines/overload.png';
export const foundationSheet = '/machines/foundation.png';
export const moduleSheet = '/machines/stack/motion/sqlite.png';
export const readModuleSheet = '/machines/stack/motion/sqlite-read.png';
export const mountRise = 16;
export type Pressure = 'strained' | 'overloaded' | 'critical';

// Visible states already reported by the floor. Do not estimate congestion
// from animation speed or a high rate of successful requests.
export function warning(status: string): Pressure | undefined {
	if (status === 'Queued') return 'strained';
	if (status === 'Throttled') return 'overloaded';
	if (status === 'Saturated' || status === 'Refusing connections') return 'critical';
}

const sockets: Record<string, readonly number[]> = vents;
export function ventPath(n: FloorNode) {
	return sockets[n.sprite.model];
}

const steam = { row: 0, period: 1370 };
const smoke = { row: 1, period: 395 };
const plume = { row: 2, period: 250 };

// A machine has at most four live billows and a flame. Once released,
// a puff rises from its emission point, independently of the shaking cover.
export class Exhaust {
	readonly stamps = Array.from({ length: 5 }, () => ({ x: 0, y: 0, cell: -1, born: -Infinity }));
	private last = -Infinity;
	private next = -Infinity;
	private pressure?: Pressure;

	update(node: FloorNode, frame: number, x: number, y: number, time: number, still: boolean) {
		const pressure = node.pressure ?? (node.smoking ? 'overloaded' : undefined);
		const fx = pressure === 'critical' ? plume : pressure === 'strained' ? steam : smoke;
		const path = ventPath(node);
		const vx = x + path[frame * 2],
			vy = y + path[frame * 2 + 1];
		const flame = this.stamps[4];
		if (still || time < this.last) {
			for (const p of this.stamps) {
				p.cell = -1;
				p.born = -Infinity;
			}
			this.next = -Infinity;
		}
		this.last = time;
		if (this.pressure !== pressure) this.next = -Infinity;
		this.pressure = pressure;
		if (pressure && time >= this.next) {
			let p = this.stamps[0];
			for (let i = 1; i < 4; i++) if (this.stamps[i].born < p.born) p = this.stamps[i];
			p.born = time;
			p.cell = 8 * fx.row;
			p.x = vx;
			p.y = vy;
			this.next = still ? -Infinity : time + fx.period;
		}
		for (let i = 0; i < 4; i++) {
			const p = this.stamps[i];
			if (p.cell < 0) continue;
			const pose = Math.floor(elapsedFrames(time - p.born) / workHold);
			p.cell = pose >= 8 ? -1 : (p.cell & ~7) + (still ? 3 : pose);
		}
		flame.cell =
			pressure === 'critical' && (still || time % 1210 < 880)
				? 24 + (still ? 0 : Math.floor(elapsedFrames(time) / workHold) % 8)
				: -1;
		flame.x = vx;
		flame.y = vy;
	}
}
