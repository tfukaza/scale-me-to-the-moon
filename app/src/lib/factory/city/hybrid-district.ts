import { tileSize } from '../topology';
import { launchDistrict } from './launch-district';
import { addSite, install, wire, type Layout, type Site } from './network';
import type { Operation } from './operations';

const localOperations: readonly Operation[] = [
	'publish', 'read', 'checkout', 'shorten', 'redirect', 'message', 'feed',
	'search', 'location', 'nearby', 'crawl', 'subscribe', 'upload', 'price-edit', 'member-preview',
];

/** Move part of both application pools off site. Keep each host's existing
 * service cables. The network also requires a trunk for every remote call. */
export function hybridDistrict(size: 60 | 100): Layout {
	const layout = launchDistrict(size);
	const home = layout.sites[0];
	home.hosting = 'owned';
	const cloud: Site = addSite(
		layout, { x: 27 * tileSize, y: home.height + 3 * tileSize }, 'Cloud region', 40 * tileSize, 12 * tileSize,
	)!;
	cloud.hosting = 'cloud';
	const uplink = install(layout, home, 'uplink',
		{ x: 29 * tileSize, y: home.height - 3 * tileSize }, home.id + '-port')!;
	const peer = layout.units.find(n => n.site === cloud.id && n.role === 'uplink')!;
	const issue = wire(layout, uplink, peer);
	if (issue) throw new Error(issue);

	// One host per gateway keeps the full API if the WAN goes dark. The
	// smaller district has a second slot in each of these two machines.
	const apps = layout.units.filter(n => n.role === 'app');
	if (size === 60) for (const host of apps.slice(0, 2)) host.level = 2;
	for (const host of apps.slice(2)) host.operations = [...localOperations];

	// Rent capacity for the screening rush. Alternating between banks keeps
	// a local app connected to each row's cache, replica and object store.
	const hosts = apps.slice(size === 60 ? 2 : 4).filter((_, i) => i % 3 === 0);
	for (const [i, host] of hosts.entries()) {
		host.operations = ['play', 'upload', 'feed', 'subscribe'];
		host.site = cloud.id;
		host.x = (8 + 6 * i) * tileSize;
		host.y = 4 * tileSize;
	}
	return layout;
}
