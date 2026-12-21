import type { Machine } from './topology';
import type { Trace } from './workload';
import type { Kernel } from '../game/engine/kernel';
import { targets } from '../game/stations/routing';

/** Small requests' worth of app processing to transcode one megabyte of uploaded video on the spot. */
const transcodeWorkPerMB = 0.5;
/** Small requests' worth of app processing to receive one megabyte and hand it to a job queue. */
const receiveWorkPerMB = 0.02;

/** Small requests' worth of app processing to take a view: a tiny POST with nothing to render. */
const viewWork = 0.1;

/** The job queue an app hands a job of `lane` to, when one is cabled: the first that takes every lane or that one. */
function jobQueue(k: Kernel, app: Machine, lane?: string) {
	return targets(k, app).find(n => n.kind === 'broker' && (n.lane === undefined || n.lane === lane));
}

/**
 * How much processing a request takes at an app server, in small requests' worth. An upload is transcoded on the
 * spot unless the app can hand it to a job queue, which costs only receiving it.
 */
function appWork(t: Trace, app: Machine, k: Kernel) {
	if (t.op === 'view') return viewWork;
	if (t.op !== 'upload') return 1;
	const perMB = jobQueue(k, app) ? receiveWorkPerMB : transcodeWorkPerMB;
	return Math.max(1, (t.sizeMB ?? 0) * perMB);
}

/** The object storage an app writes uploads to and fetches segments from. */
function objectStore(k: Kernel, app: Machine) {
	return targets(k, app).find(n => n.kind === 'object');
}

/**
 * Sends a media request on from an app server. An upload goes to the job queue when one is cabled; otherwise it
 * was transcoded here (its work was reserved on admission) and is stored. A segment is fetched from storage.
 */
function routeMedia(k: Kernel, t: Trace, app: Machine, at: number) {
	if (t.op === 'view') return routeView(k, t, app, at);
	if (t.op === 'render') return routeRender(k, t, app, at);
	if (t.op === 'post') return routePost(k, t, app, at);
	const queue = t.op === 'upload' ? jobQueue(k, app) : undefined;
	if (queue) return k.path.hop(t, app, queue, at, { role: 'web', reason: 'Queue transcode of video ' + t.key });
	const store = objectStore(k, app);
	if (!store) return k.path.reject(t, at, app.label + ' has no object storage connected for video files.');
	const reason = t.op === 'upload' ? 'Store transcoded video ' + t.key : 'Fetch segment of video ' + t.key;
	k.path.hop(t, app, store, at, { role: 'store', via: app.id, reason });
}

/**
 * Sends a post on. With a job queue cabled, its copies become jobs there and the post is answered once they are
 * queued. Without one the request writes every reader's copy to the database itself, and answers after the last.
 */
function routePost(k: Kernel, t: Trace, app: Machine, at: number) {
	const copies = t.fanOut ?? 1;
	const queue = jobQueue(k, app, t.lane);
	if (queue) return k.path.hop(t, app, queue, at, { role: 'web', reason: 'Queue ' + copies + ' feed copies of post ' + t.key });
	const db = targets(k, app).find(n => n.kind === 'primary');
	if (!db) return k.path.reject(t, at, app.label + ' has no database or job queue cabled to keep posts.');
	t.work = copies;
	k.path.hop(t, app, db, at, { role: 'store', via: app.id, reason: 'Write post ' + t.key + ' to ' + copies + ' feeds' });
}

/** Sends a render job to the queue cabled to the app that takes its lane. A job no queue takes is refused. */
function routeRender(k: Kernel, t: Trace, app: Machine, at: number) {
	const queue = jobQueue(k, app, t.lane);
	if (!queue) return k.path.reject(t, at, app.label + ' has no queue cabled that takes ' + (t.lane ?? 'render') + ' jobs.');
	k.path.hop(t, app, queue, at, { role: 'web', reason: 'Queue ' + (t.lane ? t.lane + ' ' : '') + 'render of shot ' + t.key });
}

/**
 * Counts a view: appended to the event log when one is cabled, otherwise an increment of the video's row in the
 * database, which waits for the row lock behind every other view of that video.
 */
function routeView(k: Kernel, t: Trace, app: Machine, at: number) {
	const log = targets(k, app).find(n => n.kind === 'stream');
	if (log) return k.path.hop(t, app, log, at, { role: 'web', reason: 'Append view of video ' + t.key });
	const db = targets(k, app).find(n => n.kind === 'primary');
	if (!db) return k.path.reject(t, at, app.label + ' has nowhere to count views.');
	k.path.hop(t, app, db, at, { role: 'store', via: app.id, reason: 'Add a view to video ' + t.key });
}

const media = { work: appWork, route: routeMedia };
export const mediaOperations = { segment: media, upload: media, view: media, render: media, store: media, count: media, post: media };
