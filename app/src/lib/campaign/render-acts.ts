import type { RequestClass } from '../factory/workload';
import type { Target } from './runtime';

/**
 * One goal of the render farm chapter, as profile data: the jobs the studio's artists send to the farm and what
 * the farm must hold. Every goal runs on the shared floor engine through `renderPlan`.
 */
export interface RenderAct {
	readonly id: string;
	readonly title: string;
	readonly objective: string;
	readonly stack: readonly string[];
	/** Simulated seconds of one graded run. */
	readonly seconds: number;
	readonly classes: readonly RequestClass[];
	/** Shots in the film: the keys jobs are drawn from. */
	readonly shots: number;
	/** Most the farm may cost per hour. */
	readonly budget: number;
	readonly targets: readonly Target[];
	readonly observations: readonly string[];
}

/** How long one render node takes on a final frame set, and on a quick preview, in ms. */
export const finalMs = 6000, previewMs = 500;
/** An artist waiting on a preview wants it within this long. */
export const previewPromiseMs = 1500;

/** Final renders: long, uninterruptible, queued with a receipt and due for the dailies. */
export const finals = (count: number, dueBy: number, from = 0): RequestClass => ({
	id: 'final', label: 'Final renders', op: 'render', perSecond: count, from, until: from + 1, sizeMB: 0, hot: 0, keys: 60,
	promiseMs: 1000, workMs: finalMs, waits: false, dueBy, lane: 'final',
});
/** Preview renders: short, and the artist waits for the picture. */
export const previews = (perSecond: number, from: number, until: number): RequestClass => ({
	id: 'preview', label: 'Preview renders', op: 'render', perSecond, from, until, sizeMB: 0, hot: 0, keys: 60,
	promiseMs: previewPromiseMs, workMs: previewMs, waits: true, lane: 'preview',
});

export const renderMetrics = {
	previewsOnTime: 'Previews within 1.5 s (%)',
	previewP95: 'Preview p95 (s)',
	finalsByDailies: 'Finals ready for dailies',
	finalsLate: 'Finals late or unfinished',
	lastFinal: 'Last final ready (s)',
	previewsSent: 'Previews sent',
	lease: 'Farm lease ($/hr)',
} as const;
const m = renderMetrics;

/** What every goal holds: previews on time, every final ready for the dailies, and the farm within its budget. */
const holds = (budget: number): Target[] => [
	{ metric: m.previewsOnTime, threshold: 95 },
	{ metric: m.finalsLate, threshold: 0, maximum: true },
	{ metric: m.lease, threshold: budget, maximum: true },
];
const stack = ['Node.js', 'RabbitMQ', 'Blender', 'Amazon S3'];
/** The dailies review at 20 s; artists preview one shot a second from 2 s until 26 s. */
const dailies = 20, steady = (rushes: RequestClass['rushes'] = []) => ({ ...previews(1, 2, 26), rushes });

export const renderActs: readonly RenderAct[] = [
	{
		id: 'render-lane',
		title: 'Keep a quick lane',
		objective: 'Paper Kite Studio queues four final renders for the 20 s dailies, and artists keep previewing shots while they render. Answer 95% of previews within 1.5 s, have every final ready for the dailies, and keep the farm within $35 per hour.',
		stack, seconds: 30, shots: 60, budget: 35,
		classes: [finals(4, dailies), steady()],
		targets: holds(35),
		observations: [m.previewP95, m.finalsByDailies, m.lastFinal, m.previewsSent],
	},
	{
		id: 'render-lending',
		title: 'Lend in one direction',
		objective: 'After the finals are done, the whole team reviews at once: four previews a second from 14 s to 17 s. Answer 95% of previews within 1.5 s, have every final ready for the dailies, and keep the farm within $35 per hour.',
		stack, seconds: 30, shots: 60, budget: 35,
		classes: [finals(4, dailies), steady([{ perSecond: 4, from: 14, until: 17 }])],
		targets: holds(35),
		observations: [m.previewP95, m.finalsByDailies, m.lastFinal, m.previewsSent],
	},
	{
		id: 'render-review',
		title: 'The review moves earlier',
		objective: 'The director moves the team review to 6 s, while every final is still rendering. Answer 95% of previews within 1.5 s, have every final ready for the dailies, and keep the farm within $35 per hour.',
		stack, seconds: 30, shots: 60, budget: 35,
		classes: [finals(4, dailies), steady([{ perSecond: 4, from: 6, until: 9 }])],
		targets: holds(35),
		observations: [m.previewP95, m.finalsByDailies, m.lastFinal, m.previewsSent],
	},
];

export const renderActById = new Map(renderActs.map(act => [act.id, act]));
