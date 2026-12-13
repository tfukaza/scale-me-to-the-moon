import { component, status } from './component';
import { Crew, buffer } from './held-work';
import { shardRouting } from './shard-routing';
import { maxQueueWaitMs } from '../sandbox-network';

/** The front-end fleet's schedule: how many events a second it can route while it learns its new peers. */
export const shardRouter = component(
	['age', 'cells', 'threads'],
	['rate'],
	{
		membership: {
			name: 'Peer membership',
			art: 'balance',
			idle: 'Front ends discover the members of their cell.',
		},
		router: {
			name: 'Shard router',
			art: 'router',
			idle: 'Maps incoming events to back-end shards.',
		},
	},
	(_seed, host) => {
		let age = -1, r = shardRouting(-1, 1, 0);
		return {
			open() {
				age = host.read('age');
				r = shardRouting(Math.floor(age), host.read('cells'), host.read('threads'));
			},
			level: () => r.routeRate,
			phase: () => age < 0
				? undefined
				: r.offline
					? 'Peer thread limit exceeded'
					: r.warming
						? 'Rebuilding shard maps'
						: 'Fleet routing',
			status: () => ({
				membership: status(r.peakThreads + ' threads needed / ' + r.limit + ' per host', !r.offline),
				router: status(r.routeRate + ' events/s · ' + r.offline + ' cells offline', r.routeRate > 0),
			}),
		};
	},
);
/** The producers' log: an event waits here until a consumer has counted it. Without a log, an event waits only as long as a request may. */
export const producerLog = component(
	['arrivals', 'buffer'],
	['settled', 'accepted', 'pending', 'rejected'],
	{
		log: {
			name: 'Producer log',
			art: 'cache',
			idle: 'Buffers events that still need to be counted.',
		},
	},
	(_seed, host) => {
		const log = buffer(host, 'event', maxQueueWaitMs);
		return {
			held: log.held,
			arrive: log.arrive,
			taken: log.taken,
			wake: log.wake,
			done: log.done,
			level: port => port === 'pending' ? log.held.depth : undefined,
			status: () => ({ log: status(log.held.depth + ' waiting / ' + host.read('buffer')) }),
			close: log.close,
		};
	},
	{ stream: ['arrivals', 'settled'] },
);
/**
 * The consumers that count events. Each counts one at a time, `workerRate` a second, and an event can be handed
 * to one only as fast as the fleet routes: `routeRate` a second, none while it is zero.
 */
export const consumers = component(
	['work', 'workers', 'workerRate', 'routeRate'],
	[],
	{ consumers: { name: 'Consumers', art: 'app', idle: 'Settle accepted events.' } },
	(_seed, host) => {
		let crew: Crew | undefined;
		let rate = 0, nextRoute = 0, counted = 0;
		const run = (at: number) => {
			rate = host.read('routeRate');
			crew ??= new Crew(host, [host.source('work')], host.read('workers'), {
				cycleMs: () => 1000 / host.read('workerRate'),
				ready: now => rate > 0 && now >= nextRoute,
				started: now => { nextRoute = now + 1000 / rate; },
				finished: () => { counted++; },
			});
			crew.run(at);
			// A consumer is free and an event waits, but the fleet has no route for it yet.
			if (rate > 0 && nextRoute > at && crew.idle && host.source('work').depth) crew.wakeAt(nextRoute);
		};
		return {
			// The fleet's rate changes with the second.
			open() { run(host.now); },
			work: run,
			wake: run,
			status: () => ({ consumers: status(counted + ' counted this second') }),
			close() { counted = 0; },
		};
	},
	{ takes: ['work'] },
);
