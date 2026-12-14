import { fitting } from './cargo';
import type { Tray } from './yard';

export type Mount = (t: Tray, x: number, y: number, small?: boolean) => void;

// Native art positions exist only for this frame. Keep the hit test and the
// fittings on the very same mounts as the physical pallet or dispatch slip.
export class Tracking {
	private selected?: Tray;
	private readonly spots;
	private readonly byId = new Map<number, Tray>();
	private readonly slots = new Map<Tray, number>();
	constructor(
		private readonly pen: CanvasRenderingContext2D,
		private readonly trays: readonly Tray[],
	) {
		this.spots = trays.map((t, index) => {
			this.byId.set(t.id, t);
			this.slots.set(t, index);
			return { x: 0, y: 0, visible: false, small: false };
		});
	}
	begin(index: number) {
		this.selected = this.trays[index];
		for (const spot of this.spots) spot.visible = false;
	}
	readonly mount: Mount = (t, x, y, small = false) => {
		const target = this.spots[this.slots.get(t)!];
		target.x = x;
		target.y = y;
		target.small = small;
		target.visible = true;
		if (t.order.editor) fitting(this.pen, x, y, small, true);
		if (t === this.selected) fitting(this.pen, x, y, small, false);
	};
	readonly queue = (id: number, x: number, y: number) => {
		const t = this.byId.get(id);
		if (t) this.mount(t, Math.round(x), Math.round(y) + 5, true);
	};
	hit(x: number, y: number) {
		let best = Infinity,
			ix = -1;
		for (let i = 0; i < this.spots.length; i++) {
			const s = this.spots[i];
			if (!s.visible) continue;
			const distance = Math.hypot(x - s.x, y - s.y + (s.small ? 7 : 12));
			if (distance < best && distance <= (s.small ? 13 : 19)) {
				best = distance;
				ix = i;
			}
		}
		return ix;
	}
}
