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
		title: 'A gap in the night sky',
		paragraphs: [
			'You run the image service at Kestrel Peak Observatory. The night operator watches four cameras for brief flashes in the sky. A flash might show up in just one image.',
			'Each image, or [[exposure]], needs a correction for sensor noise before it appears on the dashboard. This is called [[calibration]]. Tonight the operator sees gaps.',
		],
		action: 'Next',
	},
	{
		title: 'From camera to dashboard',
		paragraphs: [
			'Each camera sends one 8 MB image every 250 ms. All four share a fiber connection down the mountain, the [[uplink]]. Its [[bandwidth]] tells us how many megabytes it can send per second.',
			'Node.js assigns each image to a [[worker thread]], a part of the program that can work on one image at a time. Each calibration takes one second here.',
		],
		action: 'Next',
	},
	{
		title: 'Four groups of four',
		paragraphs: [
			'Calibrate all 16 images within 2 seconds of the first group’s arrival at the uplink. The operator needs the complete set before reviewing the next batch.',
			'An image can disappear because a full queue turned it away, or because it finished too late. Check both counts.',
		],
		action: "See an example",
	},
	{
		title: "Four images arrive every 250 ms",
		paragraphs: [],
		about: { title: 'About worker threads', paragraphs: ['Node.js can run CPU-intensive JavaScript on worker threads so the main event loop can handle incoming requests. Extra threads help when CPU capacity is available.'] },
		example: {
			headers: ["Uplink bandwidth", "Data sent in 250 ms", "Images sent"],
			rows: [
				["32 MB/s", "8 MB", "1 of 4"],
				["128 MB/s", "32 MB", "4 of 4"],
			],
			decision: "Which uplink can clear a group before the next arrives? How many images could two threads then calibrate in a second?",
		},
		action: 'How does an exposure get there?',
	},
	{
		title: 'Read the slots on the board',
		paragraphs: [
			'Bright slots show work in progress. Dim slots are room to wait. A red dot means the image was turned away.',
		],
		lists: [
			{
				heading: 'Public fiber (the uplink)',
				items: [
					'The [[Send buffer]] includes the image on the wire. Once it fills, the next image is dropped.',
				],
			},
			{
				heading: 'Node.js (the calibration service)',
				items: [
					'[[Request capacity (running + waiting)]] caps how many images Node.js accepts at once. Extra images are refused.',
					'Each busy [[Worker thread]] lights one slot.',
				],
			},
		],
		action: 'Take a look',
	},
];

const slowLink: StoryPage[] = [
	{
		title: 'Dropped at the send buffer',
		paragraphs: [
			'The first four images fill the buffer. By the time the next four arrive, only one slot has opened up. Three images never leave the mountain.',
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
					'Absorbs short bursts. Under steady overload it only delays the first drop.',
					'Waiting consumes part of the 2 s deadline.',
				],
			},
		],
		action: 'Speed up the uplink',
	},
];

const cpuBound: StoryPage[] = [
	{
		title: 'Late at Node.js',
		paragraphs: [
			'With two threads and 16 images, calibration alone needs eight seconds. The queue has moved from the uplink to Node.js.',
			'The Node.js [[event loop]] handles other requests while one waits for a database or network reply. Heavy computation on that loop would block incoming requests, so this service sends calibration to worker threads.',
		],
		lists: [
			{
				heading: 'Node.js with worker threads',
				tone: 'good',
				items: [
					'You size the pool yourself: one thread per exposure you need running at once',
				],
			},
			{
				heading: 'The cost',
				tone: 'bad',
				items: [
					'In this scenario buying threads also buys CPU capacity. In production, extra threads share the available cores',
					'Once all cores are busy, adding threads may increase scheduling overhead',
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
			'Raise the uplink bandwidth on the Public fiber until a group of four goes out before the next one arrives.',
		],
		action: backToBoard,
	}];
	if (r.late) return [{
		title: 'Not quite: late at Node.js',
		paragraphs: [
			plural(r.late, 'exposure') + ' arrived and were calibrated, but after the 2 second deadline. With ' + plural(threads(board), 'worker thread') + ', the rest waited their turn in the request slots.',
			'Each exposure needs a thread for a full second, and the last group arrives at 1 s. Give Node.js enough threads to start every exposure as soon as it arrives.',
		],
		action: backToBoard,
	}];
}

const burstOpening: StoryPage[] = [
	{
		title: "A camera update on the mountain",
		paragraphs: [
			"Kestrel Peak’s cameras now collect a complete batch before sending it to the calibration service. The operator still needs all 16 images. The same 128 MB now arrive together instead of in four groups.",
			"You still have a 128 MB/s uplink and 16 worker threads. Can the system accept this [[burst]] and calibrate every image within 2 seconds of release?",
		],
		action: "See an example",
	},
	{
		title: "The instant a batch reaches a four-slot send buffer",
		paragraphs: [],
		example: {
			headers: ["Images arriving", "Transmitting", "Waiting", "Dropped"],
			rows: [
				["4", "1", "3", "0"],
				["16", "1", "3", "12"],
			],
			decision: "Would a faster cable make room for the other 12 images at the instant they arrive?",
		},
		action: 'Take a look',
	},
];

const buffers: StoryPage[] = [
	{
		title: 'Buffers absorb bursts',
		paragraphs: [
			'The uplink could send all 16 images in a second. The trouble came before the first image had even left the mountain.',
		],
		lists: [
			{
				heading: 'A bigger buffer',
				tone: 'good',
				items: [
					'All 16 can enter if the buffer has room.',
					'Extra slots cost memory. You can keep the current bandwidth.',
				],
			},
			{
				heading: 'What it costs',
				tone: 'bad',
				items: [
					'The last exposure in a full buffer waits for every one ahead of it. Oversized buffers on real networks cause exactly this lag, called [[bufferbloat]]',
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
			'The uplink delivered every exposure, but Node.js refused ' + plural(r.refusedAtServer, 'exposure') + '. Its ' + depth(board) + ' request slots count exposures waiting and running, and a calibration holds its slot for a whole second.',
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
		title: "Which capacity can the observatory afford to lose?",
		paragraphs: [
			"Kestrel Peak’s 16 images still arrive together. The observatory can no longer afford the 20-credit lease that let you finish in two seconds.",
			"The operator can wait one extra second for each batch. Calibrate every image within 3 seconds and spend at most 17 credits.",
		],
		action: "See an example",
	},
	{
		title: "Transmitting 16 images of 8 MB each",
		paragraphs: [],
		example: {
			headers: ["Bandwidth", "Last image arrives", "Time left for calibration"],
			rows: [
				["128 MB/s", "1 s", "2 s"],
				["64 MB/s", "2 s", "1 s"],
			],
			decision: "Assume no drops. Earlier images can run while later ones travel. Slower delivery saves credits and may reduce waiting at Node.js. Check when the last worker finishes and how much capacity goes unused.",
		},
		action: 'What does each credit buy?',
	},
	{
		title: 'What each credit buys',
		paragraphs: ['Each item below costs one credit.'],
		lists: [
			{
				heading: 'Price list',
				items: ['32 MB/s of uplink bandwidth', '4 send buffer slots', '4 Node.js request slots', '2 worker threads'],
			},
			{
				heading: 'Room to wait or speed to finish',
				items: [
					'Buffer and request slots buy room: exposures wait instead of being dropped',
					'Uplink bandwidth and threads buy speed: exposures get through sooner',
					'Where can an image safely wait one more second?',
				],
			},
		],
		action: 'Back to the board',
	},
];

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
			'Node.js refused ' + plural(r.refusedAtServer, 'exposure') + ': exposures arrived faster than ' + plural(threads(board), 'thread') + ' could finish them, and its ' + depth(board) + ' request slots filled up.',
			'Either give it more request slots, or slow the uplink so exposures arrive no faster than the threads can calibrate them. Then fewer of them wait at once.',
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
		explainSuccess: true,
		opening,
		lesson: [...opening, ...slowLink, ...cpuBound],
		complete: 'Every exposure made it. The camera vendor has an update.',
		coach: coachClearNight,
		debrief: ({ board }) => 'The uplink at ' + bandwidth(board) + ' MB/s sends each group before the next one arrives, so nothing piles up in its buffer, and ' + plural(threads(board), 'worker thread') + ' start every exposure the moment it reaches Node.js. Two stages, two different fixes: the link needed speed, and the CPU-bound work needed threads.',
		objectives: [
			{
				id: 'look',
				title: 'Watch a batch',
				detail: 'Drag to pan and scroll to zoom. In Simulate, follow one image from Public fiber to Node.js.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Measure the batch',
				detail: 'Select Measure to check whether all sixteen exposures are calibrated within 2 seconds.',
				done: measuredOnce,
				cue: { kind: 'measure' },
			},
			{
				id: 'uplink',
				title: 'Speed up the uplink',
				detail: 'Open the Public fiber and raise [[Uplink bandwidth]] to 128 MB/s, so a group of four is sent within 250 ms.',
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
			},
			{
				id: 'threads',
				title: 'Add worker threads',
				detail: 'Open Node.js and raise [[Worker threads]] so every exposure can start the moment it arrives.',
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
		explainSuccess: true,
		opening: burstOpening,
		lesson: [...burstOpening, ...buffers],
		complete: 'The burst fits. Now the grant is up for renewal.',
		coach: coachBurst,
		debrief: ({ board }) => 'The send buffer now holds the whole burst of sixteen, and the uplink works through it in about a second. Node.js has ' + depth(board) + ' request slots and ' + plural(threads(board), 'thread') + ', so nothing is refused downstream either. The buffer did not make anything faster. It gave the burst somewhere to wait.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Measure the burst',
				detail: 'Select [[Measure]]. Watch the uplink’s slots as the batch arrives.',
				done: measuredOnce,
				cue: { kind: 'measure' },
			},
			{
				id: 'buffer',
				title: 'Make room for the burst',
				detail: 'Open the Public fiber and raise [[Send buffer]] so all sixteen exposures fit.',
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
		lesson: budgetOpening,
		complete: 'The observatory runs within its grant. Head back to Scenarios for your next job.',
		coach: coachBudget,
		debrief: ({ board }) => {
			const matched = bandwidth(board) === 64 && depth(board) <= 8;
			return 'The path now costs ' + lease(board) + ' of ' + creditLimit + ' credits: ' + bandwidth(board) + ' MB/s, ' + buffer(board) + ' buffer slots, ' + depth(board) + ' request slots and ' + plural(threads(board), 'worker thread') + '. ' + (matched
				? 'You matched the uplink to what the threads can finish: exposures arrive about as fast as they are calibrated, so Node.js never needs a long queue. Pacing work to the slowest stage is the cheapest fix there is.'
				: 'The extra second of deadline let you give up speed you no longer needed. There is also a cheaper design: an uplink that delivers exposures only as fast as the threads finish them needs fewer request slots.');
		},
		objectives: [
			{
				id: 'rehearse',
				title: 'Check the bill',
				detail: 'Select Measure with the new 3 second deadline and read what the lease costs.',
				done: measuredOnce,
				cue: { kind: 'measure' },
			},
			{
				id: 'trim',
				title: 'Fit the lease',
				detail: 'Change the uplink and Node.js until the lease is at most ' + creditLimit + ' credits. One credit is 32 MB/s, 4 buffer slots, 4 request slots or 2 threads.',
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
