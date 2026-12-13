// Size the request path (Junior): what the buffers, queues, bandwidth and threads on a request's way in actually do.
// Goal 1 is paced arrivals (bandwidth, then threads), goal 2 a synchronized burst (send buffer), goal 3 a budget.
// Written to the quality bar in docs/game/curriculum.md.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';
import { recipeControl } from './workshop-design';

const backToBoard = 'Back to the board';
const creditLimit = 17;
const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const uplink = (board: Installation): Installed | undefined => tools(board, 'fiber')[0];
const server = (board: Installation): Installed | undefined => tools(board, 'app')[0];
const bandwidthKey = recipeControl('network-bandwidth', 'bandwidth');
const bufferKey = recipeControl('send-buffer', 'buffer');
const depthKey = recipeControl('server-queue', 'depth');
const threadsKey = recipeControl('cpu-contention', 'threads');
const setting = (node: Installed | undefined, key: string, fallback: string) => Number(node?.settings[key] ?? fallback);
const bandwidth = (board: Installation) => setting(uplink(board), bandwidthKey, '32');
const buffer = (board: Installation) => setting(uplink(board), bufferKey, '4');
const depth = (board: Installation) => setting(server(board), depthKey, '16');
const threads = (board: Installation) => setting(server(board), threadsKey, '2');
/** Ms to put one 8 MB exposure on the wire. */
const sendMs = (board: Installation) => Math.round(8000 / bandwidth(board));
const metric = (context: GuideContext, name: string) => context.metrics[name] ?? 0;
const outcome = (context: GuideContext) => ({
	completed: metric(context, 'Requests completed'),
	refusedAtBuffer: metric(context, 'Rejected at adapter'),
	refusedAtServer: metric(context, 'Rejected at server'),
	late: metric(context, 'Finished after deadline'),
	credits: metric(context, 'Lease credits'),
});
const measuredOnce = (context: GuideContext) => context.metrics['Rejected at adapter'] !== undefined;
const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many);

const opening: StoryPage[] = [
	{
		title: 'Clear night at Kestrel Peak',
		paragraphs: [
			'Kestrel Peak Observatory sits on a mountain far from any city. On a clear night its four cameras each take an exposure every quarter second, and every 8 MB image goes down a fiber uplink to a calibration service in the valley.',
			'Calibration removes sensor noise and lines the image up with the stars. It is pure number crunching: one exposure keeps one CPU thread busy for a full second.',
			'The night operator watches a dashboard that needs all sixteen calibrated exposures from each batch within 2 seconds. Tonight half of them are missing or late.',
		],
		action: 'How does an exposure get there?',
	},
	{
		title: 'Four places an exposure waits',
		paragraphs: [
			'On its way in, every request passes the same four stages. Each one either waits, gets served, or is refused when it is full. The board draws each limit as a row of slots under the machine. The bright slots on the left are where work happens: the one exposure on the wire, or one per worker thread. The dim slots after them are room to wait. A red dot is an exposure that was turned away.',
		],
		lists: [
			{
				heading: 'Public fiber (the uplink)',
				items: [
					'Send buffer: a waiting room at the sending end of the cable. Exposures queue here until the link is free. When every slot is full, the next one is dropped',
					'Uplink speed: how many MB per second leave the buffer. At 32 MB/s one 8 MB exposure takes 250 ms to send',
				],
			},
			{
				heading: 'Node.js (the calibration service)',
				items: [
					'Queue slots: the most exposures Node.js will hold at once, running or waiting. Past that it refuses new ones, the way a real server caps its backlog or connections',
					'Worker threads: how many exposures it can calibrate at the same time. The rest wait their turn in the queue slots',
				],
			},
		],
		action: 'Take a look',
	},
];

const rehearsal: StoryPage = {
	title: 'Measure the batch',
	paragraphs: [
		'Measure replays one batch: four exposures every 250 ms, sixteen in all, and checks that every one is calibrated within 2 seconds.',
		'In Simulate you can watch the same batch on the board at any time. Watch the Public fiber’s slots.',
	],
	action: 'Run Measure',
};

const slowLink: StoryPage[] = [
	{
		title: 'Dropped at the send buffer',
		paragraphs: [
			'At 32 MB/s the uplink needs 250 ms to send one exposure, but the cameras hand it four every 250 ms. The buffer fills faster than the cable empties it, and once its four slots are full the rest are dropped before they ever leave the mountain.',
			'There are two dials on the uplink, and only one of them fixes this.',
		],
		lists: [
			{
				heading: 'A faster link',
				tone: 'good',
				items: [
					'Empties the buffer faster. At 128 MB/s an exposure takes about 62 ms, so a group of four is sent before the next group arrives',
					'Costs more: a faster line is a bigger monthly bill',
				],
			},
			{
				heading: 'A bigger buffer',
				tone: 'bad',
				items: [
					'Only helps with short bursts. When work arrives faster than the link can send it, every second adds to the pile and a bigger buffer just fills a little later',
					'Every exposure waiting in it is also time lost from the 2 second deadline',
				],
			},
		],
		action: 'Speed up the uplink',
	},
];

const fastRehearsal: StoryPage = {
	title: 'Try the faster uplink',
	paragraphs: ['Measure again. With the link keeping up, every exposure should now reach Node.js. Does it finish in time?'],
	action: 'Run Measure',
};

const cpuBound: StoryPage[] = [
	{
		title: 'Late at Node.js',
		paragraphs: [
			'Every exposure now reaches Node.js, but with 2 worker threads only two are calibrated at a time. Each takes a full second, so the rest wait in the queue slots and the last ones finish seconds late.',
			'This is a classic trap with Node.js. It runs your JavaScript on a single event loop, which is excellent for requests that mostly wait on a database or the network. CPU-heavy work like calibration blocks that loop, so it has to go to a pool of worker threads.',
		],
		lists: [
			{
				heading: 'Node.js with worker threads',
				tone: 'good',
				items: [
					'The event loop stays free to accept requests while threads crunch numbers',
					'You size the pool yourself: one thread per exposure you need running at once',
				],
			},
			{
				heading: 'The cost',
				tone: 'bad',
				items: [
					'Every thread needs a CPU core to run on. More threads means a bigger machine',
					'Languages built around threads, like Java or Go, spread CPU work across cores without the extra pool, but give up some of the event loop’s simplicity',
				],
			},
		],
		action: 'Add worker threads',
	},
];

function coachClearNight(context: GuideContext): StoryPage[] | undefined {
	const { board } = context;
	const r = outcome(context);
	if (r.refusedAtBuffer) return [{
		title: 'Not quite: dropped at the send buffer',
		paragraphs: [
			plural(r.refusedAtBuffer, 'exposure') + ' never left the mountain. At ' + bandwidth(board) + ' MB/s each one takes ' + sendMs(board) + ' ms to send, and four arrive every 250 ms.',
			'Raise the uplink speed on the Public fiber until a group of four goes out before the next one arrives.',
		],
		action: backToBoard,
	}];
	if (r.late) return [{
		title: 'Not quite: late at Node.js',
		paragraphs: [
			plural(r.late, 'exposure') + ' arrived and were calibrated, but after the 2 second deadline. With ' + plural(threads(board), 'worker thread') + ', the rest waited their turn in the queue slots.',
			'Each exposure needs a thread for a full second, and the last group arrives at 1 s. Give Node.js enough threads to start every exposure as soon as it arrives.',
		],
		action: backToBoard,
	}];
}

const burstOpening: StoryPage[] = [
	{
		title: 'Firmware update',
		paragraphs: [
			'The camera vendor shipped a firmware update, and now all four cameras fire together. Instead of four exposures every 250 ms, all sixteen arrive at the same instant.',
			'Same uplink, same Node.js, same 2 second deadline. Twelve exposures go missing.',
		],
		action: 'Take a look',
	},
];

const burstRehearsal: StoryPage = {
	title: 'Measure the burst',
	paragraphs: ['Measure replays the new batch. In Simulate, watch what happens to the uplink’s four slots at the first instant.'],
	action: 'Run Measure',
};

const buffers: StoryPage[] = [
	{
		title: 'Buffers absorb bursts',
		paragraphs: [
			'Sixteen exposures arrived together and the send buffer had room for four. The other twelve were dropped on the spot, even though the uplink could have sent all sixteen within a second.',
			'This is the job a buffer is for: holding a short burst so the link can work through it at its own pace.',
		],
		lists: [
			{
				heading: 'A bigger buffer',
				tone: 'good',
				items: [
					'Nothing is lost when a burst is shorter than the buffer',
					'Cheap: buffer slots are memory, not bandwidth',
				],
			},
			{
				heading: 'What it costs',
				tone: 'bad',
				items: [
					'The last exposure in a full buffer waits for every one ahead of it. Oversized buffers on real networks cause exactly this lag, called bufferbloat',
					'It hides a link that is too slow. Under steady overload a big buffer only delays the drops, as you saw on the clear night',
				],
			},
		],
		action: 'Make room for the burst',
	},
];

function coachBurst(context: GuideContext): StoryPage[] | undefined {
	const { board } = context;
	const r = outcome(context);
	if (r.refusedAtBuffer) return [{
		title: 'Not quite: the burst still overflows',
		paragraphs: [
			'Sixteen exposures arrived at once, and ' + r.refusedAtBuffer + (r.refusedAtBuffer === 1 ? ' was' : ' were') + ' dropped at the uplink’s ' + buffer(board) + '-slot send buffer.',
			'Give the send buffer room for the whole burst.',
		],
		action: backToBoard,
	}];
	if (r.refusedAtServer) return [{
		title: 'Not quite: refused at Node.js',
		paragraphs: [
			'The uplink delivered every exposure, but Node.js refused ' + plural(r.refusedAtServer, 'exposure') + '. Its ' + depth(board) + ' queue slots count exposures waiting and running, and a calibration holds its slot for a whole second.',
			'Moving the burst downstream only works if the next stage has room for it too. Give Node.js a slot for every exposure in the burst.',
		],
		action: backToBoard,
	}];
	if (r.late) return [{
		title: 'Not quite: late at Node.js',
		paragraphs: [
			plural(r.late, 'exposure') + ' finished after the deadline. The last exposure reaches Node.js about 1 s after the burst, so it needs a free thread the moment it arrives.',
			'Keep a worker thread for every exposure.',
		],
		action: backToBoard,
	}];
}

const budgetOpening: StoryPage[] = [
	{
		title: 'Budget cut',
		paragraphs: [
			'The observatory’s grant was renewed with less money. The operator agreed to wait up to 3 seconds for each batch, but the lease for the uplink and the calibration machine drops to ' + creditLimit + ' credits.',
			'Your installation from the firmware update works, and costs 20.',
		],
		action: 'What does each credit buy?',
	},
	{
		title: 'What each credit buys',
		paragraphs: ['Every part of the path is leased. One credit buys any of these:'],
		lists: [
			{
				heading: 'Price list',
				items: ['32 MB/s of uplink speed', '4 send buffer slots', '4 Node.js queue slots', '2 worker threads'],
			},
			{
				heading: 'Room to wait or speed to finish',
				items: [
					'Buffer and queue slots buy room: exposures wait instead of being dropped',
					'Uplink speed and threads buy speed: exposures get through sooner',
					'The extra second of deadline is time you can trade for speed you no longer need. Exposures can wait a little longer, as long as there is room for them to wait in',
				],
			},
		],
		action: 'Back to the board',
	},
];

const budgetRehearsal: StoryPage = {
	title: 'Check the bill',
	paragraphs: ['Measure the burst with the new 3 second deadline. The result shows what each part of the lease costs.'],
	action: 'Run Measure',
};

function coachBudget(context: GuideContext): StoryPage[] | undefined {
	const { board } = context;
	const r = outcome(context);
	if (r.refusedAtBuffer) return [{
		title: 'Not quite: dropped at the send buffer',
		paragraphs: [
			plural(r.refusedAtBuffer, 'exposure') + ' did not fit in the ' + buffer(board) + '-slot send buffer. The whole burst still arrives at once, so the buffer needs room for all sixteen.',
		],
		action: backToBoard,
	}];
	if (r.refusedAtServer) return [{
		title: 'Not quite: refused at Node.js',
		paragraphs: [
			'Node.js refused ' + plural(r.refusedAtServer, 'exposure') + ': exposures arrived faster than ' + plural(threads(board), 'thread') + ' could finish them, and its ' + depth(board) + ' queue slots filled up.',
			'Either give it more queue slots, or slow the uplink so exposures arrive no faster than the threads can calibrate them. Then fewer of them wait at once.',
		],
		action: backToBoard,
	}];
	if (r.late) return [{
		title: 'Not quite: too slow',
		paragraphs: [
			plural(r.late, 'exposure') + ' finished after 3 seconds. At ' + bandwidth(board) + ' MB/s the last exposure leaves the mountain at about ' + (16 * sendMs(board) / 1000).toFixed(1) + ' s, and ' + plural(threads(board), 'thread') + ' have to calibrate sixteen one-second jobs.',
			'Keep enough speed somewhere: a faster uplink, or more threads.',
		],
		action: backToBoard,
	}];
	if (r.credits > creditLimit) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'Every exposure was on time, with room to spare, but the lease came to ' + r.credits + ' credits against ' + creditLimit + '.',
			'Look at what you are paying for. Which part is buying speed that the extra second of deadline no longer needs?',
		],
		action: backToBoard,
	}];
}

const lease = (board: Installation) => bandwidth(board) / 32 + buffer(board) / 4 + depth(board) / 4 + threads(board) / 2;

export const packetScripts: Readonly<Record<string, GuidedScript>> = {
	'network-bandwidth': {
		opening,
		lesson: [...opening, rehearsal, ...slowLink, fastRehearsal, ...cpuBound],
		complete: 'Every exposure arrives and is calibrated in time. Select Next goal in the result: the camera vendor has an update.',
		coach: coachClearNight,
		debrief: ({ board }) => 'The uplink at ' + bandwidth(board) + ' MB/s sends each group before the next one arrives, so nothing piles up in its buffer, and ' + plural(threads(board), 'worker thread') + ' start every exposure the moment it reaches Node.js. Two stages, two different fixes: the link needed speed, and the CPU-bound work needed threads.',
		objectives: [
			{
				id: 'look',
				title: 'Watch a batch',
				detail: 'Drag to pan and scroll to zoom. Each dot is one exposure: it waits in the Public fiber’s send-buffer slots, crosses the cable, then queues and runs on Node.js. Red means dropped.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Measure the batch',
				detail: 'Select Measure to check whether all sixteen exposures are calibrated within 2 seconds.',
				done: measuredOnce,
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'uplink',
				title: 'Speed up the uplink',
				detail: 'Open the Public fiber and raise Uplink speed to 128 MB/s, so a group of four is sent within 250 ms.',
				done: ({ board }) => bandwidth(board) >= 128,
				cue: { kind: 'inspect', station: uplink, point: 'policy:' + bandwidthKey },
				intro: slowLink,
			},
			{
				id: 'fast-rehearse',
				title: 'Measure again',
				detail: 'Select Measure. Every exposure should now reach Node.js. Watch whether they finish in time.',
				done: ({ measured }) => !!measured && bandwidth(measured) >= 128,
				cue: { kind: 'measure' },
				intro: [fastRehearsal],
			},
			{
				id: 'threads',
				title: 'Add worker threads',
				detail: 'Open Node.js and raise Worker threads so every exposure can start the moment it arrives.',
				done: ({ board }) => threads(board) >= 16,
				cue: { kind: 'inspect', station: server, point: 'policy:' + threadsKey },
				intro: cpuBound,
			},
			{
				id: 'measure',
				title: 'Calibrate the night',
				detail: 'Select Measure. All sixteen exposures need to be calibrated within 2 seconds.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'server-queue': {
		opening: burstOpening,
		lesson: [...burstOpening, burstRehearsal, ...buffers],
		complete: 'The burst fits. Select Next goal in the result: the grant is up for renewal.',
		coach: coachBurst,
		debrief: ({ board }) => 'The send buffer now holds the whole burst of sixteen, and the uplink works through it in about a second. Node.js has ' + depth(board) + ' queue slots and ' + plural(threads(board), 'thread') + ', so nothing is refused downstream either. The buffer did not make anything faster. It gave the burst somewhere to wait.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Measure the burst',
				detail: 'Select Measure to replay sixteen exposures arriving at once.',
				done: measuredOnce,
				cue: { kind: 'measure' },
				intro: [burstRehearsal],
			},
			{
				id: 'buffer',
				title: 'Make room for the burst',
				detail: 'Open the Public fiber and raise Send buffer so all sixteen exposures fit.',
				done: ({ board }) => buffer(board) >= 16,
				cue: { kind: 'inspect', station: uplink, point: 'policy:' + bufferKey },
				intro: buffers,
			},
			{
				id: 'measure',
				title: 'Calibrate the burst',
				detail: 'Select Measure. All sixteen exposures need to be calibrated within 2 seconds.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'packet-budget': {
		opening: budgetOpening,
		lesson: [...budgetOpening, budgetRehearsal],
		complete: 'The observatory runs within its grant. Head back to Scenarios for your next job.',
		coach: coachBudget,
		debrief: ({ board }) => {
			const matched = bandwidth(board) === 64 && depth(board) <= 8;
			return 'The path now costs ' + lease(board) + ' of ' + creditLimit + ' credits: ' + bandwidth(board) + ' MB/s, ' + buffer(board) + ' buffer slots, ' + depth(board) + ' queue slots and ' + plural(threads(board), 'worker thread') + '. ' + (matched
				? 'You matched the uplink to what the threads can finish: exposures arrive about as fast as they are calibrated, so Node.js never needs a long queue. Pacing work to the slowest stage is the cheapest fix there is.'
				: 'The extra second of deadline let you give up speed you no longer needed. There is also a cheaper design: an uplink that delivers exposures only as fast as the threads finish them needs fewer queue slots.');
		},
		objectives: [
			{
				id: 'rehearse',
				title: 'Check the bill',
				detail: 'Select Measure with the new 3 second deadline and read what the lease costs.',
				done: measuredOnce,
				cue: { kind: 'measure' },
				intro: [budgetRehearsal],
			},
			{
				id: 'trim',
				title: 'Fit the lease',
				detail: 'Change the uplink and Node.js until the lease is at most ' + creditLimit + ' credits. One credit is 32 MB/s, 4 buffer slots, 4 queue slots or 2 threads.',
				done: ({ board }) => lease(board) <= creditLimit,
				cue: { kind: 'measure' },
			},
			{
				id: 'measure',
				title: 'Calibrate within budget',
				detail: 'Select Measure. All sixteen exposures within 3 seconds, for at most ' + creditLimit + ' credits.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
