import type { Kind, Machine } from '../service/topology';
import type { Station } from '../engine/station';
import { AppStation } from './app';
import { CacheStation } from './cache';
import { DatabaseStation } from './database';
import { PostgresStation } from './postgres';
import { Forwarder } from './forwarder';
import { ObjectStation } from './object';
import { BrokerStation } from './broker';
import { EncoderStation } from './encoder';
import { EdgeStation } from './edge';
import { OlapStation, StreamStation } from './stream';
import { DataRouterStation, PoolerStation } from './pooler';
import { TriggerStation } from './trigger';
import { CronStation } from './cron';

const forwarder = new Forwarder();
const postgres = new PostgresStation();

/** The station for each kind of machine the web floor installs. Stations hold no state, so one serves them all. */
const stations: Record<Kind, Station> = {
	client: forwarder,
	router: forwarder,
	balance: forwarder,
	app: new AppStation(),
	cache: new CacheStation(),
	pooler: new PoolerStation(),
	primary: new DatabaseStation(),
	// Counters and reports take no web requests: nothing routes one to them.
	counter: forwarder,
	report: forwarder,
	object: new ObjectStation(),
	broker: new BrokerStation(),
	encoder: new EncoderStation(),
	edge: new EdgeStation(),
	stream: new StreamStation(),
	olap: new OlapStation(),
	trigger: new TriggerStation(),
	datarouter: new DataRouterStation(),
	cron: new CronStation(),
};

export function webStation(node: Machine): Station {
	return node.postgres ? postgres : stations[node.kind];
}
