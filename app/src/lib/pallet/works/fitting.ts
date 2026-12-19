import type { Machine, Pad, Socket } from './types';

export interface Port<T> extends Socket {
	parts: readonly Partial<T>[];
}

export function mount<T>() {
	return function <K extends keyof T>(
		pad: number,
		key: K,
		title: string,
		help: string,
		choices: readonly (readonly [string, T[K]])[],
	): Port<T> {
		return {
			pad,
			title,
			help,
			dial:
				choices.length > 2 &&
				choices.every(
					([, value], i) => typeof value === 'number' && (i === 0 || Number(choices[i - 1][1]) < value),
				),
			options: choices.map(([label]) => label),
			parts: choices.map(([, value]) => {
				const part: Partial<T> = {};
				part[key] = value;
				return part;
			}),
		};
	};
}

export function positions(values: readonly number[], unit = ''): [string, number][] {
	return values.map((value) => [value + unit, value]);
}

export function fit<T extends object>(defaults: T, sockets: readonly Port<T>[], pins: readonly number[]): T {
	const settings = { ...defaults };
	if (pins.length !== sockets.length) throw new RangeError('Fit one pin per socket.');
	for (const [i, port] of sockets.entries()) {
		const part = port.parts[pins[i]];
		if (!part) throw new RangeError('Pin outside socket ' + i);
		Object.assign(settings, part);
	}
	return settings;
}

export function deck(...pads: [Machine, string, Pad['type']?][]): Pad[] {
	return pads.map(([kind, name, type]) => (type ? { kind, name, type } : { kind, name }));
}

export function socket<T>() {
	const part = mount<T>();
	return <K extends keyof T>(
		pad: number,
		key: K,
		title: string,
		help: string,
		...choices: [string, T[K]][]
	) => part(pad, key, title, help, choices);
}

export function wired<T extends Socket>(jack: number, part: T, construction?: Socket['construction']): T {
	return { ...part, jack, construction };
}
