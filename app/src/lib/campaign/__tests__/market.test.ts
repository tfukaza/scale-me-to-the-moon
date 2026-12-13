import { describe, expect, it } from 'vitest';
import { chapters } from '../chapters';
import type { Installation, Tool } from '../equipment';
import { market } from '../depth-transactions/market';
import { starterInstallation } from '../workshop-design';

const chapter = chapters.find(c => c.id === 'public-market')!;
const find = (board: Installation, tool: Tool) => board.nodes.find(node => node.tool === tool)!;
/** The market-day floor with the application's rules and the store's ownership check set. */
function floor(write: string, check = 'At admission', read = 'Anyone') {
	const board = starterInstallation(chapter, 'market-day-policy');
	Object.assign(find(board, 'app').settings, { write, read });
	find(board, 'db').settings.ownershipCheck = check;
	return board;
}
function finish(board: Installation, transfer = true) {
	const sim = market(board, transfer);
	for (let time = 500; time <= (transfer ? 4500 : 1500); time += 500) sim.advanceTo(time);
	return sim;
}

describe('the market clock', () => {
	it('opens each half second with the next scripted request on every public route', () => {
		const sim = market(floor('Listing owner'), true);
		sim.advanceTo(500);
		const traffic = sim.floor!().traffic!;
		// Two ways in from the internet: through NGINX and straight to Node.js. Each carries one catalog request.
		const opening = new Set(traffic.legs.map(leg => leg.id));
		expect([...opening]).toEqual([1, 2]);
		expect(traffic.legs.every(leg => leg.t0 >= 0 && leg.t0 < 500)).toBe(true);
		// Requests of one step leave 40 ms apart so each can be followed.
		const departures = [1, 2].map(id => Math.min(...traffic.legs.filter(leg => leg.id === id).map(leg => leg.t0)));
		expect(departures).toEqual([40, 80]);
		expect(traffic.now).toBe(500);
		sim.advanceTo(1000);
		const second = traffic.legs.filter(leg => leg.id > 2);
		expect(new Set(second.map(leg => leg.id)).size).toBe(2);
		expect(Math.min(...second.map(leg => leg.t0))).toBeGreaterThanOrEqual(500);
		expect(sim.metrics()['Public paths tested']).toBe(2);
	});

	it('gives the same result when the whole run is played in one step', () => {
		const board = floor('Merchants');
		const stepped = finish(board), whole = market(board, true);
		whole.advanceTo(4500);
		expect(whole.metrics()).toEqual(stepped.metrics());
		expect(whole.evidence!()).toEqual(stepped.evidence!());
		expect(whole.floor!().traffic!.legs).toEqual(stepped.floor!().traffic!.legs);
	});

	it('sends nothing after the script ends', () => {
		const sim = finish(floor('Listing owner'), false);
		const sent = sim.floor!().traffic!.legs.length;
		sim.advanceTo(2000);
		sim.advanceTo(2500);
		expect(sim.floor!().traffic!.legs).toHaveLength(sent);
	});
});

describe('market permissions', () => {
	it('lets the former owner’s late edit through when ownership was checked at admission', () => {
		const metrics = finish(floor('Listing owner', 'At admission')).metrics();
		expect(metrics['Former owner edits saved']).toBe(2);
		expect(metrics['Correct listing reads (%)']).toBe(50);
	});

	it('refuses it when the store checks the owner as it commits', () => {
		const metrics = finish(floor('Listing owner', 'At commit')).metrics();
		expect(metrics).toMatchObject({ 'Former owner edits saved': 0, 'New owner edits saved (%)': 100, 'Correct listing reads (%)': 100, 'Incorrect responses': 0 });
	});

	it('treats any signed-in merchant as allowed under Merchants, wherever the check runs', () => {
		const metrics = finish(floor('Merchants', 'At commit')).metrics();
		expect(metrics['Former owner edits saved']).toBe(2);
		expect(metrics['New owner edits saved (%)']).toBe(100);
	});

	it('asks a guest to sign in when reads need a session', () => {
		const sim = finish(floor('Listing owner', 'At commit', 'Signed-in users'));
		expect(sim.metrics()['Correct listing reads (%)']).toBe(0);
		expect(sim.evidence!()[0].issue).toContain('Guest GET /listings/mug');
		expect(sim.evidence!()[0].issue).toContain('returned 403 (expected 200)');
	});

	it('refuses everyone under Nobody and under a rule the policy does not know', () => {
		for (const rule of ['Nobody', 'Whoever asks nicely']) {
			const metrics = finish(floor(rule, 'At commit')).metrics();
			expect(metrics).toMatchObject({ 'Former owner edits saved': 0, 'New owner edits saved (%)': 0 });
		}
	});
});
