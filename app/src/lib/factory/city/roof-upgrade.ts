import { defaultRoof } from '../../game/resources/node-program';
import { needsRoofUpgrade, upgradePrograms } from '../../game/resources/roof-upgrade';
import { tileSize } from '../topology';
import { freeSiteSlot, type Layout, type Unit } from './network';
import { upgradeEndpoints } from './endpoint-upgrade';

export function upgradeCityRoof(layout: Layout, host: Unit) {
	const site = layout.sites.find(s => s.id === host.site);
	const current = host.roofSize ?? defaultRoof;
	if (!site || !host.programs || !Object.values(host.programs).some(grid => needsRoofUpgrade(grid, current.width))) {
		if (host.roofRepairs) delete host.roofRepairs;
		return false;
	}
	const seat = (size: typeof current) => freeSiteSlot(layout, site, host.role, {
		x: host.x + (size.width - current.width) * tileSize / 2,
		y: host.y + (size.height - current.height) * tileSize / 2,
	}, host, size);
	const migrated = upgradePrograms(host.programs, current, size => !!seat(size));
	const position = seat(migrated.size);
	if (position && (migrated.size.width !== current.width || migrated.size.height !== current.height)) {
		const shift = { x: position.x - host.x, y: position.y - host.y };
		for (const cable of layout.cables) {
			const port = cable.rims?.[host.id];
			if (!port) continue;
			const offset = port.offset - (port.side === 'left' || port.side === 'right' ? shift.y : shift.x);
			cable.rims = { ...cable.rims, [host.id]: { ...port, offset } };
		}
		Object.assign(host, position);
		host.roofSize = migrated.size;
	}
	host.programs = migrated.programs;
	host.roofRepairs = migrated.blocked.length ? migrated.blocked : undefined;
	return true;
}

export function upgradeCityRoofs(layout: Layout) {
	// Only installed circuits can reserve more physical room on the roof.
	upgradeEndpoints(layout);
	for (const unit of layout.units) if (unit.role === 'app') upgradeCityRoof(layout, unit);
}
