import { component, status } from './component';
import { shardRouting } from './shard-routing';
import { ClickLedger } from '../reporting';
import { ReportChannel, newChannel } from '../report-channel';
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
	() => (p) => {
		const r = shardRouting(p.age, p.cells, p.threads);
		return {
			ports: { rate: r.routeRate },
			phase:
				p.age < 0
					? undefined
					: r.offline
						? 'Peer thread limit exceeded'
						: r.warming
							? 'Rebuilding shard maps'
							: 'Fleet routing',
			status: {
				membership: status(
					r.peakThreads + ' threads needed / ' + r.limit + ' per host',
					!r.offline,
				),
				router: status(
					r.routeRate + ' events/s · ' + r.offline + ' cells offline',
					r.routeRate > 0,
				),
			},
		};
	},
);
export const eventDelivery = component(
	['arrivals', 'routeRate', 'workers', 'buffer'],
	['accepted', 'settled', 'pending', 'rejected'],
	{
		log: {
			name: 'Producer log',
			art: 'cache',
			idle: 'Buffers events that still need to be counted.',
		},
		consumers: { name: 'Consumers', art: 'app', idle: 'Settle accepted events.' },
	},
	() => {
		const ledger = new ClickLedger();
		return (p) => {
			const ch = new ReportChannel(
				newChannel(p.routeRate, 0),
				p.routeRate > 0,
				'Delivery route',
				'route',
			);
			const before = ledger.acknowledged;
			ledger.process(
				{ mode: p.buffer ? 'buffered' : 'inline', buffer: p.buffer },
				p.arrivals,
				p.workers,
				true,
				ch.online,
				1,
				!ch.online,
				{ channels: [ch], route: ch },
			);
			return {
				ports: {
					accepted: ledger.acknowledged - before,
					rejected: p.arrivals - (ledger.acknowledged - before),
					settled: ledger.lastCounted,
					pending: ledger.queue.length,
				},
				status: {
					log: status(ledger.queue.length + ' waiting / ' + p.buffer),
					consumers: status(ledger.lastCounted + ' counted this second'),
				},
			};
		};
	},
);
