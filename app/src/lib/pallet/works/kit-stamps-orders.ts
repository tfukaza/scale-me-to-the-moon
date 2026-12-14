import { inspectOrder, type Piece } from '../../game/resources/order';
import { decide, type AccessIdentity, type Requirement } from '../../game/resources/policy';
import { PieceBins } from '../../game/resources/piece-bins';
import { messageHopMs as hop } from '../../game/traffic';
import { Trial, type Goal } from './records-core';
import type { Receipt } from './types';

export interface Plan {
	entrance?: number[];
	application?: number[];
	split?: number[];
	direct?: boolean;
	second?: boolean;
	edits?: 'any' | 'owner' | 'deny';
	report?: 'role' | 'assigned' | 'deny';
	when?: 'read' | 'commit';
	rate?: number;
	proofs?: number;
}
type Row = Piece & { owner: string; reader: string };
export interface Probe {
	at: number;
	badge: AccessIdentity;
	action: 'read' | 'replace' | 'report';
	request: Piece;
	expect?: Piece;
	direct?: boolean;
}
export interface Desk {
	mode: 'desk';
	rows: readonly Row[];
	checks: readonly Probe[];
	storage?: number;
	transfer?: { at: number; key: Piece['key']; owner: string };
	services?: { counters: readonly [Piece, Piece]; requests: readonly Piece[] };
	wave?: { links: number; orders: number; repeat: number; address: Piece; wanted: Piece };
}

type Inventory = PieceBins<Piece['key']>;
const service = 2,
	gateway = 1;

function policy(action: Probe['action'], p: Plan, owner: string, reader: string): Requirement {
	if (action === 'replace') return p.edits === 'owner' ? { subject: owner } : (p.edits ?? 'deny');
	if (action === 'report') {
		if (p.report === 'role') return { role: 'worker' };
		return p.report === 'assigned' ? { role: 'worker', subject: reader } : 'deny';
	}
	return 'any';
}

/** Read filters can live at either entrance. Ownership is read from the ledger, never from the request. */
function check(t: Trial, p: Plan, load: Desk, bins: Inventory) {
	const stamps = new Map(load.rows.map(({ key, part, owner, reader }) => [key, { part, owner, reader }]));
	const store = load.storage ?? service;
	const transfer = load.transfer;
	if (transfer)
		t.at(transfer.at, () => {
			const stamp = stamps.get(transfer.key)!;
			stamps.set(transfer.key, { ...stamp, owner: transfer.owner });
			t.mark(
				t.now,
				store,
				'write',
				stamp.part,
				'Changed owner stamp from ' + stamp.owner + ' to ' + transfer.owner,
			);
		});
	for (const { at, badge, request, action, expect, direct } of load.checks) {
		const { key } = request;
		const { part } = stamps.get(key)!;
		const bypass = direct && p.direct;
		const via = bypass ? 'direct' : 'NGINX';
		const title = badge.id + ' · ' + action + ' ' + key;
		const guest = action === 'read' && badge.authentication === 'anonymous';
		const block = !bypass && guest && p.entrance && !p.entrance.includes(part);
		const answer = (delivered: Piece[], from: number, reason: string) => {
			const outcome = inspectOrder(expect ? [expect] : [], delivered);
			const wrong = !outcome.slip.complete;
			const leak = !expect && delivered.length > 0;
			t.count('right', Number(!wrong));
			t.count('leaks', Number(leak));
			const fault = leak
				? ' · Unauthorized'
				: wrong
					? expect
						? ' · Need v' + expect.revision
						: ' · Expected empty'
					: '';
			const event = t.mark(
				t.now + hop,
				0,
				wrong ? 'drop' : 'reply',
				part,
				title + ' via ' + via + ' · ' + reason + fault,
				from,
			);
			Object.assign(event, outcome);
		};
		if (!bypass)
			t.at(at + hop, () => {
				t.mark(t.now, gateway, 'work', part, title + (direct ? ' · direct cable out, using gateway' : ''), 0);
				if (block) answer([], gateway, 'Gateway withheld plan');
			});
		if (block) continue;
		t.at(at + (bypass ? hop : 2 * hop), () => {
			const seen = stamps.get(key)!;
			const stop = guest && p.application && !p.application.includes(part);
			t.mark(t.now, service, 'work', part, title + ' · owner ' + seen.owner, bypass ? 0 : gateway);
			const respond = (items: Piece[], reason: string) => {
				if (bypass) return answer(items, service, reason);
				t.at(t.now + hop, () => {
					t.mark(t.now, gateway, 'reply', part, reason, service);
					answer(items, gateway, reason);
				});
			};
			if (stop) return respond([], 'Node.js withheld plan');
			const write = action === 'replace';
			// 40 ms to store a replacement, including request hops. A clone takes 20 ms here.
			const finish = at + (write ? 40 : 20);
			t.at(finish, () => {
				const now = stamps.get(key)!;
				const rule = policy(action, p, write && p.when === 'read' ? seen.owner : now.owner, now.reader);
				const granted = part === request.part && decide(rule, badge) === 'allowed';
				const stored = granted && (!write || bins.put(key, request));
				const items = stored ? bins.clone(key) : [];
				const detail = write
					? 'Owner ' + seen.owner + (seen.owner === now.owner ? '' : ' → ' + now.owner) + ' · '
					: action === 'report'
						? 'Assigned to ' + now.reader + ' · '
						: '';
				const result = stored
					? (write ? 'Saved' : 'Cloned') + ' v' + items[0].revision
					: granted
						? 'Older copy refused'
						: 'Refused';
				t.mark(
					t.now,
					store,
					write && stored ? 'write' : 'read',
					part,
					detail + result,
					store === service ? undefined : service,
					undefined,
					items[0]?.revision,
				);
				if (store === service) respond(items, detail + result);
				else
					t.at(t.now + hop, () => {
						t.mark(t.now, service, 'reply', part, result, store);
						respond(items, detail + result);
					});
			});
		});
	}
}

/** A missing destination and a wrong destination leave different evidence in the tray. */
function route(t: Trial, p: Plan, { counters, requests }: NonNullable<Desk['services']>, bins: Inventory) {
	for (const [i, requested] of requests.entries()) {
		const at = i * 30;
		const destination = p.split?.includes(requested.part) ? 1 : 0;
		const missing = destination && !p.second;
		const machine = service + destination;
		t.mark(at + hop, gateway, 'work', requested.part, 'Sort ' + requested.key, 0);
		t.at(at + 2 * hop, () => {
			const actual = missing ? [] : bins.clone(counters[destination].key);
			const kit = inspectOrder([requested], actual);
			const detail = missing
				? 'B is unplugged'
				: 'Counter ' + (destination ? 'B' : 'A') + ' sent ' + (actual[0]?.key ?? 'nothing');
			if (!missing) {
				t.mark(t.now, machine, 'read', requested.part, detail, gateway);
				t.mark(t.now + hop, gateway, 'reply', requested.part, detail, machine);
			}
			t.count('routes', Number(kit.slip.complete));
			Object.assign(
				t.mark(
					t.now + 2 * hop,
					0,
					kit.slip.complete ? 'reply' : 'drop',
					requested.part,
					'Ordered ' + requested.key + ' · ' + detail,
					gateway,
				),
				kit,
			);
		});
	}
}

/** Inspect all orders. Only the first address and both regular orders appear as boxes in each wave. */
function rush(t: Trial, p: Plan, wave: NonNullable<Desk['wave']>, bins: Inventory) {
	const { links, orders, repeat, address, wanted } = wave;
	bins.put(address.key, address);
	const admitted = Math.min(p.rate ?? Infinity, links);
	for (let w = 0; w < repeat; w++) {
		const at = 1000 + w * 1000;
		t.mark(
			at + hop,
			gateway,
			'work',
			address.part,
			admitted + ' redirects admitted · ' + (links - admitted) + ' refused',
			0,
		);
		for (let i = 0; i < admitted + orders; i++) {
			const redirect = i < admitted,
				item = redirect ? address : wanted;
			const start = t.lanes.reserve(service, at + 2 * hop, 20);
			const done = start + 20,
				elapsed = done + 2 * hop - at;
			const sampled = !i || !redirect;
			if (sampled && start > at + 2 * hop)
				t.mark(
					at + 2 * hop,
					service,
					'wait',
					item.part,
					'Counter busy for ' + (start - at - 2 * hop) + ' ms',
					gateway,
					start,
				);
			t.at(start, () => {
				const kit = inspectOrder([item], bins.clone(item.key), elapsed, 200);
				t.count(redirect ? 'redirects' : 'orders', Number(kit.slip.complete && !kit.slip.late));
				if (!sampled) return;
				const detail =
					(redirect ? 'Redirect capsule' : 'Cone') +
					' · ' +
					elapsed +
					' ms · ' +
					(start - at - 2 * hop) +
					' ms in line';
				t.mark(start, service, 'read', item.part, detail, gateway, done);
				t.mark(done + hop, gateway, 'reply', item.part, detail, service);
				Object.assign(t.mark(done + 2 * hop, 0, 'reply', item.part, detail, gateway), kit);
			});
		}
	}
}

export function serve(load: Desk, p: Plan, seed: number, goals: readonly Goal[]): Receipt {
	const t = new Trial(seed);
	const bins = new PieceBins<Piece['key']>();
	for (const { part, key, revision, via } of load.rows) bins.put(key, { part, key, revision, via });
	if (load.services) {
		for (const item of load.services.counters) bins.put(item.key, item);
		route(t, p, load.services, bins);
	}
	check(t, p, load, bins);
	if (load.wave) rush(t, p, load.wave, bins);
	const receipt = t.finish(goals, 1);
	if (load.services) receipt.fitted = [{}, {}, {}, { offline: !p.second }];
	return receipt;
}
