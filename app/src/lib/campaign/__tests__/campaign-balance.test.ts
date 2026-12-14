import { describe, expect, it } from 'vitest';
import { chapters } from '../chapters';
import { workshopTools, recipeControl } from '../inspector-profiles';
import { isLabWorkload } from '../lab-profiles';
import { measure } from '../runtime';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { find, prepare, solve } from './lab-solutions';
import { playLive } from './play-live';
import { initialPolicy, portfolio } from '../../game/resources/portfolio';
import { seasons } from '../seasons';

const campaigns = chapters.filter(c => !c.hidden && c.type === 'Campaign' && ['New Grad', 'Junior'].includes(c.tier));
describe('Campaign design decisions', () => {
	it.each(campaigns)('$title can still be solved in order with its own equipment', c => {
		let board = starterInstallation(c, c.workloads[0]);
		for (const id of c.workloads) {
			if (c.separateBoards) board = starterInstallation(c, id);
			const kit = workshopTools(id, c.tier);
			expect(kit).toEqual(workshopTools(c.workloads[0], c.tier));
			const before = structuredClone(board);
			if (isLabWorkload(id)) prepare(id, board);
			else solve(id, board);
			for (const node of board.nodes) expect(kit, id).toContain(node.tool);
			for (const seed of [7143, 4919]) {
				const mission = installedMission(id, board);
				expect(measure(installedMission(id, before), {}, seed).passed, id).toBe(false);
				const result = mission.mode === 'live' ? playLive(id, board, seed) : measure(mission, {}, seed);
				expect(result.passed, id + JSON.stringify(result.metrics)).toBe(true);
			}
		}
	});

	it('keeps both earlier promises in the newsletter rehearsal', () => {
		const id = 'ingress-rate-limit';
		const board = starterInstallation(campaigns.find(c => c.id === 'night')!, id);
		solve(id, board);
		const test = () => measure(installedMission(id, board), {}, 7143);
		const gateway = find(board, 'gateway');
		const route = recipeControl('api-gateway', 'route');
		gateway.settings[route] = 'All traffic to blog';
		expect(test().passed).toBe(false);
		gateway.settings[route] = 'Match endpoint';
		find(board, 'app').settings.write = 'Anyone';
		expect(test().passed).toBe(false);
	});

	it('keeps the storage budget at closing and the delivery deadline at landing', () => {
		for (const [slug, id] of [['auction-night','auction-night-closing'], ['celebrity','mixed-audience']]) {
			const board = starterInstallation(campaigns.find(c => c.id === slug)!, id);
			if (slug === 'auction-night') {
				prepare(id, board);
				find(board, 'app').settings.queue = 'Independent servers';
			} else {
				solve(id, board);
				find(board, 'app').settings.deliveryMax = 'Always';
			}
			expect(measure(installedMission(id, board), {}, 7143).passed).toBe(false);
		}
	});

	it('makes release time matter after choosing the contract', () => {
		const season = seasons.find(c => c.id === 'hosting-bill')!.plans[0];
		for (const idle of [0, 24]) {
			const p = portfolio(season, { ...initialPolicy, covered: 3, term: 90, idle });
			p.run.finish();
			expect(p.metrics().cost).toBe(idle ? 2040 : 1960);
			expect(p.passed()).toBe(idle === 0);
		}
	});
});
