/**
 * `SimEdgePortAdapter` — framework `Adapter` subclass for a top-level
 * sim-graph edge endpoint.
 *
 * The sim layer doesn't model ports as objects: each edge's `from`/`to`
 * port comes from a derived `Map<string, PortInfo>` that's recomputed
 * whenever a node moves. Rather than wrapping that with a resolver
 * callback, this subclass IS the adapter: links connect to it, and its
 * `worldPos()` / `resolveDirectionFor()` overrides pull live PortInfo
 * out of the renderer's cache so positions track node drag without any
 * extra plumbing.
 *
 * Direction is resolved per partner from the cached side. The default
 * `'auto'` direction on `Adapter` would also work — both choose the
 * same cardinal — but going through `PortInfo.side` is one fewer
 * derivation to debug if a port is mid-drag and not yet committed.
 */

import { Adapter, type CardinalDirection } from '../framework/adapter';
import type { PortInfo } from '../../game/grid';

export class SimEdgePortAdapter extends Adapter {
	constructor(private readonly getInfo: () => PortInfo | undefined) {
		super({ direction: 'auto' });
	}

	override worldPos(): { x: number; y: number } | null {
		const info = this.getInfo();
		return info ? { x: info.x, y: info.y } : null;
	}

	override resolveDirectionFor(_partnerWorld: { x: number; y: number }): CardinalDirection {
		const info = this.getInfo();
		if (!info) return 'right';
		switch (info.side) {
			case 'left':   return 'left';
			case 'right':  return 'right';
			case 'top':    return 'up';
			case 'bottom': return 'down';
		}
	}
}
