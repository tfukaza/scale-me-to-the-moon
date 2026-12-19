import { bindBoard, type Shift } from './catalog';
import { runPool, type PoolCard } from './pool-run';
import type { Pad, Socket } from './types';

// One continuous deck. Room boundaries constrain the sockets that are offered,
// never the duration of a trip or the amount of work in an encoder.
const feeds = 'ABCDEFGH';
const installed = [6, 6, 5, 5, 6, 5, 7, 4];
const pads: Pad[] = [];
const anchors: { x: number; y: number }[] = [];
const sockets: Socket[] = [];
const start: number[] = [];
function pin(socket: Socket, connected: boolean) {
	start.push(Number(connected));
	return sockets.push(socket) - 1;
}

const sites = Array.from(feeds, (letter, i) => {
	function site(kind: Pad['kind'], equipment: Pad['equipment'], name: string, x: number, y: number) {
		anchors.push({ x: i % 2 ? 1248 - x : x, y: Math.floor(i / 2) * 672 + y });
		return pads.push({ kind, equipment, name }) - 1;
	}
	return {
		queue: site('queue', 'rabbitmq', 'RabbitMQ ' + letter, 504, 324),
		store: site('store', 's3', 'S3 ' + letter, 312, 324),
		workers: Array.from({ length: 7 }, (_, n) =>
			site('worker', 'ffmpeg', 'FFmpeg ' + letter + (n + 1), 120 + (n % 3) * 192, n < 3 ? 128 : n < 6 ? 576 : 324)),
	};
});

const pools = sites.map(({ queue, store, workers }, i) => ({
	queue, store,
	lanePin: pin({
		pad: store, dial: true, title: 'Upload lanes ' + feeds[i],
		options: ['1 lane', '2 lanes'],
		help: 'One write takes 12 ms. A second lane accepts another write at the same time for $4/hr.',
	}, i === 0 || i === 6),
	workers: workers.map((pad, n) => {
		function fiber(jack: number, connected: boolean, subscriptionRent = 0) {
			return pin({
				pad, jack, subscriptionRent, construction: 'source', title: pads[jack].name, options: ['Unplugged', 'Connected'],
				help: jack === store ? 'Send finished clips to storage.' : 'Take clips from this camera.',
			}, connected);
		}
		return {
			pad,
			localPin: fiber(queue, n < installed[i]),
			helpPin: fiber(sites[i ^ 1].queue, i === 1 && n === 2, 1),
			outPin: fiber(store, n < installed[i]),
		};
	}),
}));

export const eclipseRelay: PoolCard = {
	id: 'eclipse-relay', goal: 1, title: 'Eclipse relay',
	promise: 'Two live cuts · 96 clips each · 272 ms per cut',
	brief: 'Eight cameras film the eclipse for Umbra TV. Save every clip from both cuts in S3 within 272 ms of its release. ' +
		'Cuts start at 0 and 600 ms. Each camera shows its two clip counts in order. ' +
		'Place FFmpeg on an empty pad. Cable it to RabbitMQ and its own S3. A subscription to the paired camera costs $1/hr. It lets an idle encoder help that feed after local work runs out. ' +
		'Pickup takes 4 ms, encoding 100 ms and delivery 4 ms. An encoder can take another clip while S3 writes for 12 ms. ' +
		'Each plugged-in encoder costs $6/hr. Each S3 includes one upload lane. A second costs $4/hr.',
	lesson: 'A busy camera can borrow idle encoders. When several finish together the wait can move to storage. ' +
		'Check how many clips each upload lane can save before the cut.',
	pads, sockets, start, pools,
	site: {
		width: 1248, height: 2688, anchors,
		sections: Array.from({ length: 4 }, (_, i) => ({
			name: feeds[i * 2] + ' + ' + feeds[i * 2 + 1],
			pads: [sites[i * 2].queue, sites[i * 2 + 1].queue],
		})),
	},
	waves: [
		{ name: 'First cut', at: 0, counts: [14, 10, 16, 8, 12, 12, 14, 10] },
		{ name: 'Second cut', at: 600, counts: [10, 14, 12, 12, 8, 16, 14, 10] },
	],
	serviceMs: 100, writeMs: 12, deadlineMs: 272, duration: 1200,
	workerRent: 6, laneRent: 4, budget: 324, unitName: 'Clip', product: 'encoded',
};

export const relayLab: Shift[] = [{
	...bindBoard(eclipseRelay, runPool),
	rank: 'Lab', chapter: 'Broadcast floor', key: 'lab/eclipse-relay/1', total: 1,
}];
