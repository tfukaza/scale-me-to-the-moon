export const tierRise = 88;
const platformMount = { label: 60 };

export function coreLayout(
	w: number,
	unit: number,
	count: number,
	stacked: readonly number[],
	compact: boolean,
	aisles?: readonly (readonly number[])[],
) {
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	const label = Math.ceil(75 / unit);
	const apron = platformMount.label + label;
	const rise = (i: number) => (stacked.includes(i) ? tierRise : 0);
	// A declared order reads left to right: one column per aisle, a lone
	// pad between the two rows. Phones keep the tuned vertical stacks.
	if (aisles?.length && !compact && aisles.reduce((n, a) => n + a.length, 0) === count) {
		const top = 135;
		const base = top + 37 + label + 122 + Math.max(0, ...aisles.flat().map(rise));
		const positions: { x: number; y: number }[] = Array(count);
		aisles.forEach((pads, bay) => pads.forEach((pad, side) => {
			positions[pad] = pt(Math.max(90, w * (bay + 0.5) / aisles.length), pads.length === 1 ? (top + base) / 2 : side ? base : top);
		}));
		return { h: base + apron, positions };
	}
	if (count === 5 && !compact && w >= 790) {
		const base = 136 + 37 + label + 122 + Math.max(rise(1), rise(3), rise(4));
		return {
			h: base + apron,
			positions: [
				pt(Math.max(90, w * 0.115), 135),
				pt(Math.max(129, w * 0.16), base),
				pt(w * 0.82, 135),
				pt(w * 0.5, base),
				pt(Math.min(w - 129, w * 0.84), base),
			],
		};
	}
	if (!compact && count < 5 && w >= 690) {
		const y = 218 + Math.floor(rise(1) / 2);
		const h = Math.max(y + apron, count === 4 ? Math.max(440, 145 + 37 + label + 139 + 37 + label) : 360);
		return {
			h,
			positions: [
				pt(w * 0.15, 198),
				pt(w * 0.49, y),
				pt(w * 0.84, 145),
				...(count === 4 ? [pt(w * 0.84, h - 37 - label)] : []),
			],
		};
	}
	const margin = Math.max(79, Math.floor(w * 0.21));
	let y = 151 + 37 + label + 120 + rise(1);
	const positions = [pt(margin, 142), pt(w * 0.5, y), pt(w - margin, 149)];
	for (let i = 3; i < count; i++) {
		y += apron + (count === 5 ? 125 + rise(i) : 139);
		positions.push(pt(w * 0.5, y));
	}
	return { positions, h: y + apron };
}

// Keep the lowest stamp clear of the enlarged touch targets on small grids.
export const stampClearance = (unit: number) => Math.max(110, Math.ceil(64 / unit));

/** A Node.js grid is wider than a tower. Reserve its entire footprint
 * including the controls on the apron, in the floor's native grid. */
export function platformLayout(
	w: number,
	unit: number,
	compact: boolean,
	count: number,
	room?: number,
	stamps = false,
	stacked: readonly number[] = [],
	banks = true,
) {
	const firstRise = stacked.includes(2) ? tierRise : 0;
	const secondRise = stacked.includes(3) ? tierRise : 0;
	const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y) });
	const apron = platformMount.label + Math.ceil((count === 3 ? 74 : 56) / unit);
	if (count === 6) {
		// The crew filters live on the two aprons. Leave a clear aisle between
		// those controls and the roofs below them, even at phone densities.
		if (compact) {
			const inset = Math.max(141, Math.ceil(76 / unit));
			const narrow = w < 278 + inset;
			const hub = pt(narrow ? w / 2 : w - inset, narrow ? 324 : 116);
			const inlet = pt(narrow ? w / 2 : 79, 133);
			const margin = Math.max(w * 0.235, Math.ceil(78 / unit));
			// A single cable button or access switch leaves a shorter apron
			// than the two crew banks. Keep the last row clear of the dock
			// even while the paused receipt is open on a portrait phone.
			const apronHeight = Math.ceil((banks ? 96 : 76) / unit);
			const mid = hub.y + platformMount.label + apronHeight + 102;
			const last = mid + 37 + apronHeight + 104;
			return {
				h: last + 37 + Math.ceil(78 / unit),
				positions: [inlet, hub, pt(margin, mid), pt(margin, last), pt(w - margin, last), pt(w - margin, mid)],
			};
		}
		const h = Math.max(303 + Math.ceil(190 / unit), Math.min(555, Math.floor((room ?? 555) / unit)));
		const y = h - 37 - Math.ceil(100 / unit);
		return {
			h,
			positions: [
				pt(w * 0.13, 149),
				pt(w * 0.43, 122),
				pt(w * 0.16, y),
				pt(w * 0.575, y + 34),
				pt(w * 0.84, y),
				pt(w * 0.72, 111),
			],
		};
	}
	if (compact) {
		const margin = Math.max(76, w * 0.24);
		const y = Math.max(336, 292 + Math.ceil((count === 3 ? 78 : 38) / unit));

		const top = [pt(margin, 145), pt(w - margin, 143)];
		if (count === 3)
			return {
				h: y + apron,
				positions: [top[0], pt(w / 2, y), top[1]],
			};
		const hubMargin = stamps ? Math.max(140, Math.min(w - 283, Math.ceil(137 / unit))) : 140;
		const narrow = w < 280 + hubMargin;
		// In portrait the fibers run down both sides. Mount the two stamp
		// rails above the Filter so that neither return path runs behind them.
		const overhead = stamps ? Math.ceil(91 / unit) + stampClearance(unit) - 110 : 0;
		const hub = narrow ? pt(w / 2, 340 + overhead) : pt(w - hubMargin, stamps ? 114 + overhead : 147);
		const inlet = pt(narrow ? w / 2 : 80, narrow ? 129 : Math.max(122, hub.y + (stamps ? 15 : -8)));
		if (stamps) {
			const stores = hub.y + 205 + Math.ceil(28 / unit);
			return {
				h: stores + 37 + Math.ceil(44 / unit),
				positions: [inlet, hub, pt(margin, stores), pt(w - margin, stores)],
			};
		}
		const first = hub.y + 122 + apron + firstRise;
		const last = first + 116 + apron + secondRise;
		return {
			h: last + apron,
			positions: [inlet, hub, pt(w / 2, first), pt(w / 2, last)],
		};
	}
	if (count === 3) {
		const h = Math.max(180 + apron, Math.min(368, Math.floor((room ?? 1000) / unit)));
		return { h, positions: [pt(w * 0.2, h * 0.54), pt(w * 0.5, h - apron), pt(w * 0.85, h * 0.45)] };
	}
	// A wide lab can keep both complete towers and their controls above the
	// parts rack. Leave enough room for a second floor before it is rented.
	if (!stamps && w >= 1010) {
		const z = 302;
		// Each tier switch extends 114.5 CSS pixels right of the host.
		// Leave room for its focus ring, including beside the next deck.
		const apronRight = Math.ceil(118 / unit);
		const b = Math.min(w * 0.858, w - apronRight);
		const a = Math.min(w * 0.607, b - Math.max(260, 128 + apronRight));
		return {
			h: z + apron,
			positions: [pt(w * 0.1, 175), pt(w * 0.335, 255), pt(a, 213), pt(b, z)],
		};
	}
	const z = 123 + 115 + apron + firstRise + secondRise;
	const x = Math.min(w * 0.77, w - Math.max(142, Math.ceil(135 / unit)));
	return {
		h: z + apron,
		positions: [
			pt(w * 0.135, z * 0.6),
			pt(w * 0.425, z * (stamps ? 0.55 : 0.72)),
			pt(x, stamps ? 156 : 123 + firstRise),
			pt(x, z),
		],
	};
}
