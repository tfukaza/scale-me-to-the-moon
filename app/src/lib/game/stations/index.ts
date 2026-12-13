import type { Kind, Machine } from '../../factory/topology';
import type { Station } from '../engine/station';
import { AppStation } from './app';
import { CacheStation } from './cache';
import { DatabaseStation } from './database';
import { Forwarder } from './forwarder';
import { PoolerStation } from './pooler';

const forwarder = new Forwarder();
const database = new DatabaseStation();

/** The station for each kind of machine the web floor installs. Stations hold no state, so one serves them all. */
const stations: Record<Kind, Station> = {
	client: forwarder,
	router: forwarder,
	balance: forwarder,
	app: new AppStation(),
	cache: new CacheStation(),
	pooler: new PoolerStation(),
	primary: database,
	replica: database,
	// Counters and reports take no web requests: nothing routes one to them.
	counter: forwarder,
	report: forwarder,
};

export function webStation(node: Machine): Station {
	return stations[node.kind];
}
