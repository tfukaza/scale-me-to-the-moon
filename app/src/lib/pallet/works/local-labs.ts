import { piece } from '../../game/resources/order';
import { deck, wired } from './fitting';
import { attachment } from './local-bay';
import { fit, type LineCard, type Work } from './line-core';

// Both arrangements pay the same service time per part. Only the
// application sees foreground requests. The worker quote is per slot.
export function workerLabs(cards: readonly LineCard[], machine: 'blender' | 'celery'): [LineCard, LineCard][] {
	const quiet = workerLab(cards[0], machine, false);
	const burst = workerLab(cards[1], machine, true);
	return [[cards[0], quiet], [cards[1], { ...burst, sockets: quiet.sockets }]];
}

function workerLab(
	base: LineCard, machine: 'blender' | 'celery', rush: boolean,
): LineCard {
	const render = machine === 'blender';
	const name = render ? 'Blender' : 'Server platform worker';
	const item = render ? 'Preview' : 'Scan';
	const service = render ? 500 : 160;
	const work: Work[] = [];
	const add = (at: number, foreground: boolean) => {
		const key = work.length + 1;
		const cargo = (foreground ? [1] : render ? [0] : [3, 4]).map((n) => piece(n, key));
		work.push({
			at, key, foreground, kind: foreground ? 'Lookup' : item, operation: 'produce',
			product: render && !foreground ? 'rendered' : undefined,
			work: foreground ? 20 : service, expiry: at + (foreground ? 80 : service * 2 + 60),
			box: { wanted: cargo, payload: cargo },
		});
	};
	for (let i = 0; i < 4; i++) {
		const at = i * (rush ? service / 2 : service + 160);
		add(at, false);
		add(at + (rush ? 50 : service + 60), true);
	}
	const rent = rush ? 24 : 8;
	return {
		id: base.id, goal: base.goal, cargo: 'order',
		title: (render ? 'Preview' : 'Scan') + (rush ? ' rush' : ' on a budget'),
		promise: '4 lookups · 80 ms each · 4 jobs · $' + rent + '/hr',
		brief: 'The server platform serves a lookup in 20 ms and accepts a job in 10 ms. Each ' + item.toLowerCase() +
			' needs ' + service + ' ms on the host or a worker. Finish each within ' + (service * 2 + 60) +
			' ms. One extra request can wait on the host. Each 1× CPU costs $8/hr and a separate worker costs $6/hr.',
		lesson: rush
			? 'A job on the shared CPU can hold up a 20 ms lookup. A faster CPU, another floor or a separate worker lets the lookup start sooner.'
			: 'There was enough idle time between requests for one CPU to do both jobs. An unused worker still costs rent.',
		pads: deck(['app', 'Server platform', 'nodejs'], ['queue', 'RabbitMQ', 'rabbitmq'], ['worker', name, render ? machine : 'nodejs']),
		sockets: [
			attachment(fit(0, 'inline', item, 'Mounted jobs share CPU with lookups. An empty socket sends jobs to RabbitMQ.',
				['Queue', false], ['Local', true]), 0, machine),
			fit(0, 'hostFloors', 'Floors', 'Each floor handles one request at once. All floors share one host and waiting place.',
				['1 floor', 1], ['2 floors', 2], ['3 floors', 3]),
			fit(2, 'slots', 'Workers', 'Each slot consumes one queued job at a time. $6/hr each.',
				['Off', 0], ['1 slot', 1], ['2 slots', 2]),
			wired(1, fit(2, 'subscribed', 'Worker fiber', 'Connect the worker to RabbitMQ to pick up jobs.',
				['Unplugged', false], ['Connected', true]), 'source'),
			{ ...fit(0, 'cpuSpeed', 'CPU speed', 'Speed up each floor, including lookups. Rent scales with speed. Workers stay at 1×.',
				['1× CPU', 1], ['2× CPU', 2], ['3× CPU', 3]) },
		],
		links: [[0, 1]],
		start: rush ? [1, 0, 0, 0, 0] : [0, 0, 1, 1, 0],
		load: {
			mode: 'jobs', work, duration: 4 * (service + 160), msPerPiece: render ? 500 : 80,
			priority: '1', lease: 6, host: { machine, intakeMs: 10, cpuRent: 8, waiting: 1 },
		},
		goals: [['priority', 'Lookups in 80 ms', 4], ['other', 'Jobs on time', 4], ['lease', 'Lease', rent, true, '$/hr']],
	};
}
