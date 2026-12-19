import { inspectOrder, requestSlip, type Piece } from '../../game/resources/order';
import { decide, type AccessIdentity, type Requirement } from '../../game/resources/policy';
import { PieceBins } from '../../game/resources/piece-bins';
import { messageHopMs as hop } from '../../game/traffic';
import { Trial, type Goal } from './records-core';
import { names } from './packages';
import type { Mark, Receipt } from './types';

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
const addressOf = (item: Piece) => names[item.part] + ' ' + item.key;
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
	const samples: { changed?: Mark; refused?: Mark } = {};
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
		const audit = load.services ? ' · stock desk A' : '';
		const title = badge.id + ' · ' + action + ' ' + key + audit;
		const guest = action === 'read' && badge.authentication === 'anonymous';
		const block = !bypass && guest && p.entrance && !p.entrance.includes(part);
		const write = action === 'replace';
		const slip = requestSlip(
			at,
			write ? 'Update' : 'Read',
			action === 'report' ? 'Receipt' : 'Blueprint',
			addressOf(request) + ' · ' + badge.id + (action === 'report' ? ' · report' : '') + audit,
			write ? [request] : [],
		);
		let observed: Mark['input'];
		let changed = false;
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
			event.request = slip;
			event.input = observed;
			if (!delivered.length) {
				event.stage = 'Refused';
				if (!samples.refused || direct) samples.refused = event;
			}
			if (changed) samples.changed = event;
		};
		if (!bypass)
			t.at(at + hop, () => {
				t.mark(t.now, gateway, 'work', part, title + (direct ? ' · direct cable out, using gateway' : ''), 0)
					.gate = block ? 'refuse' : 'forward';
				if (block) answer([], gateway, 'Gateway withheld plan');
			});
		if (block) continue;
		t.at(at + (bypass ? hop : 2 * hop), () => {
			const seen = stamps.get(key)!;
			const readAt = t.now;
			const stop = guest && p.application && !p.application.includes(part);
			t.mark(t.now, service, 'work', part, title + ' · owner ' + seen.owner, bypass ? 0 : gateway);
			const respond = (items: Piece[], reason: string) => {
				if (bypass) return answer(items, service, reason);
				t.at(t.now + hop, () => {
					t.mark(t.now, gateway, 'reply', part, reason, service).gate = 'return';
					answer(items, gateway, reason);
				});
			};
			if (stop) return respond([], 'Node.js withheld plan');
			// 40 ms to store a replacement, including request hops. A clone takes 20 ms here.
			const finish = at + (write ? 40 : 20);
			t.at(finish, () => {
				const now = stamps.get(key)!;
				changed = seen.owner !== now.owner;
				if (write) {
					const prior = bins.clone(key);
					observed = {
						label: 'Before write',
						text: 'Read · ' + seen.owner + ' at ' + readAt + ' ms · Owner ' + now.owner + ' at ' + t.now + ' ms',
						order: inspectOrder(prior, prior).order,
					};
				}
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
	return samples;
}

/** A shape selects the same service during the opening probes and under load.
 * A counter can send only its own plan, even if the other counter has the right one. */
function counterFor(plan: Plan, request: Piece, counters: NonNullable<Desk['services']>['counters']) {
	const index = plan.split?.includes(request.part) ? 1 : 0;
	return { machine: service + index, key: counters[index].key, missing: index === 1 && !plan.second };
}

/** A missing destination and a wrong destination leave different evidence in the tray. */
function route(t: Trial, p: Plan, { counters, requests }: NonNullable<Desk['services']>, bins: Inventory) {
	for (const [i, requested] of requests.entries()) {
		const at = i * 30;
		const { machine, key, missing } = counterFor(p, requested, counters);
		t.mark(at + hop, gateway, 'work', requested.part, 'Sort ' + requested.key, 0)
			.gate = missing ? 'unwired' : 'forward';
		t.at(at + 2 * hop, () => {
			const actual = missing ? [] : bins.clone(key);
			const kit = inspectOrder([requested], actual);
			const detail = missing
				? 'Node.js 2 is unplugged'
				: (machine === service ? 'Node.js' : 'Node.js 2') + ' sent ' + (actual[0]?.key ?? 'nothing');
			if (!missing) {
				t.mark(t.now, machine, 'read', requested.part, detail, gateway);
				t.mark(t.now + hop, gateway, 'reply', requested.part, detail, machine).gate = 'return';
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
				{ request: requestSlip(at, 'Read', 'Blueprint', addressOf(requested)) },
			);
		});
	}
}

/** Inspect all orders. Only the first address and both regular orders appear as boxes in each wave. */
function rush(t: Trial, p: Plan, wave: NonNullable<Desk['wave']>, bins: Inventory, services?: Desk['services']) {
	const { links, orders, repeat, address, wanted } = wave;
	const regular = services
		? counterFor(p, wanted, services.counters)
		: { machine: service, key: wanted.key, missing: false };
	const redirectPath = { machine: service, key: address.key, missing: false };
	bins.put(address.key, address);
	const admitted = Math.min(p.rate ?? Infinity, links);
	const samples: { refused?: Mark; regular?: Mark; note: string } = {
		note: 'Each wave · ' + admitted + ' redirects admitted · ' + (links - admitted) + ' refused',
	};
	for (let w = 0; w < repeat; w++) {
		const at = 1000 + w * 1000;
		t.mark(
			at + hop,
			gateway,
			'work',
			address.part,
			admitted + ' redirects admitted · ' + (links - admitted) + ' refused',
			0,
		).gate = admitted === links ? 'forward' : admitted || orders ? 'split' : 'refuse';
		// Follow one actual refusal separately from the sampled successful
		// deliveries. Its tray never entered the service queue.
		if (!w && admitted < links) {
			const denied = t.mark(
				at + 2 * hop,
				0,
				'reply',
				address.part,
				'Redirect ' + (admitted + 1) + ' · NGINX refused before queue',
				gateway,
			);
			denied.stage = 'Refused';
			denied.request = requestSlip(at, 'Read', 'Package', addressOf(address));
			denied.order = inspectOrder([], []).order;
			samples.refused = denied;
		}
		for (let i = 0; i < admitted + orders; i++) {
			const redirect = i < admitted,
				item = redirect ? address : wanted;
			const { machine, key, missing } = redirect ? redirectPath : regular;
			const start = missing ? at + 2 * hop : t.lanes.reserve(machine, at + 2 * hop, 20);
			const done = start + (missing ? 0 : 20),
				elapsed = done + 2 * hop - at;
			const sampled = !i || !redirect;
			if (sampled && start > at + 2 * hop)
				t.mark(
					at + 2 * hop,
					machine,
					'wait',
					item.part,
					'Counter busy for ' + (start - at - 2 * hop) + ' ms',
					gateway,
					start,
				).waitingFor = 'read';
			t.at(start, () => {
				const kit = inspectOrder([item], missing ? [] : bins.clone(key), elapsed, 200);
				t.count(redirect ? 'redirects' : 'orders', Number(kit.slip.complete && !kit.slip.late));
				if (!sampled) return;
				const source = machine === service ? 'Node.js' : 'Node.js 2';
				const detail = missing
					? 'Node.js 2 is unplugged'
					: (redirect
							? 'Redirect capsule'
							: 'Ordered ' + item.key + ' · ' + source + ' sent ' + (kit.order.actual[0]?.key ?? 'nothing')) +
						' · ' +
						elapsed +
						' ms · ' +
						(start - at - 2 * hop) +
						' ms in line';
				if (!missing) {
					t.mark(start, machine, 'read', item.part, detail, gateway, done);
					t.mark(done + hop, gateway, 'reply', item.part, detail, machine).gate = 'return';
				}
				const result = t.mark(done + 2 * hop, 0, kit.slip.complete ? 'reply' : 'drop', item.part, detail, gateway);
				Object.assign(result, kit);
				result.request = requestSlip(at, 'Read', redirect ? 'Package' : 'Blueprint', addressOf(item));
				if (!w && !redirect) samples.regular = result;
			});
		}
	}
	return samples;
}

export function serve(load: Desk, p: Plan, seed: number, goals: readonly Goal[]): Receipt {
	const t = new Trial(seed);
	const bins = new PieceBins<Piece['key']>();
	for (const { part, key, revision, via } of load.rows) bins.put(key, { part, key, revision, via });
	if (load.services) {
		for (const item of load.services.counters) bins.put(item.key, item);
		route(t, p, load.services, bins);
	}
	const stamps = check(t, p, load, bins);
	const wave = load.wave && rush(t, p, load.wave, bins, load.services);
	const receipt = t.finish(goals, 1);
	const box = wave?.regular ?? stamps.changed ?? stamps.refused ?? receipt.marks.findLast((m) => m.slip);
	if (box) receipt.review = { box, note: wave?.note };
	const redirects = goals.findIndex(([key]) => key === 'redirects');
	if (wave?.refused && redirects >= 0) receipt.checks[redirects].focus = receipt.marks.indexOf(wave.refused);
	if (load.services) receipt.fitted = [{}, {}, {}, { offline: !p.second }];
	return receipt;
}
