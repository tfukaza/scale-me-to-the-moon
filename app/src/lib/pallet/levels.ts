import type { Order, Level, Layout } from './yard';
const read = (at: number, key = 0, limit = 200, version = 1): Order => ({ at, key, limit, version });
const write = (at: number, key = 0, version = 1): Order => ({ ...read(at, key, 200, version), write: true });
const stock = [{ key: 0, version: 1 }];
const base: Layout = { pads: ['primary', 'empty'], track: 'none', policy: 'fifo', paths: { write: 0, read: 0 } };
export const levels: Level[] = [
	{
		title: 'First delivery',
		intro: 'Unload the diamond, then send a copy back on the empty tray. Keep the original on its shelf.',
		hint: 'Fit PostgreSQL to a pad. Tap the sorter to send the loaded and empty trays to the same shelf.',
		lesson: 'The write stored one record. A read returned a copy and left the stored record in place.',
		machines: ['primary'],
		links: [],
		records: [],
		duration: 620,
		start: { ...base, pads: ['empty', 'empty'], paths: { write: 0, read: 1 } },
		orders: [write(10), read(220), read(350)],
	},
	{
		title: 'Two busy studios',
		intro:
			'Two studios share one slow disk. Each socket can hold two waiting trays. Keep both studios running without losing a delivery.',
		hint: 'Install a second PostgreSQL. Separate writes by shape and use the same split for reads.',
		lesson:
			'Sharding splits ownership by key. Each disk served a different record, so both queues could work at once.',
		machines: ['primary'],
		links: [],
		records: [],
		duration: 870,
		buffer: 2,
		start: { ...base, paths: { save0: 0, save1: 0, diamond: 0, orange: 0 } },
		orders: [write(10), write(36, 1), read(210), read(220, 1), read(272), read(282, 1), read(334, 1), read(344)],
	},
	{
		title: 'The morning edition',
		intro:
			'Save a sealed correction. The editor needs it immediately. Public readers may see the old edition while copies travel.',
		hint: 'A replica starts with yesterday’s stock when linked. Use its capacity for the public. Watch the editor’s first reply.',
		lesson:
			'A replica handles more reads but trails the writer. The editor read the primary while public readers used the copy.',
		machines: ['replica'],
		links: ['copy'],
		records: stock,
		duration: 850,
		buffer: 1,
		start: { ...base, paths: { write: 0, read: 0, editor: 0 } },
		orders: [
			write(10, 0, 2),
			{ ...read(50, 0, 200, 2), min: 1 },
			{ ...read(120, 0, 200, 2), min: 1 },
			{ ...read(200, 0, 200, 2), editor: true },
			read(275, 0, 200, 2),
			read(346, 0, 200, 2),
			read(422, 0, 200, 2),
			read(504, 0, 200, 2),
		],
	},
	{
		title: 'Festival poster',
		intro:
			'A sealed poster arrives mid-shift. Allow 290 ms for the first fetch of each edition, then 150 ms for repeat visits.',
		hint: 'A CDN fetches missing boxes over any fiber link. Which signal clears an old copy before the next visitor arrives?',
		lesson:
			'The CDN served repeat reads locally. Purging removed the old poster, so the next miss fetched the sealed edition.',
		machines: ['edge'],
		links: ['fetch', 'copy', 'purge'],
		records: stock,
		duration: 1470,
		start: { ...base, paths: { write: 0, read: 0 } },
		orders: [
			read(10, 0, 290),
			read(252, 0, 150),
			read(325, 0, 150),
			read(400, 0, 150),
			write(570, 0, 2),
			read(716, 0, 290, 2),
			read(970, 0, 150, 2),
			read(1045, 0, 150, 2),
			read(1120, 0, 150, 2),
		],
	},
	{
		title: 'Dispatch desk',
		intro:
			'Load the pickup wheel. RabbitMQ takes one tray every 75 ms. When both lines are waiting, the three slots repeat.',
		hint: 'Rush jobs ride the upper deck. Watch the orange tape. Leaving all the ordinary jobs until last can miss their pickups.',
		lesson:
			'Weighted dispatch gives two urgent jobs a turn, then a regular job. All regular slots delay rush parcels. All rush slots delay the second regular pickup.',
		machines: [],
		links: [],
		records: [...stock, { key: 1, version: 1 }],
		duration: 1010,
		interval: 75,
		start: { ...base, policy: 'weighted', turns: [false, false, false], paths: { read: 0 } },
		orders: [0, 10, 20, 30, 40, 50, 60, 70].map((at, i) => ({
			...read(at, i >= 4 ? 1 : 0, [260, 425, 660, 760, 285, 355, 505, 575][i] - at),
			urgent: i >= 4,
		})),
	},

	{
		title: 'Encore',
		intro:
			'The first diamond can wait 290 ms. Later diamonds need 150 ms, even after the edit. The circle and editor each get 200 ms.',
		hint: 'The editor visits while the replacement travels. Who can use a nearby shelf after the quiet interval? A cold fetch is too slow for the circle.',
		lesson:
			'The editor used the primary immediately. This time a replacement reached the edge during the lull. A purge would have left the audience waiting for a miss.',
		machines: ['primary', 'replica', 'edge'],
		links: ['fetch', 'purge', 'copy'],
		records: [...stock, { key: 1, version: 1 }],
		duration: 1350,
		start: { ...base, paths: { write: 0, diamond: 0, orange: 0, editor: 0 } },
		orders: [
			read(10, 0, 290),
			read(250, 0, 150),
			read(265, 1),
			read(340, 0, 150),
			write(410, 0, 2),
			{ ...read(610, 0, 200, 2), editor: true },
			read(805, 0, 150, 2),
			read(890, 0, 150, 2),
			read(970, 0, 150, 2),
		],
	},

	{
		title: 'The second purchase',
		intro:
			'Maya bought ◆ and ●. Give each purchase one stamp. The worker crashes before saving ◆ and disconnects after trying to save ●.',
		hint: 'ACK tells RabbitMQ to discard the slip. PostgreSQL prints one stamp per insert. A fitted die skips a matching buyer or purchase.',
		lesson:
			'Both purchases earned one stamp. Waiting for the write protected ◆. A unique purchase key made the retry of ● idempotent.',
		machines: [],
		links: [],
		records: [],
		duration: 870,
		redelivery: { delay: 115, attempts: 2 },
		start: { ...base, paths: { write: 0 }, delivery: { ack: 'handoff', die: 'append' } },
		orders: [
			{ ...write(10), group: 1, limit: 440, fault: 'before' },
			{ ...write(355, 1), group: 1, limit: 440, fault: 'after' },
		],
	},
];
