// Senior: one system design interview, played live. Copper Pot Cooking School opens its recipe videos to the
// public, and each level adds the next question an interviewer asks: where do the files live, what happens when
// uploads pile up, what happens when one video goes viral, how do you count every view, and what happens when a
// whole site loses power.
import type { BuildingRecord, CableRecord, FloorRecord } from '../game/placeables/defs';
import type { RequestClass } from '../game/service/workload';
import type { BuildingType } from '../game/placeables/catalog';
import type { LiveEvent } from '../game/live/timeline';
import type { LiveChapter } from './level';
import type { TableDef } from '../game/resources/statement';
import { building, cacheAsideCables, cacheAsidePlatform } from '../game/placeables/layouts';

const wire = (from: string, to: string): Omit<CableRecord, 'id'> => ({ type: 'cable', from, to });
function floor(buildings: readonly BuildingRecord[], cables: readonly Omit<CableRecord, 'id'>[]): FloorRecord {
	return { buildings: [...buildings], cables: cables.map((c, i) => ({ ...c, id: 'cable-' + (i + 1) })) };
}

/** A watch page: the video's title, description and counts, read from the database. */
const watchPage = (perSecond: number, hot = 0.1): RequestClass =>
	({ id: 'page', label: 'Watch pages', op: 'page', perSecond, sizeMB: 0, hot, keys: 400, promiseMs: 200 });
/** Two seconds of video, read from object storage. */
const segment = (perSecond: number, hot = 0.1): RequestClass =>
	({ id: 'segment', label: 'Video segments', op: 'segment', perSecond, sizeMB: 2, hot, keys: 400, promiseMs: 300 });
/** One play, counted for the video and the trending list. */
const view = (perSecond: number, hot = 0.8): RequestClass =>
	({ id: 'view', label: 'Views', op: 'view', perSecond, sizeMB: 0, hot, keys: 400, promiseMs: 200 });
/** A teacher's clip: the reply is the receipt; the video is ready once it is transcoded and stored. */
const upload = (perSecond: number, sizeMB: number, promiseMs: number): RequestClass =>
	({ id: 'upload', label: 'Uploads', op: 'upload', perSecond, sizeMB, hot: 0, keys: 1000, promiseMs });

/** Every few seconds a wave of `factor` times the traffic for `forMs`. */
const waves = (factor: number, forMs: number, label: string, cls?: string): LiveEvent =>
	({ kind: 'burst', cls, factor, forMs, label });

const modem = building('modem', 'modem', 0, 0);
const app = building('nodejs', 'nodejs', 7, 0);
const postgres = building('postgresql', 'postgresql', 14, -5);
const s3 = building('s3', 's3', 14, 5);

/** The first design: pages from PostgreSQL, files in S3. */
const firstDesign = [modem, app, postgres, s3];
const firstCables = [wire('modem', 'nodejs'), wire('nodejs', 'postgresql'), wire('nodejs', 's3')];
/** Uploads go through RabbitMQ to FFmpeg, which stores the finished video. */
const pipeline = [building('rabbitmq', 'rabbitmq', 11, 10), building('ffmpeg', 'ffmpeg', 16, 11), building('ffmpeg-2', 'ffmpeg', 19, 11)];
const pipelineCables = [wire('nodejs', 'rabbitmq'), wire('rabbitmq', 'ffmpeg'), wire('rabbitmq', 'ffmpeg-2'), wire('ffmpeg', 's3'), wire('ffmpeg-2', 's3')];

/** The viral design: Cloudflare in front, NGINX over three platforms that read watch pages through Redis (cache-aside). */
const viralDesign = [modem, cacheAsidePlatform('nodejs', 7, 0), postgres, s3, ...pipeline, building('cloudflare', 'cloudflare', 3, -5), building('nginx', 'nginx', 3, 4),
	building('redis', 'redis', 11, -10), cacheAsidePlatform('nodejs-2', 2, 10), cacheAsidePlatform('nodejs-3', 2, 15)];
const viralCables = [wire('modem', 'cloudflare'), wire('cloudflare', 'nginx'), ...['nodejs', 'nodejs-2', 'nodejs-3'].flatMap(a => [wire('nginx', a),
	...cacheAsideCables(a, 'redis', 'postgresql'), wire(a, 's3'), wire(a, 'rabbitmq')]),
	...pipelineCables.filter(c => c.from !== 'nodejs')];

const web: BuildingType[] = ['nodejs', 'nginx', 'postgresql', 's3'];
const media: BuildingType[] = [...web, 'rabbitmq', 'ffmpeg'];
const edge: BuildingType[] = [...media, 'cloudflare', 'redis', 'pgbouncer'];
const analytics: BuildingType[] = [...edge, 'kafka', 'clickhouse'];

/** Two sites, A north and B south. Machines between and beside them span the region. */
const siteA = { id: 'site-a', label: 'Site A', from: { u: 12, v: -17 }, to: { u: 26, v: -3 } };
const siteB = { id: 'site-b', label: 'Site B', from: { u: 12, v: 3 }, to: { u: 26, v: 17 } };
const regional = [
	modem, building('cloudflare', 'cloudflare', 4, 0), building('nginx', 'nginx', 9, 0),
	building('s3', 's3', 31, -6), building('rabbitmq', 'rabbitmq', 31, 0), building('ffmpeg', 'ffmpeg', 36, -2), building('ffmpeg-2', 'ffmpeg', 36, 2),
	building('kafka', 'kafka', 31, 6), building('clickhouse', 'clickhouse', 36, 7),
];
/** In the drill the database holds the videos table and the platforms' Query modules select from it. */
const videos: TableDef = { name: 'videos', key: 'id', rows: 256, columns: [{ name: 'title', values: ['Bread', 'Stock', 'Knife skills', 'Dumplings', 'Pie crust'] }, { name: 'minutes', range: [2, 20] }] };
const inSiteA = [cacheAsidePlatform('nodejs', 15, -7, undefined, videos.name), cacheAsidePlatform('nodejs-2', 15, -13, undefined, videos.name), building('postgresql', 'postgresql', 23, -7),
	building('redis', 'redis', 23, -13)];
const drillCables = [
	wire('modem', 'cloudflare'), wire('cloudflare', 'nginx'), wire('nginx', 'nodejs'), wire('nginx', 'nodejs-2'),
	...['nodejs', 'nodejs-2'].flatMap(a => [...cacheAsideCables(a, 'redis', 'postgresql'), ...['s3', 'rabbitmq', 'kafka'].map(t => wire(a, t))]),
	wire('rabbitmq', 'ffmpeg'), wire('rabbitmq', 'ffmpeg-2'), wire('ffmpeg', 's3'), wire('ffmpeg-2', 's3'), wire('kafka', 'clickhouse'),
];

export const senior: LiveChapter = {
	id: 'video-school', rank: 'Senior', title: 'The Video School',
	premise: 'Copper Pot Cooking School opens its recipe videos to the public. Design the site the way an interviewer would ask you to: one question at a time, while it runs.',
	levels: [
		{
			id: 'first-design', title: 'First design',
			brief: 'Viewers open watch pages and stream two-second video segments; teachers upload clips. The school built pages on Node.js and PostgreSQL and nothing else, so every video request fails. Videos are large files, and large files belong in object storage. Keep 95% of requests on time and the whole site within $48 an hour.',
			hints: ['Place Amazon S3 and cable the server platform to it.', 'Watch pages stay in PostgreSQL; segments and uploads go to S3.'],
			start: floor([modem, app, postgres], [wire('modem', 'nodejs'), wire('nodejs', 'postgresql')]),
			palette: web,
			workload: [watchPage(24), segment(36), upload(0.4, 40, 5000)],
			timeline: { events: [] },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'costRate', atMost: 48 }],
			holdMs: 3000,
		},
		{
			id: 'uploads-back-up', title: 'Uploads back up',
			brief: 'Teachers now film in 4K: three 120 MB clips a second, in waves. The server platform transcodes each one before it replies, so viewers wait behind uploads. A queue lets the platform reply at once and hand the work to transcoding workers. Reply to uploads within a second, keep the job queue short and stay within $56 an hour.',
			hints: ['Place RabbitMQ and cable the platform to it; place FFmpeg workers, cable RabbitMQ to each and each to S3.',
				'Jobs waiting counts clips no worker has picked up. Add FFmpeg workers (or tiers) until the waves drain.'],
			start: floor(firstDesign, firstCables),
			palette: media,
			workload: [watchPage(24), segment(36), upload(3, 120, 1000)],
			timeline: { loopMs: 3000, events: [{ at: 1000, event: waves(2.5, 1000, 'Teachers upload after class', 'upload') }] },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'backlog', atMost: 3 }, { meter: 'costRate', atMost: 56 }],
			holdMs: 4000,
		},
		{
			id: 'video-goes-viral', title: 'A video goes viral',
			brief: 'A ten-minute bread video is everywhere. Five times as many viewers arrive in waves, and four in five want that one video. A CDN keeps copies of popular files near viewers and passes the rest to the origin; Redis keeps the hot watch page. Stay within $70 an hour.',
			hints: ['Put Cloudflare between the dock and the rest of the site: cable the dock to Cloudflare and Cloudflare to the server platform.',
				'Redis only answers what it is asked. On the platform, a Query asks Redis first; a miss leaves by its failed lift, so send it on to a Query on PostgreSQL and then to a Query that keeps the row in Redis, before the Reply.',
				'A miss takes three Queries on the platform, and the platform does the work of each. More platforms behind NGINX share it.'],
			start: floor([...firstDesign, ...pipeline], [...firstCables, ...pipelineCables]),
			palette: edge,
			workload: [watchPage(90, 0.8), segment(140, 0.8), upload(2.5, 120, 1000)],
			timeline: { loopMs: 3000, events: [{ at: 1000, event: waves(1.6, 1000, 'The bread video trends', undefined) }] },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'backlog', atMost: 5 }, { meter: 'costRate', atMost: 70 }],
			holdMs: 4000,
		},
		{
			id: 'counting-views', title: 'Counting views',
			brief: 'The school wants a view count under every video. Each play adds one to the video\'s row, and four in five plays are the bread video, so they all wait for the same row lock. An event log takes each view at once and hands batches to an analytics store that adds them up in columns. Stay within $85 an hour.',
			hints: ['Place Apache Kafka and ClickHouse. Cable the platforms to Kafka and Kafka to ClickHouse.',
				'Views then skip PostgreSQL entirely.'],
			start: floor(viralDesign, viralCables),
			palette: analytics,
			workload: [watchPage(90, 0.8), segment(140, 0.8), view(90), upload(2.5, 120, 1000)],
			timeline: { events: [] },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'backlog', atMost: 5 }, { meter: 'costRate', atMost: 85 }],
			holdMs: 4000,
		},
		{
			id: 'zone-drill', title: 'Zone drill',
			brief: 'The cloud provider runs a drill: Site A loses power, then Site B. Every platform, database and cache stands in Site A, so the first blackout takes the whole site down. The load balancer, CDN and managed services span both sites. Requests in flight on a machine that loses power are lost, so keep 90% on time and stay within $120 an hour.',
			hints: ['Build in Site B: a server platform behind NGINX, a second PostgreSQL and a second Redis. Nobody edits watch pages here, so the second database already holds the same videos table.',
				'Fit the new platform like the Site A ones: a Query asks its Redis first, and a miss goes on to a Query on its PostgreSQL and one that keeps the row in Redis. Cable it to S3, RabbitMQ and Kafka too. It answers watch pages while Site A is dark.',
				'While Site A is dark, the Site B platform carries every request alone: size its tier for the whole load.',
				'Moving everything to Site B fails when Site B goes dark.'],
			start: floor([...regional, ...inSiteA], drillCables),
			palette: analytics,
			zones: [siteA, siteB],
			workload: [{ ...watchPage(90, 0.8), keys: 255, table: 'videos' }, segment(140, 0.8), view(90), upload(2.5, 120, 1000)],
			tables: [videos],
			timeline: {
				loopMs: 4000,
				events: [
					{ at: 800, event: { kind: 'outage', target: 'site-a', forMs: 800, label: 'Site A loses power' } },
					{ at: 2400, event: { kind: 'outage', target: 'site-b', forMs: 800, label: 'Site B loses power' } },
				],
			},
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 90 }, { meter: 'costRate', atMost: 120 }],
			holdMs: 4500,
		},
	],
};
