import type { Position } from './network';

// A machine occupies 96 world units. The remaining space carries cable rims and bay labels.
const across = 112,
	along = 128,
	columns = 18,
	margin = 16;
export interface BayLayout {
	origin: Position;
	columns: number;
	rows: number;
	width: number;
	height: number;
}

export function socketPosition(slot: number, bay: BayLayout) {
	return {
		x: ((slot % bay.columns) + 0.5) * across,
		y: (Math.floor(slot / bay.columns) + 0.5) * along,
	};
}

export function packBays(capacities: readonly (number | Pick<BayLayout, 'columns' | 'rows'>)[], existingBays = capacities.length) {
	const occupied: number[] = [];
	const bays: BayLayout[] = [],
		relays: Position[] = [];
	function reserve(w: number, h: number): Position {
		for (let row = 0; ; row++)
			for (let col = 0; col <= columns - w; col++) {
				const mask = ((1 << w) - 1) << col;
				let clear = true;
				for (let y = row; y < row + h; y++)
					if ((occupied[y] ?? 0) & mask) {
						clear = false;
						break;
					}
				if (!clear) continue;
				for (let y = row; y < row + h; y++) occupied[y] = (occupied[y] ?? 0) | mask;
				return { x: margin + col * across, y: row * along };
			}
	}
	function packSection(start: number, end: number) {
		for (let index = start; index < end; index++) {
			const capacity = capacities[index];
			let cols, depth;
			if (typeof capacity === 'number') {
				const rows = Math.max(1, Math.round(Math.sqrt(capacity / 1.65)));
				cols = Math.min(columns, Math.ceil(capacity / rows));
				depth = Math.ceil(capacity / cols);
			} else {
				cols = capacity.columns;
				depth = capacity.rows;
			}
			bays.push({
				origin: reserve(cols, depth),
				columns: cols,
				rows: depth,
				width: cols * across,
				height: depth * along,
			});
		}
		for (let i = start; i < end; i += 3) {
			const p = reserve(1, 1);
			relays.push({ x: p.x + across / 2, y: p.y + along / 2 });
		}
	}
	// Fill legacy relay sockets before placing new bays so saved anchors stay valid.
	packSection(0, existingBays);
	packSection(existingBays, capacities.length);
	return { bays, relays, width: columns * across + 2 * margin, height: occupied.length * along };
}
