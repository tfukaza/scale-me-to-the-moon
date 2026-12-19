import { refundPads, runRefundWorkflow, type RefundLoad, type RefundPolicy } from '../../game/resources/refund-workflow';
import { deck, fit, socket, type Port } from './fitting';
import { profileGoal, type Scenario } from './scenario';
import type { Application, OrderCard, Receipt } from './types';

const { client, desk, stock, broker, worker, settlement, ledger } = refundPads;
const pins = socket<RefundPolicy>();
const pads = deck(['client', 'Crews'], ['app', 'Parts desk', 'nodejs'], ['store', 'Reservations', 'postgresql'],
	['queue', 'RabbitMQ', 'rabbitmq'], ['worker', 'Refund worker', 'celery'],
	['app', 'Settlement office', 'nodejs'], ['store', 'Settlement ledger', 'postgresql']);
const links = [[client, desk], [desk, stock], [desk, broker], [broker, worker], [worker, stock],
	[worker, settlement], [settlement, ledger]] as const;
const sockets: readonly Port<RefundPolicy>[] = [
	pins(stock, 'atomic', 'Write boundary', 'Release the nozzle and record the cancellation as one transaction or as separate writes.',
		['Separate writes', false], ['Transaction', true]),
	pins(desk, 'recovery', 'Refund handoff', 'A direct publish happens once. A relay can reopen the outbox or scan for cancellations still owed a refund.',
		['Publish once', 'publish'], ['Relay outbox', 'outbox'], ['Scan pending', 'pending']),
	pins(worker, 'key', 'Settlement key', 'The settlement office uses this field to recognize another attempt at the same refund.',
		['Attempt', 'attempt'], ['Booking', 'booking'], ['Cancellation line', 'effect']),
	pins(broker, 'ack', 'Acknowledgement', 'Keep a delivery until the worker confirms its durable result, or discard it at pickup.',
		['On pickup', 'handoff'], ['After confirmation', 'commit']),
	pins(worker, 'retryMs', 'Retry spacing', 'A worker has four deliveries to get a receipt. The delay begins when an attempt ends without confirmation.',
		['100 ms', 100], ['300 ms', 300], ['800 ms', 800]),
	pins(worker, 'checkStatus', 'On retry', 'Repeat the refund request, or ask for the original receipt before trying another write.',
		['Reissue', false], ['Check first', true]),
];

const defaults: RefundPolicy = { atomic: false, recovery: 'publish', key: 'attempt', ack: 'handoff', retryMs: 100, checkStatus: false };
const reservations: RefundLoad['reservations'] = [
	{ serial: 17, booking: 82, pilot: 'Rae', deposit: 20 },
	{ serial: 18, booking: 82, pilot: 'Rae', deposit: 20 },
	{ serial: 19, booking: 83, pilot: 'Mira', deposit: 20 },
	{ serial: 20, booking: 84, pilot: 'Ivo', deposit: 20 },
];
const first: RefundLoad = {
	reservations, charges: { 82: 60, 83: 40, 84: 40 }, duration: 9000, wait: 6000,
	cancel: [{ at: 1000, serial: 17 }, { at: 1260, serial: 17 }], pickup: [{ at: 1650, serial: 17, pilot: 'Bo' }],
	abort: [1045, 1200],
};
const restart: RefundLoad = { ...first, cancel: [first.cancel[0]], abort: undefined, deskRestart: [1090, 1460], resumeStatusAt: 1500 };
function losses(outbound: number, inbound: number) {
	return [{ from: String(worker), to: String(settlement), probability: outbound },
		{ from: String(settlement), to: String(worker), probability: inbound }];
}
const missing: RefundLoad = {
	...restart, cancel: [...restart.cancel, { at: 2300, serial: 19 }],
	linkLoss: losses(0.4, 0.3),
};
const cutoff: RefundLoad = {
	...missing, cancel: [...missing.cancel, { at: 1650, serial: 17 }, { at: 1900, serial: 18 }, { at: 2380, serial: 20 }],
	pickup: [...missing.pickup, { at: 2600, serial: 18, pilot: 'Bo' }],
	linkLoss: losses(0.4, 0.3), workerRestart: [1566, 1810],
};

interface Card extends OrderCard {
	readonly sockets: readonly Port<RefundPolicy>[];
	readonly load: RefundLoad;
	readonly refunds: number;
	readonly pickupCount: number;
	readonly callBudget?: number;
}

function measure(card: Application<Card>, settings: readonly number[], seed: number): Receipt {
	const result = runRefundWorkflow(card.load, fit(defaults, card.sockets, settings), seed);
	return {
		duration: card.load.duration, marks: result.marks, clients: result.clients,
		stops: result.marks.flatMap((mark, index) => mark.deliverySummary || mark.loss || mark.op === 'off' ? [index] : []),
		checks: [
			{ name: 'Nozzles picked up', value: result.pickups, target: card.pickupCount },
			{ name: 'Partial cancellations', value: result.partial, target: 0, max: true },
			{ name: 'Correct refunds', value: result.settled, target: card.refunds },
			{ name: 'Extra refunds', value: result.duplicates, target: 0, max: true },
			{ name: 'Confirmations by cutoff', value: result.confirmations, target: card.refunds },
			...(card.callBudget === undefined ? [] : [{ name: 'Provider calls', value: result.providerCalls, target: card.callBudget, max: true }]),
		],
	};
}

function goal(position: number, title: string, brief: string, lesson: string, load: RefundLoad,
	start: readonly number[], refunds: number, followup?: string, callBudget?: number) {
	return profileGoal(measure, {
		id: 'nozzle-reservations', goal: position, pads, links, sockets, cargo: 'order', title, brief, lesson, load, start,
		refunds, pickupCount: load.pickup.length, callBudget,
	}, followup);
}

export const nozzleReservations: Scenario = {
	id: 'nozzle-reservations', rank: 'Senior', title: 'The spare nozzle',
	premise: 'At Meridian Launch Works, Rae prepaid $60 for two nozzle deposits and a bench fee. Free a cancelled nozzle for Bo and get each $20 deposit back to Rae once.',
	goals: [
		goal(1, 'Back on the shelf', 'Cancel nozzle 17. A database interruption arrives during the first write. Rae retries. Give Bo nozzle 17 and confirm Rae’s $20 refund within 6 s, with no partial cancellation.',
			'Follow the first interruption on the stock ledger. Which change was already visible when the write stopped? Compare the same incident with the other write boundary.', first, [0, 0, 0, 1, 0, 0], 1),
		goal(2, 'The desk restarts', 'The cancellation commits just before the desk restarts. Rae checks the booking but never submits another cancellation. Bo still needs the nozzle and Rae needs her confirmation.',
			'A local commit can survive while its job never reaches the broker. Look for a pending record and a process that can pick it up.', restart, [1, 0, 0, 1, 0, 0], 1,
			'Rae no longer retries the cancellation. Recover the refund the desk already owes.'),
		goal(3, 'The missing answer', 'Rae and Mira each need one $20 refund. The settlement link can drop a request or its reply. Keep the pickup and receipt promises.',
			'Compare the worker’s timeout with the settlement ledger. A repeat can safely retrieve a receipt only when it identifies the original effect.', missing, [1, 1, 0, 1, 0, 0], 2,
			'The settlement link is unreliable in both directions.'),
		goal(4, 'Two refunds before cutoff', 'Rae cancels both reservations, and Mira and Ivo cancel one each. One cancellation repeats and a worker restarts. Deliver both pickups and all four confirmations using at most 12 provider calls.',
			'The two deposits share a booking. Follow each cancellation separately and check which effects the replacement worker can recover.', cutoff, [1, 1, 2, 1, 0, 0], 4,
			'Rae cancels the second nozzle too. Both refunds are owed on the same booking.', 12),
	],
};
