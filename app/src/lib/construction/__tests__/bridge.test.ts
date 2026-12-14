import { expect, it } from 'vitest';
import { menuChapters } from '../../campaign/chapters';
import { bench } from '../bridge';
const chapters = [...menuChapters('New Grad'), ...menuChapters('Junior')];
for (const c of chapters)
	it(c.id + ' opens and grades every original workload', () => {
		c.workloads.forEach((goal, i) => {
			const b = bench(c.id, i),
				stations = b.stations();
			expect(stations.length, goal).toBeGreaterThan(0);
			if (stations[0].name === 'Live migration') stations[0].slots[0].choices[0].apply();
			const r = b.measure();
			expect(r.rows.length, goal).toBeGreaterThan(0);
			expect(typeof r.passed).toBe('boolean');
		});
	});
it('a larger Pod completes the first trailer sooner, while independent replicas win the batch', () => {
	const b = bench('shared-machine');
	expect(b.measure().passed).toBe(false);
	b.stations()
		.at(-1)!
		.slots.find((s) => s.name === 'Units per Pod')!
		.choices[3].apply();
	expect(b.measure().passed).toBe(true);
	const next = bench('shared-machine', 1);
	expect(next.measure().passed).toBe(false);
	const slots = next.stations().at(-1)!.slots;
	slots.find((s) => s.name === 'Units per Pod')!.choices[0].apply();
	slots.find((s) => s.name === 'Replicas')!.choices[9].apply();
	expect(next.measure().passed).toBe(true);
});

import { isLabWorkload } from '../../campaign/lab-profiles';
import { prepare, solve } from '../../campaign/__tests__/lab-solutions';
import type { Installation } from '../../campaign/equipment';
import type { Bench } from '../bridge';
function pick(b: Bench, name: string, label: string) {
	const choice = b
		.stations()
		.flatMap((s) => s.slots)
		.find((slot) => slot.name === name)
		?.choices.find((c) => c.label === label);
	expect(choice, name + ' ' + label).toBeDefined();
	choice!.apply();
}
for (const c of chapters.filter((c) => bench(c.id).installation)) {
	it(c.id + ' retains the passing designs on the measurement bench', () => {
		let carry: Installation | undefined;
		for (const [index, id] of c.workloads.entries()) {
			const b = bench(c.id, index, c.type === 'Campaign' ? carry : undefined);
			carry = b.installation!;
			if (isLabWorkload(id)) prepare(id, carry);
			else solve(id, carry);
			if (b.stations()[0].name === 'Live migration') {
				pick(b, 'Clock', 'Ready');
				for (const cmd of [
					'+1000 ms',
					'build',
					'wire',
					'copy',
					'+5000 ms',
					...Array<string>(4).fill('+1000 ms'),
					'catch',
					'+500 ms',
					'verify',
					'switch',
				])
					pick(b, cmd.startsWith('+') ? 'Advance' : 'Command', cmd);
			}
			const result = b.measure();
			expect(result.passed, id + JSON.stringify(result.rows.filter((row) => !row.pass))).toBe(true);
		}
	});
}
it('measures real work after placing a service line and a contract', () => {
	const b = bench('hosting-bill');
	for (const name of ['Node.js', 'RabbitMQ', 'Celery', 'PostgreSQL']) pick(b, 'Append', name);
	pick(b, 'Worker share (%)', '60');
	pick(b, 'Covered equivalents', '3');
	pick(b, 'Term (days)', '90');
	expect(b.measure().passed).toBe(false);
	pick(b, 'Idle hours', '0');
	expect(b.measure().passed).toBe(true);
});
const trials: [string, number, [string, string, string?][]][] = [
	['keep-three', 0, [['Replicas', '3']]],
	['keep-three', 1, [['Power zone', 'B', 'H2']]],
	['recover-data', 0, [['Storage', 'Persistent']]],
	['recover-data', 1, [['Power zone', 'A', 'H2']]],
	[
		'opening-night',
		0,
		[
			['Replicas', '4'],
			['Provision', 'scheduled'],
			['Start (s)', '4'],
			['Stop (s)', '16'],
		],
	],
	[
		'opening-night',
		1,
		[
			['Autoscaling', 'Follow load'],
			['Replica limit', '4'],
		],
	],
	[
		'room-to-grow',
		0,
		[
			['Extra nodes', '4'],
			['Lead (h)', '7'],
			['Minimum Pods', '12'],
			['Provisioning', 'Fixed'],
		],
	],
	['buy-or-rent', 0, [['Idle hours', '0']]],
	[
		'buy-or-rent',
		1,
		[
			['Covered equivalents', '4'],
			['Term (days)', '90'],
		],
	],
	[
		'second-rush',
		0,
		[
			['Append', 'Node.js'],
			['Append', 'RabbitMQ'],
			['Append', 'Celery'],
			['Append', 'PostgreSQL'],
			['Extra nodes', '5'],
			['Lead (h)', '8'],
			['Idle hours', '25'],
		],
	],
];
for (const [id, index, edits] of trials)
	it(id + ' goal ' + (index + 1) + ' can be solved using its exposed choices', () => {
		const b = bench(id, index);
		expect(b.measure().passed).toBe(false);
		for (const [field, option, owner] of edits) {
			const card = b.stations().find((s) => (owner ? s.name === owner : s.slots.some((t) => t.name === field)));
			card!.slots
				.find((s) => s.name === field)!
				.choices.find((c) => c.label === option)!
				.apply();
		}
		expect(b.measure().passed).toBe(true);
	});
it('supports scaling out by placing an app and wiring both ports', () => {
	const b = bench('app-outages');
	expect(b.measure().passed).toBe(false);
	const kit = b.stations().find((card) => card.name === 'Install')!;
	kit.slots[0].choices.find((c) => c.label === 'Node.js')!.apply();
	const second = b.installation!.nodes.at(-1)!;
	const gateway = b.installation!.nodes.find((n) => n.tool === 'gateway')!;
	const db = b.installation!.nodes.find((n) => n.tool === 'db')!;
	function wire(a: string, z: string) {
		const card = b.stations().find((s) => s.name.endsWith('· ' + a))!;
		const outputs = card.slots.find((s) => s.name === 'Output cables')!;
		outputs.choices.find((c) => c.label.startsWith('Wire ') && c.label.endsWith('· ' + z))!.apply();
	}
	wire(gateway.id, second.id);
	wire(second.id, db.id);
	expect(b.measure().passed).toBe(true);
});
