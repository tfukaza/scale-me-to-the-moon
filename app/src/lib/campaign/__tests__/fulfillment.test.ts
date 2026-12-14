import { expect, it } from 'vitest';
import { findChapter } from '../chapters';
import { attach, install } from '../equipment';
import { brokerIssue, batches, JobNetwork } from '../job-network';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { measure } from '../runtime';
import { find, solve } from './lab-solutions';

const starter = (id: string) => starterInstallation(findChapter('fulfillment')!, id);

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
