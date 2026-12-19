import type { ScalePolicy } from './scale-run';
import type { Socket } from './types';

type Setting = keyof ScalePolicy;

/** A grip changes the edge it owns. Expanding a floor extends the
 * matching ceiling if needed. Pulling a ceiling in retracts the floor.
 * Host and application capacity are always independent. */
export function scaleSettings(sockets: readonly Socket[]) {
	const keys = ['warm', 'reserved', 'limit', 'base', 'max', 'zones'] as const;
	const choices = sockets.map(s => s.options.map(Number));
	const adjust = (i: number, requested: number, roundUp = false) => {
		const options = choices[i];
		if (roundUp) {
			const result = options.findIndex(v => v >= requested);
			return result < 0 ? options.length - 1 : result;
		}
		let at = options.length - 1;
		while (at > 0 && options[at] > requested) at--;
		return at;
	};
	function change(policy: ScalePolicy, which: number, pin: number) {
		const key = keys[which];
		const p = { ...policy, [key]: choices[which][pin] };
		if (key === 'limit') {
			p.warm = Math.min(p.limit, p.warm);
			p.reserved = Math.min(p.reserved, choices[1][adjust(1, p.limit - p.warm)]);
		} else if (key === 'warm' || key === 'reserved') {
			const total = choices[2][choices[2].length - 1];
			if (p.warm + p.reserved > total) return;
			p.limit = Math.max(p.limit, choices[2][adjust(2, p.warm + p.reserved, true)]);
		} else if (key === 'base') p.max = Math.max(p.max, p.base);
		else if (key === 'max') p.base = Math.min(p.base, p.max);
		return p;
	}
	function pins(p: ScalePolicy) {
		return keys.map((k, i) => choices[i].indexOf(p[k]));
	}
	return {
		key: (i: number): Setting => keys[i],
		pins, change, choices,
		snap(policy: ScalePolicy, which: number, count: number) {
			return adjust(which, which === 1 ? count - policy.warm : count, true);
		},
	};
}
