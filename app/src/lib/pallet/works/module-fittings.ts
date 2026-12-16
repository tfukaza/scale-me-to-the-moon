import { leadMode, type Bay, type Platform } from './platform';
import type { chambers } from './platform-art';
import type { OrderCard } from './types';

// These describe actual hardware endpoints, not the number of packets made.
// A two-way Router selects an owner. A second reader contributes to one reply.
type Inlet = 'tray' | 'matches' | 'master' | 'saved' | 'workshops' | 'tagged' | 'stamps' | 'access';
type Outlet = 'peer' | 'reply' | 'primary' | 'secondary';
export interface Fittings {
	readonly inputs: readonly Inlet[];
	readonly outputs: readonly Outlet[];
	readonly loaded: number;
	readonly empty: number;
}
export function fittings(
	card: OrderCard,
	host: Platform,
	bay: Bay,
	tool: keyof typeof chambers,
	pins: readonly number[],
	receives: boolean,
): Fittings {
	const mode = leadMode(bay, pins[bay.patch]);
	const outputs: Outlet[] = mode === 'open' ? [] : [mode === 'peer' ? 'peer' : 'reply'];
	const common = { loaded: 0, empty: 0, outputs };
	if (tool === 'router')
		return {
			...common,
			inputs: ['tagged'],
			outputs: pins[host.secondary] ? ['primary', 'secondary'] : ['primary'],
		};
	if (tool === 'assemble')
		return {
			...common,
			inputs: receives ? ['tray', 'matches', 'master'] : ['tray', 'master'],
		};
	if (bay.module.input === 'access-cpu') {
		// Parallel tools have independent exits. A Clone in front can
		// also release a saved hit without visiting its downstream Filter.
		if (tool === 'clone')
			return { ...common, inputs: ['tray', 'saved'], outputs: mode === 'peer' ? ['peer', 'reply'] : ['reply'] };
		const policy = card.sockets.findIndex((s) => s.pad === bay.pad && s.accessPolicy);
		// Four open stops, alternate stops for membership, or closed.
		const mask = [0b1111, 0b1010, 0][pins[policy]] ?? 0;
		return {
			inputs: ['tray', 'access'],
			outputs: mode === 'peer' ? ['peer'] : ['reply'],
			loaded: mask,
			empty: mask,
		};
	}
	if (tool === 'clone') return { ...common, inputs: ['tray', 'saved'] };
	if (bay.module.input === 'stamp-cpu') {
		const [write, read] = card.sockets.flatMap((s, i) => (s.pad === bay.pad && s.symbols ? [pins[i]] : []));
		return {
			inputs: ['tray', 'stamps'],
			outputs: mode === 'peer' ? ['peer'] : ['primary'],
			loaded: write ?? 0,
			empty: read ?? 0,
		};
	}
	if (bay.module.input === 'read-cpu') {
		const slot = card.sockets.findIndex((s) => s.readSelection);
		const control = card.controls?.[slot];
		const mask = control?.kind === 'filter' ? control.masks[pins[slot]] : 0;
		return { ...common, inputs: ['tray', 'workshops'], empty: mask, loaded: mask };
	}
	return { ...common, inputs: ['tray', 'master'] };
}

// One native, interchangeable fitting on the near edge of each well.
// Stamps follow the current pallet. The reader keeps its workshop mask.
export function fittingPose(ports: Fittings, pose: number, loaded: boolean) {
	if (ports.inputs.includes('saved')) return 16 + pose;
	if (ports.inputs.includes('matches')) return 23 + pose;
	if (ports.inputs.includes('stamps') || ports.inputs.includes('workshops') || ports.inputs.includes('access'))
		return loaded ? ports.loaded : ports.empty;
	return -1;
}
