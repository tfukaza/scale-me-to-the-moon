import type { Arrival, DatabaseScenario, Expected, Slot, Wave } from './rules';
import type { Row } from '../../game/resources/rows';

const accepted: Expected = { status: 'accepted' }, declined: Expected = { status: 'declined' };
function request(at: number, id: string, op: string, input: Row, expect: Expected, incident: string): Arrival {
	return { at, id, op, input, expect, incident };
}
const timing: Slot = { id: 'check', label: 'Check at', options: [
	['read', 'Server read'], ['commit', 'Database commit'],
] };
const auctionRow = (auctionId: string, closesAt = 5000) => ({ auctionId, highBid: 60, winner: '—', closesAt });
const bid = (at: number, auctionId: string, amount: number, bidder: string, expect: Expected, incident: string) =>
	request(at, bidder + '-' + auctionId + '-' + at, 'Bid', { auctionId, amount, bidder }, expect, incident);
export function auctionWave(rush: boolean, closing = rush): Wave {
	const initial = [auctionRow('Luna')], arrivals = [
		{ ...bid(600, 'Luna', 80, 'Ada', accepted, 'Two bids for Luna'), announce: true },
		bid(610, 'Luna', 70, 'Bo', declined, 'Two bids for Luna'),
		bid(2400, 'Luna', 95, 'Cy', accepted, 'Final bid'),
	];
	const final: Row[] = [{ auctionId: 'Luna', highBid: 95, winner: 'Cy' }];
	if (rush) {
		for (let i = 0; i < 18; i++) {
			const key = 'Lot ' + (i + 1);
			initial.push(auctionRow(key));
			arrivals.push({ ...bid(3200 + i * 5, key, 75, 'Sol', accepted, 'Closing rush'), announce: i === 0 });
			final.push({ auctionId: key, highBid: 75, winner: 'Sol' });
		}
		for (let i = 0; i < 3; i++)
			arrivals.push(bid(3250 + i * 50, 'Luna', 100 + i, 'Mira', accepted, 'Hot lot'));
		for (let i = 0; i < 3; i++)
			arrivals.push(bid(3250 + i * 10, 'Luna', 96 + i, 'Sol', declined, 'Overlapping lower bids'));
		final[0] = { auctionId: 'Luna', highBid: 102, winner: 'Mira' };
		if (closing) {
			const closed: Expected = { status: 'declined', reason: 'closed' };
			arrivals.push({ ...bid(4980, 'Luna', 150, 'Bo', closed, 'In flight at closing'), traceDecision: true });
			arrivals.push({ ...bid(5030, 'Luna', 150, 'Bo', closed, 'After closing'), traceDecision: true });
		}
	}
	return { name: rush ? 'Going once' : 'Two bids', objective: rush ? 'Close on time through the bidding rush.' : 'Keep the highest bid and its bidder together.', initial, arrivals, final };
}
const opening = auctionWave(false);
const auction: DatabaseScenario = {
	id: 'auction-night', number: '08', name: 'Auction Night', client: 'Lunar Lots', storeName: 'Bid book',
	roles: { Bid: 'Bidder' }, sampleMs: 50, progressVersion: 3,
	bids: {
		operation: 'Bid', bidder: 'bidder', amount: 'amount', winner: 'winner',
		highBid: 'highBid', closesAt: 'closesAt', closing: ['closing', 'on'],
	},
	variants: {
		race: {},
		rush: { waves: [opening, auctionWave(true, false)], showStorageBudget: true },
		closing: { showClosing: true, observeUntilMs: 6000 },
	},
	description: 'Keep the winning bid as rival bidders race the closing bell.', promise: 'The highest bid committed before the bell wins.',
	fields: { auctionId: 'string', highBid: 'number', winner: 'string', closesAt: 'number' },
	request: { auctionId: 'string', amount: 'number', bidder: 'string' }, idField: 'auctionId',
	slots: [timing, { id: 'queue', label: 'Service queue', unlock: 1, options: [['none','Independent servers'], ['single','One queue'], ['perKey','Per auction'], ['field:bidder','Per bidder']] },
		{ id: 'closing', label: 'Closing condition', unlock: 1, options: [['off','Any time'], ['on','clock < closesAt']] }],
	operations: { Bid: { kind: 'write', key: 'auctionId', timing: 'check', queueSlot: 'queue', rejectKnownFailures: true,
		when: [{ left: 'request.amount', op: '>', right: 'row.highBid' },
			{ left: 'clock', op: '<', right: 'row.closesAt', when: ['closing','on'] }],
		set: { highBid: 'request.amount', winner: 'request.bidder' } } },
	waves: [opening, auctionWave(true)],
};

const seatRow = (seatId: string) => ({ seatId, holdId: '—', customer: '—', expiresAt: 0, sold: false });
const seatRequest = (at: number, op: string, holdId: string, customer: string, expiresAt: number, expect: Expected, incident: string, seatId = 'A1') =>
	request(at, op + '-' + holdId + '-' + at, op, { seatId, holdId, customer, expiresAt }, expect, incident);
function seatWave(reassignment: boolean): Wave {
	const arrivals = [{ ...seatRequest(600, 'Hold', 'H1', 'Ada', 1800, accepted, 'One seat, two buyers'), announce: true },
		seatRequest(610, 'Hold', 'H2', 'Bo', 2500, declined, 'One seat, two buyers')];
	if (reassignment) arrivals.push(
		{ ...seatRequest(2000, 'Hold', 'H3', 'Bo', 4500, accepted, 'Reassigned hold'), announce: true },
		seatRequest(2700, 'Checkout', 'H1', 'Bo', 1800, declined, 'Reassigned hold'),
		{ ...seatRequest(3200, 'Checkout', 'H3', 'Ada', 4500, declined, 'Hold ownership'), announce: true },
		seatRequest(3300, 'Checkout', 'H3', 'Bo', 4500, accepted, 'Reassigned hold'),
		{ ...seatRequest(600, 'Hold', 'H4', 'Cy', 2040, accepted, 'Expiry boundary', 'B7'), announce: true },
		seatRequest(2000, 'Checkout', 'H4', 'Cy', 2040, declined, 'Expiry boundary', 'B7'));
	else arrivals.push({ ...seatRequest(1400, 'Checkout', 'H1', 'Ada', 1800, accepted, 'Seat receipt'), announce: true });
	return { name: reassignment ? 'Abandoned checkout' : 'Doors open', objective: reassignment ? 'Honor only the current, unexpired hold.' : 'Give the last seat to exactly one buyer.',
		initial: reassignment ? [seatRow('A1'), seatRow('B7')] : [seatRow('A1')], arrivals,
		final: [{ seatId: 'A1', sold: true, customer: reassignment ? 'Bo' : 'Ada' }, ...(reassignment ? [{ seatId: 'B7', sold: false }] : [])] };
}
const seats: DatabaseScenario = {
	id: 'last-seat', number: '09', name: 'Last Seat', client: 'Orbit Hall', storeName: 'Box office', engine: 'mysql',
	roles: { Hold: 'Seat holder', Checkout: 'Ticket buyer' },
	description: 'Release abandoned seats and honor the right checkout.', promise: 'One sale to the current holder.',
	fields: { seatId: 'string', holdId: 'string', customer: 'string', expiresAt: 'number', sold: 'boolean' },
	request: { seatId: 'string', holdId: 'string', customer: 'string', expiresAt: 'number' }, idField: 'seatId',
	slots: [timing, { id: 'owner', label: 'Match checkout by', unlock: 1, options: [['seatId','Seat ID'], ['holdId','Seat + hold ID']] },
		{ id: 'expiry', label: 'Checkout deadline', unlock: 1, options: [['off','None'], ['on','clock < expiresAt']] }],
	operations: {
		Hold: { kind: 'write', key: 'seatId', timing: 'check', when: [{ left: 'row.sold', op: '=', right: false }, { left: 'row.expiresAt', op: '<=', right: 'clock' }],
			set: { holdId: 'request.holdId', customer: 'request.customer', expiresAt: 'request.expiresAt' } },
		Checkout: { kind: 'write', key: 'seatId', when: [{ left: 'row.sold', op: '=', right: false },
			{ left: 'row.$owner', op: '=', right: 'request.$owner' },
			{ left: 'row.customer', op: '=', right: 'request.customer' },
			{ left: 'clock', op: '<', right: 'row.expiresAt', when: ['expiry','on'] }], set: { sold: true, customer: 'request.customer' } },
	}, waves: [seatWave(false), seatWave(true)],
};

function checkoutWave(overlap: boolean): Wave {
	const pay = (at: number, attemptId: string, purchaseId: string, amount: number, receiptId: string, incident: string, expect: Expected): Arrival =>
		request(at, attemptId, 'Charge', { attemptId, purchaseId, amount, receiptId, customerId: 'Ada' }, expect, incident);
	const receipt = (id: string): Expected => ({ status: 'accepted', result: [id] });
	const first = pay(600, 'A1', 'P1', 30, 'R1', 'Lost reply', receipt('R1'));
	first.lost = true; first.logicalId = 'purchase-1';
	const retry = pay(690, 'A2', 'P1', 30, 'R2', 'Lost reply', receipt('R1'));
	retry.logicalId = 'purchase-1';
	const arrivals = [first, retry, pay(1800, 'A3', 'P2', 30, 'R3', 'Second purchase', receipt('R3'))];
	const final = [{ purchaseId: 'P1', amount: 30, receiptId: 'R1' }, { purchaseId: 'P2', amount: 30, receiptId: 'R3' }];
	if (overlap) {
		arrivals.push(
			{ ...pay(2500, 'A4', 'P3', 15, 'R4', 'Overlapping attempts', receipt('R4')), logicalId: 'purchase-3' },
			{ ...pay(2510, 'A5', 'P3', 15, 'R5', 'Overlapping attempts', receipt('R4')), logicalId: 'purchase-3' },
			{ ...pay(2800, 'A7', 'P3', 15, 'R7', 'Delayed retry', receipt('R4')), logicalId: 'purchase-3' },
			pay(3500, 'A6', 'P3', 90, 'R6', 'Changed amount', { status: 'conflict' }));
		final.push({ purchaseId: 'P3', amount: 15, receiptId: 'R4' });
	}
	return { name: overlap ? 'In flight' : 'Receipt missing', objective: overlap ? 'Catch conflicting retries and return the original receipt.' : 'Charge each purchase once, even when a reply is lost.',
		initial: [], arrivals, final, exactCount: final.length };
}
const checkout: DatabaseScenario = {
	id: 'checkout-retries', number: '10', name: 'Checkout Retries', client: 'Station Market', storeName: 'Purchase ledger', engine: 'mysql',
	roles: { Charge: 'Shopper' },
	description: 'Recover lost receipts without charging a customer twice.', promise: 'One charge and receipt per purchase.',
	fields: { key: 'string', purchaseId: 'string', customerId: 'string', amount: 'number', receiptId: 'string' },
	request: { purchaseId: 'string', customerId: 'string', attemptId: 'string', amount: 'number', receiptId: 'string' }, idField: 'key',
	slots: [{ id: 'identity', label: 'Receipt key', options: [['attemptId','Attempt ID'], ['customerId','Customer ID'], ['purchaseId','Purchase ID']] },
		{ id: 'match', label: 'Compare on retry', unlock: 1, options: [['customerId','Customer'], ['amount','Amount + customer']] }],
	operations: { Charge: { kind: 'receipt', key: '$identity', set: { purchaseId: 'request.purchaseId', amount: 'request.amount',
		customerId: 'request.customerId', receiptId: 'request.receiptId' }, match: ['customerId','$match'], result: 'receiptId' } },
	waves: [checkoutWave(false), checkoutWave(true)],
};

const order = [{ field: 'sentAt', descending: true }, { field: 'messageId', descending: true }];
function chatWave(busy: boolean): Wave {
	const times = [80,90,99,99,99,100];
	const row = (i: number, sentAt: number, channel = 'Lobby') => ({ messageId: 'm' + String(i).padStart(4,'0'), channel, sentAt, sequence: i });
	const older = busy ? Array.from({ length: 114 }, (_, i) => row(i + 7, -i)) : [];
	const original = [...times.map((time, i) => row(i + 1, time)).reverse(), ...older];
	const initial = [...original];
	if (busy) for (let i = 200; i < 1200; i++) initial.push(row(i, i, 'Room ' + (i % 15)));
	const page = (at: number, id: string, result: string[], incident: string): Arrival =>
		request(at, id, 'Page', { channel: 'Lobby', reader: 'Ada' }, { status: 'page', result }, incident);
	const arrivals: Arrival[] = [];
	for (let i = 0; i < original.length; i += 3) {
		const p = page(i ? 1900 + i * 40 : 600, 'page-' + i, original.slice(i, i + 3).map(r => r.messageId),
			i < 6 ? 'Page boundary' : 'Older messages');
		if (i) p.after = 'page-' + (i - 3);
		arrivals.push(p);
	}
	if (busy) {
		const lastPage = arrivals.at(-1)!.id;
		arrivals.push(request(1250, 'late', 'Post', { ...row(2001, 95), sequence: 2 }, accepted, 'Incoming messages'),
			request(1350, 'live', 'Post', row(2002, 110), accepted, 'Incoming messages'));
		const refresh = page(7200, 'refresh', ['m2002','m0006','m0005'], 'Refresh');
		refresh.after = lastPage;
		refresh.refresh = true; arrivals.push(refresh);
	}
	return { name: busy ? 'Live channel' : 'Same millisecond', objective: busy ? 'Read the opening history in order while new messages arrive.' : 'Deliver both pages without skipping a message.',
		initial, arrivals, final: [], exactCount: initial.length + (busy ? 2 : 0) };
}
const chat: DatabaseScenario = {
	id: 'chat-catch-up', number: '11', name: 'Chat Catch-up', client: 'Moon Chat', storeName: 'Message archive',
	roles: { Page: 'Chat reader', Post: 'Chat author' },
	description: 'Page through a live channel using the records committed when reading began. Refresh to include later commits.', promise: 'Stable, complete chat history.',
	fields: { messageId: 'string', channel: 'string', sentAt: 'number', sequence: 'number' },
	request: { messageId: 'string', channel: 'string', sentAt: 'number', sequence: 'number', reader: 'string' }, idField: 'messageId',
	group: '$group', order, orderedSlot: 'ordered',
	slots: [{ id: 'cursor', label: 'Resume after', options: [['1','Sent time'], ['2','Sent time + message ID']] },
		{ id: 'group', label: 'Partition by', unlock: 1, options: [['messageId','Message ID'], ['channel','Channel']] },
		{ id: 'ordered', label: 'Index order', unlock: 1, options: [['off','Message ID'], ['on','Sent time + message ID']] }],
	operations: { Page: { kind: 'page', group: 'channel', session: 'reader', cursorSlot: 'cursor', order, limit: 3 },
		Post: { kind: 'write', key: 'messageId', set: { channel: 'request.channel', sentAt: 'request.sentAt', sequence: 'request.sequence' } } },
	waves: [chatWave(false), chatWave(true)],
};
export const databaseScenarios = [auction, seats, checkout, chat];
export const winKey = (id: string) =>
	'moon-campaign-v3:field:' + id + '-won-v' + (databaseScenarios.find(d => d.id === id)?.progressVersion ?? 2);
