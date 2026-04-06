import { describe, it, expect } from 'vitest';
import { Adapter } from '../adapter';
import type { Packet } from '../types';
import { ADAPTER_BUFFER_MAX } from '../types';

function makePacket(overrides: Partial<Packet> = {}): Packet {
	return {
		id: 'test-pkt',
		edgeId: 'e1',
		progress: 0,
		direction: 'forward',
		size: 1,
		meta: { userRequestId: 'ur-1', requestType: 'read_blog', purpose: 'request' },
		...overrides,
	};
}

describe('Adapter', () => {
	it('enqueueSend adds packet to buffer', () => {
		const adapter = new Adapter('10.0.0.1', 100);
		const pkt = makePacket();
		const result = adapter.enqueueSend(pkt);
		expect(result).toBe(true);
		expect(adapter.sendBufferDepth).toBe(1);
	});

	it('enqueueSend returns false when buffer full', () => {
		const adapter = new Adapter('10.0.0.1', 100);
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			expect(adapter.enqueueSend(makePacket({ id: `pkt-${i}` }))).toBe(true);
		}
		expect(adapter.sendBufferDepth).toBe(ADAPTER_BUFFER_MAX);
		expect(adapter.enqueueSend(makePacket({ id: 'overflow' }))).toBe(false);
		expect(adapter.sendBufferDepth).toBe(ADAPTER_BUFFER_MAX);
	});

	it('processSendTick returns packets up to byte budget', () => {
		// speed = 10 bytes/sec, tick = 1000ms => budget = 10 bytes
		const adapter = new Adapter('10.0.0.1', 10);
		// Enqueue 3 packets of size 4 each (total 12 bytes)
		adapter.enqueueSend(makePacket({ id: 'p1', size: 4 }));
		adapter.enqueueSend(makePacket({ id: 'p2', size: 4 }));
		adapter.enqueueSend(makePacket({ id: 'p3', size: 4 }));

		const sent = adapter.processSendTick(1000);
		// Budget = 10, can fit p1 (4) + p2 (4) = 8, but p3 (4) would be 12 > 10? No: 10-4=6, 6-4=2, 2<4 => stop
		expect(sent.length).toBe(2);
		expect(sent[0].id).toBe('p1');
		expect(sent[1].id).toBe('p2');
		expect(adapter.sendBufferDepth).toBe(1);
	});

	it('budget compounds: a large packet waits and gets sent after 2 ticks', () => {
		// speed = 5 bytes/sec, tick = 1000ms => budget per tick = 5 bytes
		const adapter = new Adapter('10.0.0.1', 5);
		adapter.enqueueSend(makePacket({ id: 'big', size: 8 }));

		// First tick: budget = 5, packet needs 8 => not sent
		const tick1 = adapter.processSendTick(1000);
		expect(tick1.length).toBe(0);
		expect(adapter.sendBufferDepth).toBe(1);

		// Second tick: budget = 5 + 5 = 10 (capped at speed=5? No — cap is this.speed=5)
		// Wait, the cap is Math.min(budget + increment, this.speed)
		// After tick1: budget = min(0 + 5, 5) = 5 (nothing sent, stays 5)
		// After tick2: budget = min(5 + 5, 5) = 5 — still capped at 5!
		// So with speed=5, the budget can never exceed 5 and an 8-byte packet can never send.
		// Let's use speed=10 instead: budget per tick of 500ms = 5, cap at 10.
		// Tick1 (500ms): budget = min(0+5, 10) = 5. 8 > 5 => not sent.
		// Tick2 (500ms): budget = min(5+5, 10) = 10. 8 <= 10 => sent! budget = 2.

		// Redo with correct parameters
		const adapter2 = new Adapter('10.0.0.1', 10);
		adapter2.enqueueSend(makePacket({ id: 'big2', size: 8 }));

		const t1 = adapter2.processSendTick(500); // budget = min(0+5, 10) = 5
		expect(t1.length).toBe(0);

		const t2 = adapter2.processSendTick(500); // budget = min(5+5, 10) = 10, 8 fits
		expect(t2.length).toBe(1);
		expect(t2[0].id).toBe('big2');
	});

	it('processRecvTick works independently of send (full duplex)', () => {
		const adapter = new Adapter('10.0.0.1', 10);

		// Load both send and recv buffers
		adapter.enqueueSend(makePacket({ id: 'send-1', size: 4 }));
		adapter.receiveFromWire(makePacket({ id: 'recv-1', size: 4 }));

		// Process only recv
		const received = adapter.processRecvTick(1000); // budget = 10
		expect(received.length).toBe(1);
		expect(received[0].id).toBe('recv-1');

		// Send buffer untouched
		expect(adapter.sendBufferDepth).toBe(1);
		expect(adapter.recvBufferDepth).toBe(0);

		// Now process send
		const sent = adapter.processSendTick(1000);
		expect(sent.length).toBe(1);
		expect(sent[0].id).toBe('send-1');
	});

	it('receiveFromWire returns false when recv buffer full', () => {
		const adapter = new Adapter('10.0.0.1', 100);
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			expect(adapter.receiveFromWire(makePacket({ id: `r-${i}` }))).toBe(true);
		}
		expect(adapter.recvBufferDepth).toBe(ADAPTER_BUFFER_MAX);
		expect(adapter.receiveFromWire(makePacket({ id: 'overflow' }))).toBe(false);
		expect(adapter.recvBufferDepth).toBe(ADAPTER_BUFFER_MAX);
	});
});

describe('Adapter — budget compounding', () => {
	it('budget accumulates across multiple ticks when no packets to send', () => {
		// speed = 20 bytes/sec, tick = 100ms => 2 bytes per tick, cap at 20
		const adapter = new Adapter('10.0.0.1', 20);

		// No packets in buffer — budget should accumulate
		adapter.processSendTick(100); // budget = min(0 + 2, 20) = 2
		adapter.processSendTick(100); // budget = min(2 + 2, 20) = 4
		adapter.processSendTick(100); // budget = min(4 + 2, 20) = 6

		// Now enqueue a packet of size 6 — should send immediately
		adapter.enqueueSend(makePacket({ id: 'p1', size: 8 }));
		const sent = adapter.processSendTick(100); // budget = min(6 + 2, 20) = 8, 8 fits
		expect(sent.length).toBe(1);
		expect(sent[0].id).toBe('p1');
	});

	it('budget caps at 1 second worth (speed value)', () => {
		// speed = 10 bytes/sec => cap is 10 bytes
		const adapter = new Adapter('10.0.0.1', 10);

		// Accumulate for many ticks without sending
		for (let i = 0; i < 50; i++) {
			adapter.processSendTick(1000); // each tick adds 10, but cap is 10
		}

		// Even after 50 seconds of ticks, budget should be capped at speed = 10
		// Enqueue packets to test: 10 bytes worth should send, but not more
		adapter.enqueueSend(makePacket({ id: 'p1', size: 4 }));
		adapter.enqueueSend(makePacket({ id: 'p2', size: 4 }));
		adapter.enqueueSend(makePacket({ id: 'p3', size: 4 }));

		// budget = 10 before this tick, plus min(10+10, 10) = 10 from the tick
		// Actually budget was already 10 from prior ticks; this tick: min(10 + 10, 10) = 10
		const sent = adapter.processSendTick(0); // tick of 0ms => no new budget
		// budget is 10. Can fit p1(4) + p2(4) = 8, remainder 2 < 4 for p3
		expect(sent.length).toBe(2);
		expect(adapter.sendBufferDepth).toBe(1);
	});

	it('sending a packet consumes the exact packet size from budget', () => {
		// speed = 100 bytes/sec, tick = 1000ms => budget = 100
		const adapter = new Adapter('10.0.0.1', 100);

		adapter.enqueueSend(makePacket({ id: 'p1', size: 1 }));
		adapter.enqueueSend(makePacket({ id: 'p2', size: 2 }));
		adapter.enqueueSend(makePacket({ id: 'p3', size: 4 }));

		const sent = adapter.processSendTick(1000);
		// budget = 100, sends 1 + 2 + 4 = 7, all fit
		expect(sent.length).toBe(3);

		// Remaining budget should be 100 - 7 = 93
		// Verify by sending a size-8 packet on a 0ms tick (no new budget added)
		adapter.enqueueSend(makePacket({ id: 'p4', size: 8 }));
		const sent2 = adapter.processSendTick(0);
		expect(sent2.length).toBe(1); // 93 >= 8
		expect(sent2[0].id).toBe('p4');
	});

	it('budget resets correctly after sending', () => {
		// speed = 8 bytes/sec, tick = 1000ms => budget per tick = 8, cap = 8
		const adapter = new Adapter('10.0.0.1', 8);

		adapter.enqueueSend(makePacket({ id: 'p1', size: 8 }));
		const sent = adapter.processSendTick(1000); // budget = 8, sends 8 => budget = 0
		expect(sent.length).toBe(1);

		// Budget should be 0 now. Next tick of 500ms => budget = min(0 + 4, 8) = 4
		adapter.enqueueSend(makePacket({ id: 'p2', size: 8 }));
		const sent2 = adapter.processSendTick(500); // budget = 4, 8 > 4 => can't send
		expect(sent2.length).toBe(0);

		const sent3 = adapter.processSendTick(500); // budget = min(4 + 4, 8) = 8, 8 fits
		expect(sent3.length).toBe(1);
		expect(sent3[0].id).toBe('p2');
	});
});

describe('Adapter — mixed packet sizes', () => {
	it('small packets (size 1) drain faster than large packets (size 8)', () => {
		// speed = 4 bytes/sec, tick = 1000ms => budget = 4 per tick
		const adapterSmall = new Adapter('10.0.0.1', 4);
		const adapterLarge = new Adapter('10.0.0.2', 4);

		// Enqueue 4 small packets (total 4 bytes)
		for (let i = 0; i < 4; i++) {
			adapterSmall.enqueueSend(makePacket({ id: `s-${i}`, size: 1 }));
		}
		// Enqueue 4 large packets (total 32 bytes)
		for (let i = 0; i < 4; i++) {
			adapterLarge.enqueueSend(makePacket({ id: `l-${i}`, size: 8 }));
		}

		// One tick: small adapter drains all 4, large adapter drains 0
		// (budget = 4, 8 > 4 for large)
		const sentSmall = adapterSmall.processSendTick(1000);
		const sentLarge = adapterLarge.processSendTick(1000);

		expect(sentSmall.length).toBe(4);
		expect(sentLarge.length).toBe(0);
	});

	it('large packet waits until budget accumulates enough', () => {
		// speed = 10 bytes/sec, tick = 250ms => 2.5 bytes per tick, cap = 10
		const adapter = new Adapter('10.0.0.1', 10);
		adapter.enqueueSend(makePacket({ id: 'big', size: 8 }));

		// Tick 1: budget = 2.5, can't send 8
		expect(adapter.processSendTick(250).length).toBe(0);
		// Tick 2: budget = 5.0, can't send 8
		expect(adapter.processSendTick(250).length).toBe(0);
		// Tick 3: budget = 7.5, can't send 8
		expect(adapter.processSendTick(250).length).toBe(0);
		// Tick 4: budget = 10.0 (capped), can send 8
		const sent = adapter.processSendTick(250);
		expect(sent.length).toBe(1);
		expect(sent[0].id).toBe('big');
	});

	it('after large packet drains, remaining budget can send small packets', () => {
		// speed = 20 bytes/sec, tick = 1000ms => budget = 20
		const adapter = new Adapter('10.0.0.1', 20);

		adapter.enqueueSend(makePacket({ id: 'big', size: 8 }));
		adapter.enqueueSend(makePacket({ id: 'small1', size: 1 }));
		adapter.enqueueSend(makePacket({ id: 'small2', size: 2 }));
		adapter.enqueueSend(makePacket({ id: 'small3', size: 4 }));

		const sent = adapter.processSendTick(1000); // budget = 20
		// 8 + 1 + 2 + 4 = 15, all fit in 20
		expect(sent.length).toBe(4);
		expect(sent.map((p) => p.id)).toEqual(['big', 'small1', 'small2', 'small3']);
	});

	it('interleaved sizes: 1, 8, 2, 4 in send buffer', () => {
		// speed = 12 bytes/sec, tick = 1000ms => budget = 12
		const adapter = new Adapter('10.0.0.1', 12);

		adapter.enqueueSend(makePacket({ id: 'a', size: 1 }));
		adapter.enqueueSend(makePacket({ id: 'b', size: 8 }));
		adapter.enqueueSend(makePacket({ id: 'c', size: 2 }));
		adapter.enqueueSend(makePacket({ id: 'd', size: 4 }));

		const sent = adapter.processSendTick(1000);
		// budget = 12. Sends a(1) => 11, b(8) => 3, c(2) => 1, d(4) > 1 => stop
		expect(sent.length).toBe(3);
		expect(sent.map((p) => p.id)).toEqual(['a', 'b', 'c']);
		expect(adapter.sendBufferDepth).toBe(1); // 'd' remains
	});
});

describe('Adapter — stress test', () => {
	it('fill buffer to exactly ADAPTER_BUFFER_MAX', () => {
		const adapter = new Adapter('10.0.0.1', 100);
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			expect(adapter.enqueueSend(makePacket({ id: `pkt-${i}`, size: 1 }))).toBe(true);
		}
		expect(adapter.sendBufferDepth).toBe(ADAPTER_BUFFER_MAX);
	});

	it('one more packet returns false after filling to max', () => {
		const adapter = new Adapter('10.0.0.1', 100);
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			adapter.enqueueSend(makePacket({ id: `pkt-${i}`, size: 1 }));
		}
		expect(adapter.enqueueSend(makePacket({ id: 'overflow' }))).toBe(false);
		expect(adapter.sendBufferDepth).toBe(ADAPTER_BUFFER_MAX);
	});

	it('drain all packets over many ticks', () => {
		// speed = 2 bytes/sec, tick = 1000ms => 2 bytes per tick, cap = 2
		// Each packet is size 1, so 2 packets per tick
		const adapter = new Adapter('10.0.0.1', 2);
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			adapter.enqueueSend(makePacket({ id: `pkt-${i}`, size: 1 }));
		}

		let totalDrained = 0;
		let tickCount = 0;
		while (adapter.sendBufferDepth > 0) {
			const sent = adapter.processSendTick(1000);
			totalDrained += sent.length;
			tickCount++;
			// Safety: prevent infinite loop in case of bug
			if (tickCount > 1000) break;
		}

		expect(totalDrained).toBe(ADAPTER_BUFFER_MAX);
		expect(adapter.sendBufferDepth).toBe(0);
		// With 2 per tick, should take exactly 16 ticks for 32 packets
		expect(tickCount).toBe(ADAPTER_BUFFER_MAX / 2);
	});

	it('buffer accepts new packets after draining', () => {
		const adapter = new Adapter('10.0.0.1', 1000);
		// Fill to max
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			adapter.enqueueSend(makePacket({ id: `pkt-${i}`, size: 1 }));
		}
		expect(adapter.enqueueSend(makePacket({ id: 'overflow' }))).toBe(false);

		// Drain everything in one tick (huge speed)
		const sent = adapter.processSendTick(1000);
		expect(sent.length).toBe(ADAPTER_BUFFER_MAX);
		expect(adapter.sendBufferDepth).toBe(0);

		// Should accept packets again
		expect(adapter.enqueueSend(makePacket({ id: 'new-1' }))).toBe(true);
		expect(adapter.sendBufferDepth).toBe(1);
	});

	it('rapid enqueue/drain cycles do not leak', () => {
		const adapter = new Adapter('10.0.0.1', 100);

		for (let cycle = 0; cycle < 100; cycle++) {
			// Enqueue some packets
			const count = (cycle % 5) + 1;
			for (let i = 0; i < count; i++) {
				adapter.enqueueSend(makePacket({ id: `c${cycle}-p${i}`, size: 1 }));
			}

			// Drain all
			const sent = adapter.processSendTick(1000); // budget = 100, plenty
			expect(sent.length).toBe(count);
			expect(adapter.sendBufferDepth).toBe(0);
		}

		// After 100 cycles, buffer should be completely empty
		expect(adapter.sendBufferDepth).toBe(0);
	});
});

describe('Adapter — recv buffer', () => {
	it('receiveFromWire adds to recv buffer', () => {
		const adapter = new Adapter('10.0.0.1', 100);
		expect(adapter.recvBufferDepth).toBe(0);

		adapter.receiveFromWire(makePacket({ id: 'r1' }));
		expect(adapter.recvBufferDepth).toBe(1);

		adapter.receiveFromWire(makePacket({ id: 'r2' }));
		expect(adapter.recvBufferDepth).toBe(2);
	});

	it('processRecvTick drains recv buffer independently of send', () => {
		const adapter = new Adapter('10.0.0.1', 10);

		// Load both buffers
		adapter.enqueueSend(makePacket({ id: 'send-1', size: 4 }));
		adapter.enqueueSend(makePacket({ id: 'send-2', size: 4 }));
		adapter.receiveFromWire(makePacket({ id: 'recv-1', size: 2 }));
		adapter.receiveFromWire(makePacket({ id: 'recv-2', size: 2 }));

		// Process only recv
		const received = adapter.processRecvTick(1000); // budget = 10
		expect(received.length).toBe(2);
		expect(received[0].id).toBe('recv-1');
		expect(received[1].id).toBe('recv-2');
		expect(adapter.recvBufferDepth).toBe(0);

		// Send buffer should be completely untouched
		expect(adapter.sendBufferDepth).toBe(2);

		// Process only send
		const sent = adapter.processSendTick(1000);
		expect(sent.length).toBe(2);
		expect(adapter.sendBufferDepth).toBe(0);
	});

	it('recv buffer full returns false from receiveFromWire', () => {
		const adapter = new Adapter('10.0.0.1', 100);
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			expect(adapter.receiveFromWire(makePacket({ id: `r-${i}` }))).toBe(true);
		}
		expect(adapter.recvBufferDepth).toBe(ADAPTER_BUFFER_MAX);

		const result = adapter.receiveFromWire(makePacket({ id: 'one-more' }));
		expect(result).toBe(false);
		expect(adapter.recvBufferDepth).toBe(ADAPTER_BUFFER_MAX);
	});

	it('recv and send can both be full simultaneously', () => {
		const adapter = new Adapter('10.0.0.1', 100);

		// Fill send buffer
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			adapter.enqueueSend(makePacket({ id: `s-${i}` }));
		}
		// Fill recv buffer
		for (let i = 0; i < ADAPTER_BUFFER_MAX; i++) {
			adapter.receiveFromWire(makePacket({ id: `r-${i}` }));
		}

		expect(adapter.sendBufferDepth).toBe(ADAPTER_BUFFER_MAX);
		expect(adapter.recvBufferDepth).toBe(ADAPTER_BUFFER_MAX);

		// Both should reject new packets
		expect(adapter.enqueueSend(makePacket({ id: 'extra-s' }))).toBe(false);
		expect(adapter.receiveFromWire(makePacket({ id: 'extra-r' }))).toBe(false);

		// Drain send only
		const sent = adapter.processSendTick(10000);
		expect(sent.length).toBe(ADAPTER_BUFFER_MAX);
		expect(adapter.sendBufferDepth).toBe(0);
		// Recv still full
		expect(adapter.recvBufferDepth).toBe(ADAPTER_BUFFER_MAX);

		// Drain recv
		const received = adapter.processRecvTick(10000);
		expect(received.length).toBe(ADAPTER_BUFFER_MAX);
		expect(adapter.recvBufferDepth).toBe(0);
	});
});
