import { allocationRank, type ScalePolicy } from './scale-run';
import { scaleHost, type ScaleHostPhase } from './scale-host';
import { activityWindow, type ScaleFrame, type ScaleHost } from './scale-trace';
import { registration } from './registration';
import { atOffset, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';

export type YardAim = { host?: number; policy?: ScalePolicy; key?: keyof ScalePolicy };

function appearance(h: ScaleHost): ScaleHostPhase {
	if (h.phase === 'off') return 'disabled';
	if (h.phase === 'idle') return 'empty';
	if (h.phase !== 'ready') return h.phase;
	if (h.pod === 'starting') return 'warming';
	if (h.pod === 'failed') return 'offline';
	if (h.pod === 'none') return 'warm';
	if (h.missed) return 'overload';
	return h.sent || h.served ? 'busy' : 'ready';
}

function progress(start: number, until: number | undefined, now: number) {
	return until && until > start ? (now - start) / (until - start) : 0;
}

// The four bays share the same hardware, including on narrow displays.
// At minimum pitch stagger them down the deck, preserving each socket.
export function scaleYard(camera: WorkshopCamera, base: Foundation, width: number) {
	const thin = width < 448;
	const center = camera.pixel(base);
	const banks = Array.from({ length: 4 }, (_, block) => {
		const rear = (block - 1.5) * 3;
		const side = block % 2 ? 1 : -1;
		const at = thin ? atOffset(base, rear + side, rear - side, 0) :
			atOffset(base, block % 2 ? 2.5 : -2.5, block >= 2 ? 2.5 : -2.5, 0);
		return { at, ...camera.pixel(at) };
	});
	const hosts = camera.sprites(Array.from({ length: 64 }, (_, id) => ({
		id, at: atOffset(banks[id >> 4].at, id % 4 - 1.5, (id >> 2) % 4 - 1.5, 0),
		footprint: { width: 1, depth: 1, height: 26 },
	})));
	const radius = thin ? 144 : 216;
	const rise = thin ? 182 : 126;
	const left = center.x - radius, top = center.y - rise - 26;
	const unit = camera.unit;
	return {
		banks, center, rise,
		box: { x: left * unit, y: top * unit, w: radius * 2 * unit, h: (rise * 2 + 26) * unit },
		// Small tolerances around the outer rail keep a sweep continuous.
		pick(x: number, y: number) {
			x = left + x / unit;
			y = top + y / unit;
			let best = 34, index = -1;
			for (const { part, foot } of hosts) {
				const d = Math.abs(x - foot.x) + Math.abs(y - foot.y + 8) * 24 / 14;
				if (d <= best) { best = d; index = part.id; }
			}
			return index;
		},
		draw(c: CanvasRenderingContext2D, img: HTMLImageElement, frame: ScaleFrame,
			now: number, reduced: boolean, aim?: YardAim) {
			for (const { part: { id }, foot: { x, y } } of hosts) {
				const h = activityWindow(frame, id).hosts[id];
				let phase = appearance(h);
				let reserved = h.reserved;
				const f = phase === 'starting' ? progress(h.since, h.until, now) :
					phase === 'warming' ? progress(h.podSince, h.podUntil, now) :
					((now - h.podSince) / 920 + id / 9) % 1;
				const p = aim?.policy;
				if (p) {
					const rank = allocationRank(id, p.zones);
					reserved = rank >= p.warm && rank < p.warm + p.reserved;
					phase = rank >= p.limit ? 'disabled' : rank < p.warm ? 'warm' : 'empty';
					if ((aim.key === 'base' || aim.key === 'max') && rank < p[aim.key])
						phase = rank < p.limit ? 'ready' : 'unavailable';
				}
				scaleHost(c, img, x, y, phase, reserved, f, reduced);
				if (aim?.host === id) registration(c, x, y - 5, 23, 'selected');
			}
		},
	};
}
