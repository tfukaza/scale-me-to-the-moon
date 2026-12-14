import type { Installation, Installed } from '../equipment';
import { Engine } from '../../game/engine/engine';
import { evaluateAccess, type AccessIdentity } from '../../game/resources/policy';
import type { RunEvidence, RunVisual } from '../../game/model-run';
import { accessRuleByLabel } from '../../factory/access-scenarios';
import type { PlayableModel } from '../runtime';
import { missingPath } from '../simulation-profile';
import { InstalledGraph, recipeControl } from '../workshop-design';

interface Route {
	app: Installed;
	filtered: boolean;
	hops: string[];
}

// Exercise each entrance and each app listener with and without an upstream filter.
// Paths that have merged into the same routing state make equivalent requests.
// Including the entrance and final cable keeps parallel public routes visible in receipts.
function ingressRoutes(board: Installation, paths: InstalledGraph) {
	const routes: Route[] = [];
	const key = recipeControl('firewall-rules', 'filter');
	for (const fiber of board.nodes.filter(node => node.tool === 'fiber')) {
		for (const entrance of paths.outputsOf(fiber)) {
			const pending = [{ node: entrance, filtered: false, hops: [fiber.id, entrance.id] }];
			const visited = new Set<string>();
			for (let i = 0; i < pending.length; i++) {
				const { node, filtered, hops } = pending[i];
				const guarded = filtered || node.tool === 'gateway' && node.settings[key] === 'Public routes only';
				const state = node.id + '/' + guarded + (node.tool === 'app' ? '/' + hops.at(-2) : '');
				if (visited.has(state)) continue;
				visited.add(state);
				if (node.tool === 'app') { routes.push({ app: node, filtered: guarded, hops }); continue; }
				if (node.tool !== 'gateway' && node.tool !== 'router') continue;
				for (const next of paths.outputsOf(node)) {
					if (next.tool === 'gateway' || next.tool === 'router' || next.tool === 'app')
						pending.push({ node: next, filtered: guarded, hops: [...hops, next.id] });
				}
			}
		}
	}
	return routes;
}

interface MarketReply {
	request: string; path: string; actor: string; admittedOwner: string; commitOwner: string;
	actual: number; expected: number; listing: string; outcome: string;
}
interface ListingTrial {
	route: Route;
	store?: Installed;
	owner: string;
	title: string;
	admittedOwner: string;
	admitted: boolean;
}
/** Who sends the market's requests. Ada and Bo are signed-in merchants; the guest has no session. */
const people: Readonly<Record<string, AccessIdentity>> = {
	Guest: { id: 'Guest', authentication: 'anonymous', roles: [] },
	Ada: { id: 'Ada', authentication: 'authenticated', roles: ['merchant'] },
	Bo: { id: 'Bo', authentication: 'authenticated', roles: ['merchant'] },
};
/** Whether the rule the application's setting names lets `actor` through, for a listing `owner` holds. */
function permitted(rule: string, actor: string, owner: string) {
	return evaluateAccess(accessRuleByLabel.get(rule) ?? 'deny', people[actor], owner) === 'allowed';
}
/** A scripted request goes out on every public route each half second. */
const stepMs = 500, transferStep = 3;

export function market(board: Installation, transfer: boolean): PlayableModel {
	const paths = new InstalledGraph(board);
	const routes = ingressRoutes(board, paths);
	if (!routes.length) return missingPath('No visitor reached a catalog application. Inspect the public fiber and its route to Node.js.');
	const trials: ListingTrial[] = routes.map(route => ({
		route, store: paths.downstream(route.app, 'db'), owner: 'Ada', title: 'Moon mug', admittedOwner: '', admitted: false,
	}));
	const rows: MarketReply[] = [];
	const script = transfer ? 8 : 2;
	/** The level's clock: each half second opens with the next scripted request on every public route. */
	const engine: Engine<never> = new Engine<never>({
		open(index) {
			if (index < script) for (const trial of trials) advance(trial, index);
			return undefined;
		},
		close() { engine.traffic.roll(); },
		handle() {},
	}, 7143, { intervalMs: stepMs });
	const traffic = engine.traffic;
	function reply(t: ListingTrial, request: string, actor: string, expected: number, actual: number, admittedOwner = t.owner, issue = '') {
		const hops = t.route.hops;
		const blockedIndex = request.includes('/staff') && t.route.filtered
			? hops.findIndex(id => board.nodes.some(n => n.id === id && n.tool === 'gateway' && n.settings[recipeControl('firewall-rules', 'filter')] === 'Public routes only'))
			: -1;
		const end = blockedIndex < 0 ? hops.length : blockedIndex + 1;
		const path = hops.slice(0, end);
		if (transfer && actual !== 503 && !request.includes('/staff') && t.store) path.push(t.store.id);
		// Requests in one step leave a little apart so each can be followed.
		const id = engine.allocateId();
		traffic.trip({ id, kind: request.startsWith('GET') ? 'read' : 'edit' }, path, engine.now + (id % 8) * 40);
		rows.push({ request, actor, path: hops.slice(0, end).join(' → '), admittedOwner, commitOwner: t.owner,
			actual, expected, listing: t.title, outcome: issue || (actual === expected ? 'Met' : 'Wrong reply') });
	}
	function read(t: ListingTrial, expectedTitle: string) {
		const app = t.route.app;
		const actual = !t.store ? 503 : permitted(app.settings.read ?? 'Anyone', 'Guest', t.owner) ? 200 : 403;
		reply(t, 'GET /listings/mug', 'Guest', 200, actual, t.owner, actual === 200 && t.title !== expectedTitle ? 'Wrong listing version' : '');
	}
	function edit(t: ListingTrial, actor: string, title: string, admitted: boolean, oldOwner: string, expected: number) {
		const rule = t.route.app.settings.write ?? 'Anyone';
		const allowed = t.store?.settings.ownershipCheck === 'At commit' ? permitted(rule, actor, t.owner) : admitted;
		const actual = !t.store ? 503 : allowed ? 200 : 403;
		if (actual === 200) t.title = title;
		reply(t, 'PATCH /listings/mug', actor, expected, actual, oldOwner);
	}
	function advance(t: ListingTrial, step: number) {
		switch (step) {
			case 0:
				reply(t, 'GET /catalog', 'Guest', 200, 200);
				break;
			case 1:
				reply(t, 'GET /staff/payouts', 'Guest', 403, t.route.filtered || t.route.app.settings.marketRoutes === 'Catalog and listings' ? 403 : 200);
				break;
			case 2:
				if (!transfer) break;
				t.admittedOwner = t.owner;
				t.admitted = permitted(t.route.app.settings.write ?? 'Anyone', 'Ada', t.owner);
				break;
			case transferStep:
				if (transfer && t.store) t.owner = 'Bo';
				break;
			case 4:
				if (transfer) edit(t, 'Ada', 'Withdrawn by Ada', t.admitted, t.admittedOwner, 403);
				break;
			case 5:
				if (transfer) read(t, 'Moon mug');
				break;
			case 6:
				if (transfer) edit(t, 'Bo', 'Blue moon mug', permitted(t.route.app.settings.write ?? 'Anyone', 'Bo', t.owner), t.owner, 200);
				break;
			case 7:
				if (transfer) read(t, 'Blue moon mug');
				break;
		}
	}
	return {
		planned: transfer ? [{ at: transferStep * stepMs / 1000, label: "Listing changes hands" }] : [],
		advanceTo(ms) { engine.advanceTo(ms); },
		floor: () => ({ board, flow: traffic.flow, replyFlow: traffic.replyFlow, traffic, condition: () => '', queue: () => 0 }),
		metrics() {
			const bad = rows.filter(row => row.outcome !== 'Met');
			return {
				'Public paths returning the catalog (%)': 100 * rows.filter(r => r.request === 'GET /catalog' && r.actual === 200).length / trials.length,
				'Staff requests leaked': rows.filter(r => r.request.includes('/staff') && r.actual === 200).length,
				'Public paths tested': rows.filter(r => r.request.includes('/staff')).length,
				...(transfer ? {
					'New owner edits saved (%)': 100 * rows.filter(r => r.actor === 'Bo' && r.actual === 200).length / trials.length,
					'Former owner edits saved': rows.filter(r => r.actor === 'Ada' && r.actual === 200).length,
					'Correct listing reads (%)': 100 * rows.filter(r => r.request === 'GET /listings/mug' && r.outcome === 'Met').length / (2 * trials.length),
				} : {}),
				'Incorrect responses': bad.length,
			};
		},
		visuals(): RunVisual[] {
			const row = rows.at(-1);
			return row ? [{ label: row.actor + ' · ' + row.request, detail: row.actual + ' · ' + row.path,
				status: row.outcome === 'Met' ? 'good' : 'missed' }] : [];
		},
		evidence(): RunEvidence[] {
			const first = rows.find(row => row.outcome !== 'Met');
			const ordered = first ? [first, ...rows.filter(row => row !== first)] : rows;
			return [{ title: 'Market requests and listing versions',
				columns: ['Operation', 'Public route', 'Actor', 'Owner at admission → commit', 'Reply / expected', 'Listing after request'],
				rows: ordered.map(row => [row.request, row.path, row.actor, row.admittedOwner + ' → ' + row.commitOwner,
					row.actual + ' / ' + row.expected + ' · ' + row.outcome, row.listing]),
				issue: first && first.actor + ' ' + first.request + ' via ' + first.path + ' returned ' + first.actual +
					' (expected ' + first.expected + '). ' + first.outcome + '.',
			}];
		},
	};
}
