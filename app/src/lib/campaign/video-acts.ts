// Make a video site (Senior capstone): the traffic and promises of each act, as profile data.
// Every act runs on the shared factory engine through `videoPlan`; only these numbers differ between acts.
// See docs/game/senior-capstones.md.
import type { RequestClass } from '../factory/workload';
import type { Target } from './runtime';

export interface VideoAct {
	readonly id: string;
	readonly title: string;
	readonly objective: string;
	readonly stack: readonly string[];
	/** Simulated seconds of traffic in one graded run. */
	readonly seconds: number;
	readonly classes: readonly RequestClass[];
	/** Videos in the library: the keys watch pages and segments are drawn from. */
	readonly videos: number;
	/** Most the whole site may cost per hour: machine leases plus storage egress. */
	readonly budget: number;
	readonly targets: readonly Target[];
	readonly observations: readonly string[];
	/** Sites taken down in turn during the run, in seconds from the start. */
	readonly drill?: readonly { readonly site: 'Site A' | 'Site B'; readonly from: number; readonly until: number }[];
	/** The result grades each part of the design against its target, as an interviewer's scorecard. */
	readonly scorecard?: boolean;
}

/** Hours a month a site runs, for monthly cost. */
export const hoursPerMonth = 730;

/** A watch page: the video's title, description and counts, read from the database. */
export const watchPage = (perSecond: number, hot = 0.1): RequestClass =>
	({ id: 'page', label: 'Watch pages', op: 'page', perSecond, sizeMB: 0, hot, keys: 400, promiseMs: 200 });
/** The first few seconds of video a player fetches before it starts playing. */
export const segment = (perSecond: number, hot = 0.1): RequestClass =>
	({ id: 'segment', label: 'Video segments', op: 'segment', perSecond, sizeMB: 2, hot, keys: 400, promiseMs: 300 });
/** A view: one per watch, added to the video's counter. */
export const view = (perSecond: number, hot = 0.8): RequestClass =>
	({ id: 'view', label: 'Views', op: 'view', perSecond, sizeMB: 0, hot, keys: 400, promiseMs: 200 });
/** A creator's upload: the file is received, transcoded for playback and stored. */
export const upload = (perSecond: number, sizeMB: number): RequestClass =>
	({ id: 'upload', label: 'Uploads', op: 'upload', perSecond, sizeMB, hot: 0, keys: 1000, promiseMs: 5000 });

export const videoMetrics = {
	pageP95: 'Watch page p95 (ms)',
	pageP99: 'Watch page p99 (ms)',
	segmentP99: 'Segment p99 (ms)',
	monthly: 'Monthly cost ($)',
	segmentP95: 'Segment p95 (ms)',
	uploadP95: 'Upload reply p95 (ms)',
	uploadsStored: 'Uploads ready to play',
	uploadsFailed: 'Uploads failed',
	uploadsAwaitingReceipt: 'Uploads awaiting a receipt at close',
	uploadsProcessing: 'Uploads still processing',
	readyP95: 'Upload ready p95 (s)',
	viewsCounted: 'Views counted',
	countDelay: 'View count delay (s)',
	failed: 'Failed requests (%)',
	egress: 'Storage egress ($/hr)',
	lease: 'Installed lease ($/hr)',
	cost: 'Hourly cost ($/hr)',
} as const;
const m = videoMetrics;

/** Six of the 24 seconds are busy. Move a share of the regular arrivals into
 * three waves, keeping the same total work and leaving time to drain. */
function waves(request: RequestClass, shift: number): RequestClass {
	return {
		...request, perSecond: request.perSecond - shift,
		rushes: [3, 10, 18].map(from => ({ from, until: from + 2, perSecond: shift * 4 })),
	};
}

export const videoActs: readonly VideoAct[] = [
	{
		id: 'video-first-design',
		title: 'First design',
		objective: 'Copper Pot Cooking School opens its recipe videos to the public. Serve 95% of watch pages within 200 ms and video segments within 300 ms, store every upload, and keep the whole site within $48 per hour.',
		stack: ['Node.js', 'PostgreSQL', 'Amazon S3'],
		seconds: 20,
		videos: 400,
		classes: [watchPage(24), segment(36), upload(0.4, 40)],
		budget: 48,
		targets: [
			{ metric: m.pageP95, threshold: 200, maximum: true },
			{ metric: m.segmentP95, threshold: 300, maximum: true },
			{ metric: m.uploadsFailed, threshold: 0, maximum: true },
			{ metric: m.failed, threshold: 1, maximum: true },
			{ metric: m.cost, threshold: 48, maximum: true },
		],
		observations: [m.uploadsStored, m.uploadP95, m.egress, m.lease],
	},
	{
		id: 'video-uploads',
		title: 'Uploads back up',
		objective: 'Teachers now film in 4K and upload an average of three 120 MB clips a second. Keep watch pages within 200 ms and segments within 300 ms. Reply to 95% of uploads within a second, have 95% of videos ready to play within 10 s with no backlog building up, and stay within $56 per hour.',
		stack: ['Node.js', 'RabbitMQ', 'FFmpeg', 'Amazon S3'],
		seconds: 24,
		videos: 400,
		classes: [watchPage(24), segment(36), waves(upload(3, 120), 1)],
		budget: 56,
		targets: [
			{ metric: m.pageP95, threshold: 200, maximum: true },
			{ metric: m.segmentP95, threshold: 300, maximum: true },
			{ metric: m.uploadP95, threshold: 1000, maximum: true },
			{ metric: m.readyP95, threshold: 10, maximum: true },
			{ metric: m.uploadsFailed, threshold: 0, maximum: true },
			{ metric: m.uploadsProcessing, threshold: 5, maximum: true },
			{ metric: m.cost, threshold: 56, maximum: true },
		],
		observations: [m.uploadsStored, m.failed, m.egress, m.lease],
	},
	{
		id: 'video-viral',
		title: 'A video goes viral',
		objective: 'A teacher’s ten-minute bread video is everywhere. Five times as many viewers arrive, and four in five want that one video. Keep watch pages within 200 ms and segments within 300 ms, keep uploads flowing, and stay within $70 per hour.',
		stack: ['Cloudflare', 'Redis', 'Node.js', 'PostgreSQL', 'Amazon S3'],
		seconds: 24,
		videos: 400,
		classes: [waves(watchPage(120, 0.8), 8), waves(segment(180, 0.8), 12), upload(3, 120)],
		budget: 70,
		targets: [
			{ metric: m.pageP95, threshold: 200, maximum: true },
			{ metric: m.segmentP95, threshold: 300, maximum: true },
			{ metric: m.uploadP95, threshold: 1000, maximum: true },
			{ metric: m.uploadsFailed, threshold: 0, maximum: true },
			{ metric: m.uploadsProcessing, threshold: 5, maximum: true },
			{ metric: m.cost, threshold: 70, maximum: true },
		],
		observations: [m.failed, m.egress, m.lease, m.readyP95],
	},
	{
		id: 'video-views',
		title: 'Counting views',
		objective: 'The school wants a view count under every video and a trending list. Each play generates a view event. Keep watch pages within 200 ms and segments within 300 ms, count views within 10 s, keep uploads flowing, and stay within $85 per hour.',
		stack: ['Kafka', 'ClickHouse', 'PostgreSQL', 'Node.js'],
		seconds: 24,
		videos: 400,
		classes: [waves(watchPage(120, 0.8), 4), waves(segment(180, 0.8), 6), waves(view(120), 4), upload(3, 120)],
		budget: 85,
		targets: [
			{ metric: m.pageP95, threshold: 200, maximum: true },
			{ metric: m.segmentP95, threshold: 300, maximum: true },
			{ metric: m.countDelay, threshold: 10, maximum: true },
			{ metric: m.failed, threshold: 1, maximum: true },
			{ metric: m.uploadsFailed, threshold: 0, maximum: true },
			{ metric: m.uploadsProcessing, threshold: 5, maximum: true },
			{ metric: m.cost, threshold: 85, maximum: true },
		],
		observations: [m.viewsCounted, m.egress, m.lease],
	},
	{
		id: 'video-zone-failure',
		title: 'Zone drill',
		objective: 'The cloud provider is running a zone drill: Site A loses power from 6 s to 12 s, then Site B from 16 s to 22 s. Keep failed requests at or below 5% (requests in flight on a machine that loses power are lost), keep watch pages and segments within 300 ms at the 95th percentile, and stay within $120 per hour.',
		stack: ['NGINX', 'Node.js', 'PostgreSQL replica', 'Site B'],
		seconds: 26,
		videos: 400,
		classes: [watchPage(120, 0.8), segment(180, 0.8), view(120), upload(3, 120)],
		budget: 120,
		drill: [{ site: 'Site A', from: 6, until: 12 }, { site: 'Site B', from: 16, until: 22 }],
		targets: [
			{ metric: m.failed, threshold: 5, maximum: true },
			{ metric: m.pageP95, threshold: 300, maximum: true },
			{ metric: m.segmentP95, threshold: 300, maximum: true },
			{ metric: m.cost, threshold: 120, maximum: true },
		],
		observations: [m.uploadsFailed, m.uploadsStored, m.viewsCounted, m.egress, m.lease],
	},
	{
		id: 'video-debrief',
		title: 'Final review',
		objective: 'The interviewer replays everything at once: viral viewers, a view for every watch, 4K uploads, and the zone drill. Serve 99% of watch pages and segments within 500 ms, reply to uploads within a second and have them ready within 10 s, count views within 10 s, fail at most 5% of requests, and keep the bill at or below $90,000 a month.',
		stack: ['Every machine you built'],
		seconds: 30,
		videos: 400,
		classes: [watchPage(120, 0.8), segment(180, 0.8), view(120), upload(3, 120)],
		budget: 123,
		drill: [{ site: 'Site A', from: 8, until: 14 }, { site: 'Site B', from: 20, until: 26 }],
		scorecard: true,
		targets: [
			{ metric: m.pageP99, threshold: 500, maximum: true },
			{ metric: m.segmentP99, threshold: 500, maximum: true },
			{ metric: m.uploadP95, threshold: 1000, maximum: true },
			{ metric: m.readyP95, threshold: 10, maximum: true },
			{ metric: m.countDelay, threshold: 10, maximum: true },
			{ metric: m.failed, threshold: 5, maximum: true },
			{ metric: m.monthly, threshold: 90000, maximum: true },
		],
		observations: [m.pageP95, m.segmentP95, m.uploadsFailed, m.viewsCounted, m.egress, m.cost],
	},
];

export const videoActById = new Map(videoActs.map(act => [act.id, act]));
