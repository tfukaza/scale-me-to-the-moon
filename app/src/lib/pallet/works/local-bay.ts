import type { OrderCard, Socket } from './types';

export interface LocalBay extends NonNullable<Socket['local']> {
	readonly slot: number;
	readonly installed: boolean;
	readonly cable?: number;
}

export function attachment<T extends Socket>(
	socket: T, host: number, machine: LocalBay['machine'], value: 0 | 1 = 1, handoff?: LocalBay['handoff'],
): T {
	return { ...socket, local: { host, machine, value, handoff } };
}

// A second host runs the same code but owns a different file and CPU.
// The socket stays on its original pad so existing saves keep their meaning.
export function localBays(card: OrderCard, pins: readonly number[]) {
	return card.pads.map(({ settingsFrom, routesFrom }, pad): LocalBay | undefined => {
		const slot = card.sockets.findIndex((s) => s.local?.host === (routesFrom ?? settingsFrom ?? pad));
		const socket = card.sockets[slot];
		if (!socket?.local) return;
		return {
			...socket.local, host: routesFrom === undefined ? socket.local.host : pad, slot, installed: pins[slot] === socket.local.value,
			cable: socket.jack === undefined ? undefined : socket.pad,
		};
	});
}
