// Make a video site: the reference design after each act. A later act starts from the designs before it when the
// player arrives without a board of their own, and the tests check each one passes its act.
import { attach, install, type Installation, type Installed, type Tool } from './equipment';

function one(board: Installation, tool: Tool, x: number, y: number) {
	return board.nodes.find(node => node.tool === tool) ?? install(board, tool, x, y);
}
function link(board: Installation, from: Installed, to: Installed) {
	attach(board, from, to);
}

/** The interviewer's reference answer to each act, applied in order to a board that has Public fiber and Node.js. */
export const videoReferences: readonly ((board: Installation) => void)[] = [
	// First design: PostgreSQL for metadata, S3 for files, and a larger Node.js.
	board => {
		const app = one(board, 'app', 296, 210);
		link(board, app, one(board, 'db', 480, 210));
		link(board, app, one(board, 'object', 480, 370));
		app.level = 2;
	},
	// Uploads back up: RabbitMQ hands transcodes to FFmpeg, which stores them in S3; Node.js no longer needs 2×.
	board => {
		const app = one(board, 'app', 296, 210), queue = one(board, 'queue', 296, 370), encode = one(board, 'encode', 296, 530);
		link(board, app, queue);
		link(board, queue, encode);
		link(board, encode, one(board, 'object', 480, 370));
		app.level = 1;
		encode.level = 2;
	},
	// A video goes viral: Cloudflare in front answers the hot segments, Redis answers the hot watch page, and
	// Node.js goes back to 2× for the five-fold traffic.
	board => {
		const fiber = one(board, 'fiber', 0, 210), app = one(board, 'app', 296, 210), db = one(board, 'db', 480, 210);
		const cdn = one(board, 'cdn', 150, 100), cache = one(board, 'cache', 480, 50);
		board.links = board.links.filter(([from, to]) => !(from === fiber.id && to === app.id));
		link(board, fiber, cdn);
		link(board, cdn, app);
		link(board, app, cache);
		link(board, cache, db);
		app.level = 2;
	},
	// Counting views: Node.js appends each view to Kafka, and ClickHouse counts them in batches once a second.
	board => {
		const app = one(board, 'app', 296, 210), log = one(board, 'log', 112, 530), report = one(board, 'report', 112, 690);
		link(board, app, log);
		link(board, log, report);
	},
	// Zone drill: a second Node.js, a read replica and a Redis in Site B, so either site can serve on its own.
	board => {
		const cdn = one(board, 'cdn', 150, 100), app = one(board, 'app', 296, 210);
		const db = one(board, 'db', 480, 210);
		const second = board.nodes.find(n => n.tool === 'app' && n.settings.site === 'Site B') ?? install(board, 'app', 296, 370);
		second.settings.site = 'Site B';
		second.level = app.level;
		link(board, cdn, second);
		for (const [from, to] of board.links.filter(([from]) => from === app.id)) {
			const target = board.nodes.find(n => n.id === to);
			if (target) link(board, second, target);
		}
		const replica = board.nodes.find(n => n.tool === 'replica') ?? install(board, 'replica', 664, 370);
		replica.settings.site = 'Site B';
		link(board, db, replica);
		const cache = board.nodes.find(n => n.tool === 'cache' && n.settings.site === 'Site B') ?? install(board, 'cache', 664, 530);
		cache.settings.site = 'Site B';
		for (const node of board.nodes.filter(n => n.tool === 'app')) {
			link(board, node, replica);
			link(board, node, cache);
		}
	},
];

/** Applies the reference designs of the acts before act `index`. */
export function videoStarter(board: Installation, index: number) {
	for (let i = 0; i < index && i < videoReferences.length; i++) videoReferences[i](board);
}
