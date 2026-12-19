// A campaign pad names its job and, optionally, its product. This is the
// one place that turns a pad into a placeable type from the catalog; every
// fact about the building (footprint, art family, ports) then comes from
// the catalog entry.
import { buildings, type BuildingType } from '../../game/placeables/catalog';
import type { BuildingDef } from '../../game/placeables/defs';
import type { Machine, Pad } from './types';

/** Generic pads use the standard building for their job. */
const standard: Record<Machine, BuildingType> = {
	client: 'modem',
	cron: 'cron',
	cache: 'cache',
	app: 'app-server',
	queue: 'rabbitmq',
	worker: 'worker',
	store: 'store',
	replica: 'replica',
};

export function padType(pad: Pad): BuildingType {
	if (pad.volumeBay) return 'volume-bay';
	if (pad.templateDeck) return 'pod-template';
	return pad.equipment ?? standard[pad.kind];
}

export function padDef(pad: Pad): BuildingDef {
	return buildings[padType(pad)];
}
