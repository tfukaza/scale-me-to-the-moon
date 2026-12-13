import { connectedSandbox } from './connected-sandbox';
import { describe, expect, it } from 'vitest';
import { Factory } from '../engine';
import { NetworkTrial } from '../sandbox-network';
import { newRequestLink, RequestLinks } from '../request-links';
import { link, offers, place, setReplyBlock, starter } from '../topology';
import { initialPolicy, ScalingTrial } from '../scaling';

function board() {
	const b = starter('connected');
	b.links = b.links.filter(([from, to]) => from !== 'app2' && to !== 'app2');
	return b;
}

for (const mode of ['factory', 'sandbox'] as const) {
	describe(mode + ' round trips', () => {
		const setup = () => {
			const b = board();
			let factory = new Factory(b, offers[0]), trial = new NetworkTrial();
			let second = 0;
			function read(key = 0) {
				if (mode === 'factory') {
					factory.customer('read', undefined, key);
					factory.tick('manual');
					return { trace: factory.lastCustomer!, forward: factory.flow, replies: factory.replyFlow };
				}
				const time = second++;
				const finished = trial.second({ board: b, time, incident: null, webSlots: new Map([['app1', 2]]) },
					network => network.admit(key, 31 * second, 'read', 0));
				const { memory, network } = trial;
				expect(finished.reads).toBe(Number(memory.lastTrace!.ok));
				return { trace: memory.lastTrace!, forward: network.links.flow, replies: network.links.replyFlow };
			}
			function reload() {
				if (mode === 'factory') {
					const checkpoint = factory.checkpoint();
					factory = new Factory(b, offers[0]);
					factory.restore(checkpoint);
				} else {
					trial = new NetworkTrial(structuredClone(trial.memory));
				}
			}
			return { b, read, reload };
		};
		it('delivers each response along the chosen branch back to the fiber', () => {
			const { b, read } = setup();
			const { trace, forward, replies } = read();
			expect(trace.ok).toBe(true);
			expect(trace.replies?.map(h => h.to)).toEqual(['App server 01', 'Load balancer', 'Modem']);
			for (const [a, z] of b.links) {
				expect(forward.get(a + '>' + z)).toBe(1);
				expect(replies.get(a + '>' + z)).toBe(1);
			}
		});
		it('uses a surviving router path and records the original cable in the reply trace', () => {
			const { b, read, reload } = setup();
			const client = b.nodes[0], balancer = b.nodes[1];
			const primary = place(b, 'router', 100, 50)!;
			const backup = place(b, 'router', 100, 150)!;
			b.links = b.links.filter(([from]) => from !== client.id);
			link(b, client, primary); link(b, primary, balancer);
			link(b, client, backup); link(b, backup, balancer);
			const [firstPath, , backupIngress] = b.links.slice(-4);
			expect(read().trace.path?.[0]?.to).toBe(primary.id);
			reload();
			expect(read().trace.path?.[0]?.to).toBe(backup.id);
			b.links = b.links.filter((wire) => wire !== firstPath);

			const healthy = read().trace;
			expect(healthy.ok).toBe(true);
			expect(healthy.path?.[0]).toMatchObject({ from: client.id, to: backup.id, installation: backupIngress[2] });

			setReplyBlock(b, backupIngress[2]!, true);
			expect(read().trace.replies?.at(-1)).toMatchObject({ to: client.label, from: backup.label, lost: true });
		});
		it('can lose only the last reply and recover on the same cable', () => {
			const { b, read } = setup();
			const wire = b.links[0][2]!;
			setReplyBlock(b, wire, true);
			const { trace, forward, replies } = read();
			expect(trace).toMatchObject({ ok: false, version: 1 });
			expect(trace.replies?.at(-1)).toMatchObject({ from: 'Load balancer', to: 'Modem', lost: true });
			expect(forward.get('clients>lb1')).toBe(1);
			expect(replies.get('app1>db1')).toBe(1);
			expect(replies.has('clients>lb1')).toBe(false);
			setReplyBlock(b, wire, false);
			expect(read().trace.ok).toBe(true);
		});
		it('waits for a cache-aside miss reply before querying storage', () => {
			const { b, read } = setup(), cache = place(b, 'cache', 400, 220)!;
			link(b, b.nodes[2], cache);
			const wire = b.links.at(-1)![2]!;
			setReplyBlock(b, wire, true);
			expect(read().forward.has('app1>db1')).toBe(false);
			setReplyBlock(b, wire, false);
			const miss = read();
			expect(miss.trace.replies?.map(h => h.from)).toEqual([cache.label, 'Primary database', 'App server 01', 'Load balancer']);
			const hit = read();
			expect(hit.forward.has('app1>db1')).toBe(false);
			expect(hit.trace.replies?.[0].from).toBe(cache.label);
		});
		it('leaves a read-through cache cold when storage cannot return its value', () => {
			const { b, read } = setup(), cache = place(b, 'cache', 400, 220)!;
			link(b, b.nodes[2], cache); link(b, cache, b.nodes[4]);
			const wire = b.links.at(-1)![2]!;
			setReplyBlock(b, wire, true);
			expect(read().trace.replies?.at(-1)).toMatchObject({ from: 'Primary database', to: cache.label, lost: true });
			setReplyBlock(b, wire, false);
			expect(read().replies.get(cache.id + '>db1')).toBe(1);
			expect(read().forward.has(cache.id + '>db1')).toBe(false);
		});
	});
}
it('reserves the two directions independently and drops a reply past its original deadline', () => {
	const b = board(), [a, z, id] = b.links[0];
	const state = { ...newRequestLink(), bandwidth: 2, buffer: 0 };
	const links = new RequestLinks(b, { [id!]: state }, 1000);
	expect(links.send(a,z,0,1000)).toBe(500);
	expect(links.send(a,z,0,1000,true)).toBe(500);
	expect(links.send(a,z,100,1000,true)).toBeNull();
	expect(links.send(a,z,501,1000,true)).toBeNull();
	expect(state.replies.lastDrops).toBe(2);
	expect(state.lastDrops).toBe(0);
});
it('shows only completed responses on the scaling floor and loses the outstanding ones on crash', () => {
	const trial = new ScalingTrial('readers', initialPolicy('readers'));
	const healthy = new ScalingTrial('readers', initialPolicy('readers'));
	healthy.tick();
	trial.tick();
	const before = trial.snapshot();
	expect(before.replies).toBeGreaterThan(0);
	expect(before.replies).toBeLessThan(before.demand);
	expect(before.primaryReplies).toBe(before.replies);
	expect(before.apps.reduce((n,c) => n + c.replies,0)).toBe(before.replies);
	trial.crashApp();
	trial.tick(); healthy.tick();
	expect(trial.snapshot().replies).toBeLessThan(healthy.snapshot().replies);
});

it('can accept a click and an upload while their client acknowledgements are lost', () => {
	const sim = connectedSandbox(96);
	sim.setIncidents(false);
	const wire = sim.state.board.links.find(([a]) => a === 'clients')!;
	setReplyBlock(sim.state.board, wire[2]!, true);
	sim.pinNext();
	for (let i = 0; i < 12; i++) sim.tick();
	expect(sim.state.total.served).toBe(0);
	expect(sim.state.total.accepted).toBe(0);
	expect(sim.state.total.counted).toBeGreaterThan(0);
	expect(sim.state.total.previews).toBeGreaterThan(0);
	expect(sim.state.log.some(entry => entry.text.includes('acknowledgement lost'))).toBe(true);
	const pinned = sim.state.journeys.samples.find(j => j.id === sim.state.journeys.pinned);
	expect(pinned?.steps.some(step => step.text.includes('redirect reply lost'))).toBe(true);
	expect(sim.replyFlow.has('clients>router1')).toBe(false);
	setReplyBlock(sim.state.board, wire[2]!, false);
	sim.tick();
	expect(sim.state.total.accepted).toBeGreaterThan(0);
});
