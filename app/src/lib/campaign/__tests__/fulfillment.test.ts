import { expect, it } from 'vitest';
import { findChapter } from '../chapters';
import { attach, install } from '../equipment';
import { brokerIssue, batches, JobNetwork } from '../job-network';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { measure } from '../runtime';
import { find, solve } from './lab-solutions';

const starter = (id: string) => starterInstallation(findChapter('fulfillment')!, id);

it('keeps the reservation in service while the other worker races ahead to the next order', () => {
	const board = starter('task-chain');
	const run = new JobNetwork(board, batches['task-chain']);
	const workers = board.nodes.filter(n => n.tool === 'worker');
	const labels = () => {
		const floor = run.floor();
		return workers.map(n => floor.workLabels?.get(n.id));
	};
	run.advanceTo(500);
	expect(labels()).toEqual(['reserve #1', 'ship #1']);
	expect(run.evidence()[0].rows[0]).toEqual(['1', 'Running', 'Running']);
	run.advanceTo(1250);
	expect(labels()).toEqual(['reserve #1', 'reserve #2']);
	expect(run.evidence()[0].rows).toEqual([
		['1', 'Running', 'Reservation missing'], ['2', 'Running', 'Queued'],
		['3', 'Queued', 'Queued'], ['4', 'Queued', 'Queued'],
	]);
	run.advanceTo(3250);
	expect(run.evidence()[0].rows[0]).toEqual(['1', 'Done', 'Reservation missing']);
	run.advanceTo(16250);
	expect(labels()).toEqual([undefined, undefined]);
	expect(run.metrics()).toMatchObject({ 'Premature shipments': 3, 'Unavailable shipments': 1 });
});

it('distinguishes withheld, queued, running and cancelled shipping tasks in a chain', () => {
	const board = starter('task-chain');
	solve('task-chain', board);
	const run = new JobNetwork(board, batches['task-chain']);
	run.advanceTo(500);
	expect(run.evidence()[0].rows[0]).toEqual(['1', 'Running', 'Blocked']);
	run.advanceTo(3250);
	expect(run.evidence()[0].rows[0]).toEqual(['1', 'Done', 'Queued']);
	run.advanceTo(6250);
	expect(run.evidence()[0].rows[0]).toEqual(['1', 'Done', 'Running']);
	expect(run.evidence()[0].rows[3]).toEqual(['4', 'Sold out', 'Cancelled']);
	run.advanceTo(8250);
	expect(run.metrics()).toMatchObject({
		'Orders shipped by 8 s': 3, 'Premature shipments': 0, 'Unavailable shipments': 0,
	});
});

it('identifies the customer order even when each job receives a different routing key', () => {
	const board = starter('keyed-order');
	find(board, 'app').settings.groupBy = 'Job ID';
	const run = new JobNetwork(board, batches['keyed-order']);
	run.advanceTo(500);
	expect(Array.from(run.floor().workLabels!.values())).toEqual(['update #1', 'print #1']);
	expect(run.evidence()[0].rows[0]).toEqual(['1', '2', 'Running', 'Running']);
	expect(run.evidence()[0].rows[1]).toEqual(['2', '4', 'Waiting', 'Waiting']);
});

it('requires a broker even when an old save wires the producer to Celery', () => {
	const id = 'keyed-order', b = starter(id);
	solve(id,b);
	const app = find(b,'app'), worker = find(b,'worker'), queue = find(b,'queue');
	expect(brokerIssue(id, app, worker)).toBeTruthy();
	expect(brokerIssue('buffer-admission', app, worker)).toBe('');
	expect(brokerIssue(id, queue, worker)).toBe('');
	b.links = b.links.filter(([,to]) => to !== queue.id);
	expect(attach(b,app,worker)).toBe(true);
	expect(measure(installedMission(id,b),{},7143).metrics['Correct labels by 8 s']).toBe(0);
	attach(b,app,queue);
	expect(measure(installedMission(id,b),{},7143).passed).toBe(true);
});

it.each([
	['task-chain','workflow','One at a time','Orders shipped by 8 s','Unavailable shipments',1],
	['keyed-order','groupBy','One group','Correct labels by 8 s','Old addresses printed',0],
] as const)('makes global serialization miss pickup for %s', (id,field,choice,target,miss,count) => {
	const b = starter(id);
	find(b,'app').settings[field] = choice;
	expect(measure(installedMission(id,b),{},7143).metrics).toMatchObject({[target]:2,[miss]:count});
	solve(id,b);
	expect(measure(installedMission(id,b),{},7143).passed).toBe(true);
});

it('loses only volatile facts and needs both a cable and a policy to recover', () => {
	const id = 'order-recovery', b = starter(id);
	const run = (variant = 'Restart') => measure(installedMission(id,b,variant),{},7143).metrics['Orders shipped by 11 s'];
	expect(run('Healthy')).toBe(4);
	expect(run()).toBe(2);
	const db = install(b,'db',296,370), app = find(b,'app');
	app.settings.tracking = 'PostgreSQL';
	expect(run()).toBe(0);
	attach(b,app,db);
	app.settings.tracking = 'Memory';
	expect(run()).toBe(2);
	const replay = new JobNetwork(b,batches[id]);
	replay.advanceTo(4999);
	expect(replay.evidence()[0].rows[1][1]).toBe('Yes');
	replay.advanceTo(5001); // advanceTo excludes events exactly at its upper bound.
	expect(replay.evidence()[0].rows[1][1]).toBe('Missing');
	app.settings.tracking = 'PostgreSQL';
	expect(run()).toBe(4);
});
