import { attach, install, type Installation, type Installed } from './equipment';

/**
 * Reference changes to the render farm's starting floor: Public fiber, Node.js, one RabbitMQ that takes every job,
 * three render nodes and Amazon S3. Lessons, lab solutions and tests build the designs the goals compare from these.
 */
const tool = (b: Installation, name: Installed['tool']) => b.nodes.filter(n => n.tool === name);
const cabled = (b: Installation, from: Installed, to: Installed) => b.links.some(([a, z]) => a === from.id && z === to.id);
function cut(b: Installation, from: Installed, to: Installed) {
	b.links = b.links.filter(([a, z]) => !(a === from.id && z === to.id));
}

/** The queue that takes final renders and the one that takes previews, splitting the starting queue if needed. */
export function lanes(b: Installation) {
	const [finals] = tool(b, 'queue');
	finals.settings.lane = 'Final renders';
	let previews = tool(b, 'queue').find(q => q.settings.lane === 'Preview renders');
	if (!previews) {
		previews = install(b, 'queue', finals.x, finals.y + 160);
		previews.settings.lane = 'Preview renders';
		attach(b, tool(b, 'app')[0], previews);
	}
	return { finals, previews };
}

/** A quick lane: previews get their own queue, and the third render node takes only from it. */
export function quickLane(b: Installation) {
	const { finals, previews } = lanes(b);
	const quick = tool(b, 'render')[2];
	cut(b, finals, quick);
	attach(b, previews, quick);
}

/** The final nodes lend to previews: they check the final queue first, and take a preview when it is empty. */
export function lendToPreviews(b: Installation) {
	const { previews } = lanes(b);
	for (const node of tool(b, 'render').slice(0, 2)) {
		node.settings.first = 'Final queue';
		if (!cabled(b, previews, node)) attach(b, previews, node);
	}
}

/** The trap: the quick-lane node lends to finals, so a final can hold it when previews arrive. */
export function lendToFinals(b: Installation) {
	const { finals } = lanes(b);
	const quick = tool(b, 'render')[2];
	quick.settings.first = 'Preview queue';
	if (!cabled(b, finals, quick)) attach(b, finals, quick);
}

/** A fourth render node on the preview queue. */
export function previewNode(b: Installation) {
	const { previews } = lanes(b);
	const [store] = tool(b, 'object');
	const last = tool(b, 'render').at(-1)!;
	const node = install(b, 'render', last.x, last.y + 160);
	attach(b, previews, node);
	attach(b, node, store);
	return node;
}

/** The design each goal teaches, in goal order. A later goal starts from the designs of the goals before it. */
export const renderReferences: readonly ((board: Installation) => void)[] = [quickLane, lendToPreviews, previewNode];

/** Applies the reference designs of the goals before goal `index`. */
export function renderStarter(board: Installation, index: number) {
	for (let i = 0; i < index && i < renderReferences.length; i++) renderReferences[i](board);
}
