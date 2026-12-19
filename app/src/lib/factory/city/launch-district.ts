import { fiberMount, tileSize } from '../topology';
import { addSite, install, wire, type Layout, type Role, type Unit } from './network';

/** Count physical buildings. Pods running on the hosts are separate capacity. */
export function launchDistrict(size: 60 | 100): Layout {
	const large = size === 100;
	const rows = large ? 9 : 5;
	const split = Math.floor(rows / 2);
	const middle = 5 + 6 * split;
	// Leave a central aisle for both load balancers and their shared event log.
	const lane = (i: number) => 5 + 6 * (i < split ? i : i + 1);
	const layout: Layout = { sites: [], units: [], cables: [], serial: 0 };
	const site = addSite(layout, { x: 0, y: 0 }, 'Launch district', 74 * tileSize, (rows * 6 + 16) * tileSize)!;
	// The default inter-site uplink has no peer on this one-platform floor.
	layout.units = layout.units.filter(unit => unit.role !== 'uplink');
	const place = (role: Role, x: number, y: number, i = 0, id = i ? role + '-' + (i + 1) : role): Unit => {
		const unit = install(layout, site, role, { x: x * tileSize, y: y * tileSize }, id);
		if (!unit) throw new Error('No space for ' + id);
		return unit;
	};
	const link = (from: Unit, to: Unit) => {
		const issue = wire(layout, from, to);
		if (issue) throw new Error(issue);
	};
	const fiber = place('fiber', 2, 6);
	Object.assign(fiber, fiberMount);
	const gateways = [place('gateway', 39, middle), place('gateway', 45, middle, 1)];
	const log = place('log', 33, middle);
	link(log, place('analytics', 27, middle));
	for (const gateway of gateways) {
		link(fiber, gateway);
		link(gateway, log);
	}

	// Each database owns different records. Each keeps an independent backup
	// and a replication target. Only the news replicas accept headline reads.
	const writers = ['writer', 'links', 'posts', 'locations'].map((id, i) => {
		const y = middle + 6 * (i - 1);
		const writer = place('writer', 57, y, i, id);
		const backup = place('backup', 69, y, i);
		link(writer, log);
		link(writer, backup);
		link(backup, writer);
		return writer;
	});
	const news: Unit[] = [];
	for (let i = 0; i < rows + 2; i++) {
		const reader = place('reader', 63, 5 + i * 6, i);
		const owner = writers[i - split + 1] ?? writers[0];
		link(owner, reader);
		if (owner === writers[0]) news.push(reader);
	}

	// The two server banks share local services. Either gateway can keep
	// serving all domains through its own bank when the other gateway fails.
	const media: Unit[] = [];
	for (let i = 0; i < rows; i++) {
		const y = lane(i);
		const cache = place('cache', 51, y, i);
		const index = place('index', 33, y, i);
		const chat = place('chat', 27, y, i);
		const store = place('object', 21, y, i);
		media.push(store);
		link(log, index);
		link(log, chat);
		for (const [bank, gateway] of gateways.entries()) {
			const app = place('app', 39 + bank * 6, y, i * 2 + bank);
			// One host is piloting direct feed reads. Returning readers may
			// land on a different version of the handler on their next visit.
			if (i === 2 && bank === 1) app.feedSource = 'posts';
			link(gateway, app);
			for (const db of writers) link(app, db);
			link(app, news[Math.floor(i * news.length / rows)]);
			link(app, cache);
			link(app, index);
			link(app, chat);
			link(app, store);
		}
	}

	// Each store accepts completed renders from the workers it dispatches to.
	for (let i = 0; i < (large ? 22 : 10); i++) {
		const store = media[i % rows];
		const worker = place('worker', 15 - 6 * Math.floor(i / rows), store.y / tileSize, i);
		link(store, worker);
		link(worker, store);
	}
	return layout;
}
