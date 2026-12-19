import { lastSeen, meetsRevision, observe } from '../../game/resources/observed-revision';
import { ReturnDelivery } from '../../game/return-delivery';
import { boundKey, keyCollectionMs, rowPageLimit, type RowBinding } from '../../game/resources/row-binding';
import { rowReadBaseMs, rowWriteMs, type Row } from '../../game/resources/rows';
import type { Traffic, Packet } from '../../game/traffic';
import { exitFor, opposite, returnTile, type CallRefusal, type Step, type TrainCar } from '../../game/resources/module-grid';
import { roofWidth } from '../../game/resources/node-program';
import type { EventScheduler } from '../../game/world';
import { ConnectionPool, defaultPoolWaitMs, flatQueryMs } from '../connection-pool';
import {
	equipment,
	equipmentName,
	inFlight,
	transitDelay,
	recordTransit,
	type Transit,
	type Network,
	type Cable,
	type Crossing,
	type Unit,
	type Role,
} from './network';
import { append, collectionRequest, consume, drain, upload, podAdmissionsPerSecond, servesPosts, wantsHeadline,
	type CollectionRequest, type Data, type Operation, type Request, type StreamKind } from './operations';
import type { CityState, CityEvent, CitySample, CitySecond, ReadAttempt, TableRead, UploadIntent } from './state';
import { advancePrivateWork, backgroundTrip, sendReplicaCopy, startInboxCopy, type RenderRecord } from './background';
import { CityRenderQueue } from './render-queue';
import { replyQuality, scoreOffer, scoreReply } from './score';
import { cacheIsLive, cacheLookup } from '../cache-policy';
import { admitProgram, bindingRole, enterModule, finishInstruction, completeCall, canLimitRead, canReplyEmpty, canRouteRefusal, canSetWriteAck, canSplitRoof, collectionCallKind, namedCallLead, readsHeadline, rowSide, stopInstruction,
	type PreparedQuery, type RoofPort } from './application-roof';
import { assembleCollection, resultLabels, resultNames, stampCollectionResult, type CollectionFitting, type CollectionResult, type ResultLabel } from '../../game/resources/collection-assembly';
import { bindLinkedWrite, exactLinkedReply, hasEmbeddedComponent, linkedWriteMs, openLinkedTable, packLinkedPage, packLinkedRows, planLinkedRead, upsertLinkedRow, type LinkedTable, type RecordMutation, type RecordOffer, type RowTrain } from './linked-tables';
import { completeRangeRow, nextRangeRow, rangeOwner, recordRangeWrite, startRangeMove,
	type RangeAction, type RangeEvent, type RangeTransfer } from './table-range';
import { advanceResultTrain, carDeparture, resultTrain, type ResultTrain, type TrainItem } from './result-train';
import { appRoute, canonicalEndpoint, datasetFor, handles, type AppRoute } from './app-program';
import { closeFeed, exactFeed, followedAuthors, newestPost, openFeed, packFeed, publish, readFeed, storePost, type Publication } from './publications';
import { canCheckFilmAgain, filmKey, readFilm, type FilmAddress, type FilmListener, type FilmPickup, type FilmPickupProfile,
	type Rendition, type ScreeningMode, type ScreeningWave } from './film-delivery';
import { FilmNotices } from './film-notices';
import { FilmLog } from './film-log';
import {
	checkCityAccess,
	cityAccessJobs,
	cityAccessRule,
	cityActors,
	cityDecisionLabels,
	cityListings,
	guestPreview,
	newCatalog,
	privatePreview,
	type CityAccessCheck,
	type CityAccessImpact,
	type CityAccessOutcome,
	type CityAccessResult,
} from './access';

/** The engine that hosts the city's requests: its clock, its event queue, its ids and its traffic record. */
/** How long a rack's health report takes from its machine to the relay beside the bay. */
const reportHopMs = 3;
/** Each SQL server has its own connection pool. */
const sqlConnections = 2;
const commitApplyMs = 20;
const raiseCarMs = 2;
const unloadCarMs = 4;
const batchKeyProbeMs = 3;
const extraAuthorProbeMs = 8;

export interface CityHost extends EventScheduler<CityEvent> {
	readonly now: number;
	readonly traffic: Traffic;
	allocateId(): number;
	/** Visits every event still to come. */
	eachPending(visit: (event: CityEvent) => void): void;
}

/**
 * The requests of the city. Each one is a chain of events on the engine that hosts it: `open` and `close` are the
 * two ends of a second, and `handle` takes each event at its own time.
 */
export class CityTraffic implements RenderRecord {
	readonly renders: CityRenderQueue;
	private readonly notices: FilmNotices;
	private readonly filmLog: FilmLog;
	private readonly returns: ReturnDelivery<Request, Transit[], 'preview' | 'read' | undefined>;
	private readonly load = new Map<string, number>();
	private readonly closedAdmissions = new Map<string, number>();
	private readonly rowTables = new WeakMap<Data, {
		rows: readonly Row[]; indexed: boolean; store: ReturnType<typeof openLinkedTable>;
	}>();
	private readonly gatewayRedirects = new Map<string, number>();
	readonly publicFailures = new Map<Operation, { count: number; target: string; detail: string }>();
	readonly publicSuccesses = new Map<Operation, number>();
	constructor(
		private readonly s: CityState,
		private readonly net: Network,
		private readonly host: CityHost,
		private readonly accessObserved: (result: CityAccessResult) => void,
		private readonly replyObserved?: (sample: CitySample) => void,
	) {
		s.returnWells ??= {};
		for (const [id, work] of Object.entries(s.sqlWork))
			for (const { r, at } of work.waiting) this.packets.enqueue(this.packet(r), id, at);
		this.host.eachPending(event => {
			if (event.kind !== 'table-query' || event.stopped) return;
			const end = event.r.roof?.active?.end;
			if (end !== undefined) this.packets.stay(this.packet(event.r), event.node, event.startedAt, event.startedAt, end);
		});
		this.notices = new FilmNotices(net, host.traffic, host, s.filmPickups,
			(listener, logged) => {
				if (!net.up(listener.host)) return false;
				// The gateway owns the broker subscriber's public connection, independently of the app's Pods.
				if (logged && listener.gateway) {
					const { id, epoch } = listener.gateway;
					return net.up(id) && (net.units.get(id)?.gatewayEpoch ?? 0) === epoch;
				}
				return listener.pod === undefined || !!s.fleets[listener.host]?.copies.some(copy => copy.id === listener.pod);
			},
			(pickup, at) => this.askForFilm(pickup, Math.max(at, pickup.opensAt ?? at)),
			(dispatch, delivered, at) => this.filmLog.complete(dispatch, delivered, at));
		this.filmLog = new FilmLog(s, net, host, host.traffic,
			(pickup, dispatch, packet, at) => this.notices.forward(pickup, dispatch, packet, at));
		this.renders = new CityRenderQueue(s, net, host, host.traffic, (address, at) => {
			const pickup = s.filmPickups[filmKey(address)];
			if (pickup) this.announce(pickup, at);
		});
		this.returns = new ReturnDelivery({
			send: (request, wire, at) => {
				const path = this.net.resolve(wire);
				if (!path) {
					this.noteWanInterruption(request, wire);
					this.noteLostHost(request, wire);
					return null;
				}
				if (!this.net.send(path, true)) {
					request.wanFailure ??= this.net.wanFull(path);
					return null;
				}
				request.trace.push('Reply · ' + path.at(-1)!.to + ' → ' + path.at(-1)!.from);
				if (request.readCallerId !== undefined) {
					const attempt = this.s.readAttempts[request.id];
					if (attempt) attempt.replyAt = at;
				}
				return { due: this.travel(request, path, at, true), dropped: path.some(hop => hop.dropped) };
			},
			receive: (request, wire) => {
				const path = this.net.resolve(wire);
				if (!path) {
					this.noteWanInterruption(request, wire);
					this.noteLostHost(request, wire);
				}
				return path?.every(cable => !cable.blocksReply) ?? false;
			},
			schedule: (r, index, due, resume, dropped) => this.host.schedule(due,
				{ kind: 'reply', node: '', r, returnIndex: index, resume, dropped }),
			consumed: (r, wire, at, resume) => {
				if (r.readCallerId !== undefined) {
					this.readReturned(r.id, at);
					return true;
				}
				const receipt = r.sqlCommit;
				if (receipt?.replica && this.net.cables.get(wire.at(-1)!.id)?.to === receipt.replica) {
					receipt.acknowledgedAt = at;
					r.trace.push(receipt.writer + ' received confirmation from ' + receipt.replica + '.');
					if (this.dropPaymentReply(r, at)) return true;
				}
				const call = r.roof?.active;
				if (call && this.net.cables.get(wire.at(-1)!.id)?.from === r.handler) {
					r.path.length = call.depth;
					this.resumeProgram(r, at, !resume);
					return true;
				}
				if (!resume) return false;
				r.path.pop();
				const app = this.net.units.get(r.from);
				if (!app) this.fail(r, at, 'Calling app unavailable.');
				else if (resume === 'read') this.hop(r, app, this.readRole(r, app), at);
				else if (r.access?.decision || this.authorize(r, app, at)) this.hop(r, app, 'object', at);
				return true;
			},
			finish: (r, at, delivered) => {
				if (delivered) this.deliver(r, at);
				else this.fail(r, at, r.committed ? 'Acknowledgement lost after commit.'
					: r.routeFailure?.kind === 'interrupted-host' ? 'Reply lost on the connection to ' + r.routeFailure.station + '.'
					: 'Return path unavailable.');
			},
		});
	}
	get timeMs() { return this.host.now; }
	/** Every request as it crosses the city's cables and waits at its machines. */
	get packets() { return this.host.traffic; }
	/** The meters of a second start from nothing. */
	begin() {
		this.net.clearTraffic();
		for (const [well, ready] of Object.entries(this.s.returnWells))
			if (ready <= this.host.now) delete this.s.returnWells[well];
		this.load.clear();
		this.closedAdmissions.clear();
		this.gatewayRedirects.clear();
		this.publicFailures.clear();
		this.publicSuccesses.clear();
	}
	/** The meters of the second under way, as plain data for a save. */
	meters(): CitySecond {
		return { load: [...this.load], admissionRefusals: [...this.closedAdmissions], redirects: [...this.gatewayRedirects], failures: [...this.publicFailures],
			successes: [...this.publicSuccesses], cables: [...this.net.traffic], replies: [...this.net.replies] };
	}
	/** Goes on with the second a save was taken in. */
	resume(second: CitySecond) {
		this.begin();
		for (const [id, used] of second.load) this.load.set(id, used);
		for (const [id, count] of second.admissionRefusals ?? []) this.closedAdmissions.set(id, count);
		for (const [id, count] of second.redirects) this.gatewayRedirects.set(id, count);
		for (const [op, failure] of second.failures) this.publicFailures.set(op, failure);
		for (const [op, id] of second.successes) this.publicSuccesses.set(op, id);
		for (const [id, sent] of second.cables) this.net.traffic.set(id, sent);
		for (const [id, sent] of second.replies) this.net.replies.set(id, sent);
	}
	/** A second opens: retries leave the outbox, and replication and render work move on. */
	open() {
		advancePrivateWork(this.s, this.net, this.host, (from, kind, value, deleted, post) =>
			this.publishEvent(from, kind, value, deleted, post),
		this);
		this.renders.poll(this.host.now);
		this.refreshFilmLog();
	}
	refreshFilmLog() { this.filmLog.poll(this.host.now); }
	/** A health report as a background packet: from `sender` to its relay, then along `route` to the log, from `at`. */
	report(sender: string | undefined, route: readonly Crossing[], at: number) {
		const packet = this.packets.background();
		let t = at;
		if (sender) this.packets.leg(packet, sender, route.find(c => !c.trunk)!.from, t, t += reportHopMs);
		for (const c of route) this.packets.leg(packet, c.from, c.to, t, t += c.latency, c.back);
		this.packets.end(packet.id, t, false);
	}
	/** A second closes: the last order stays available for retry, along with any older retries still in flight. */
	close() {
		const retrying = new Set<number>();
		this.host.eachPending(event => {
			if ('r' in event && event.r.manual && event.r.operation === 'checkout') retrying.add(event.r.token);
		});
		for (const key in this.s.paymentReceipts) {
			const token = Number(key);
			if (token !== this.s.lastToken && !retrying.has(token)) delete this.s.paymentReceipts[token];
		}
	}
	act(
		op: Operation,
		options: { retry?: boolean; at?: number; manual?: boolean; access?: CityAccessCheck; reader?: string;
			promiseMs?: number; upload?: UploadIntent; film?: { address: FilmAddress; order: number }; screening?: number;
			record?: RecordOffer; edit?: Row; mutation?: RecordMutation; author?: string; requireReplicaAck?: boolean; collection?: CollectionRequest } = {},
	) {
		const s = this.s,
			id = this.host.allocateId(),
			start = options.at ?? this.host.now;
		s.serial = id;
		const upload = op === 'upload' ? options.upload : undefined;
		const film = op === 'play' ? options.film : undefined;
		const manual = options.manual !== false;
		const offerOrdinal = manual ? undefined : ++s.scheduledRequests;
		const routingOrder = upload?.order ?? film?.order ?? offerOrdinal ?? id;
		const token = upload?.intent ?? (op === 'checkout' && options.retry && s.lastToken ? s.lastToken : id);
		if (op === 'checkout' && options.manual !== false) s.lastToken = token;
		const role = op === 'private-report' ? 'log' : 'fiber';
		const inputs = s.layout.units.filter((n) => n.role === role);
		const input = inputs[(routingOrder - 1) % inputs.length];
		const r: Request = {
			id,
			operation: op,
			collection: collectionRequest(op, !!s.layout.feedAudience, options.collection),
			author: op === 'message' && options.author && Object.hasOwn(s.layout.feedAudience?.authors ?? {}, options.author)
				? options.author : undefined,
			promiseMs: options.promiseMs,
			requireReplicaAck: options.requireReplicaAck,
			offerOrdinal,
			routingOrder,
			dataset: datasetFor(s, op),
			start,
			key: 0,
			token,
			uploadStore: upload?.store ?? film?.address.store,
			uploadStarted: upload?.started,
			screening: upload && options.screening,
			film: film?.address,
			manual,
			from: input?.id ?? '',
			path: [],
			trace: [],
			visits: [],
			access: options.access,
			reader: (servesPosts(op) || op === 'linked-read' || op === 'linked-write') && options.reader ? { name: options.reader } : undefined,
			linked: op === 'linked-read' && options.record ? { offer: options.record, rows: {} } : undefined,
			edit: op === 'linked-write' && options.edit ? { ...options.edit } : undefined,
			mutation: op === 'linked-write' && options.mutation ? structuredClone(options.mutation) : undefined,
		};
		if (r.access) r.trace.push(cityActors[r.access.actor].label + ' · ' + cityAccessJobs[r.access.job].label);
		if (op === 'redirect' && s.latestShort) r.short = { ...s.latestShort };
		s.offered++;
		const drill = s.drillWindow;
		if (drill && id > (drill.afterRequest ?? Infinity) && start < drill.end * 1000) drill.arrivals++;
		scoreOffer(s.score, r);
		this.host.schedule(start, { kind: 'start', r, node: r.from });
		return id;
	}
	screen(sample: CitySample, mode: ScreeningMode) {
		const upload = sample.upload, profile = this.s.screeningProfile;
		if (!profile || !sample.ok || !upload?.store || !upload?.receipt) return;
		const now = this.host.now;
		const wave: ScreeningWave = {
			id: this.s.screenings.length + 1, source: sample, store: upload.store,
			startedAt: now, opensAt: now + profile.openAfterMs, mode, profile, uploads: {},
		};
		this.s.screenings.push(wave);
		// One public gateway sees the crowd. Each creator gets their own place in that gateway's app rotation.
		const banks = Math.max(1, this.net.targets(sample.units[0], 'gateway').length);
		for (let i = 0; i < profile.creators; i++) {
			const at = now + i * profile.uploadEveryMs;
			const id = this.act('upload', { at, screening: wave.id,
				upload: { order: upload.order + i * banks, started: at, store: wave.store } });
			wave.uploads[id] = null;
		}
		return wave.id;
	}
	watchFilm(sample: CitySample, rendition: Rendition) {
		const upload = sample.upload;
		if (!sample.ok || !upload?.store || !upload.receipt) return;
		const pickup = this.s.filmPickups[filmKey({ store: upload.store, file: upload.receipt.file, rendition })];
		if (!pickup) return this.openPickup(sample, rendition, this.s.filmPickupProfile, this.host.now);
		if (canCheckFilmAgain(pickup)) this.askForFilm(pickup, this.host.now, true);
	}
	private openPickup(sample: CitySample, rendition: Rendition, profile: FilmPickupProfile | undefined, at: number,
		push?: { listener?: FilmListener; fallbackAt?: number; logged?: boolean }) {
		const upload = sample.upload;
		if (!profile || !sample.ok || !upload?.store || !upload.receipt) return;
		const address = { store: upload.store, file: upload.receipt.file, rendition };
		const key = filmKey(address);
		if (this.s.filmPickups[key]) return;
		const pickup: FilmPickup = { address, upload: sample, profile, attempts: 0 };
		this.s.filmPickups[key] = pickup;
		if (!push) return this.askForFilm(pickup, at);
		pickup.noticeMode = true;
		pickup.opensAt = at;
		pickup.listener = push.listener;
		if (push.logged) pickup.loggedNotice = true;
		if (push.fallbackAt !== undefined)
			this.host.schedule(Math.max(at, push.fallbackAt), { kind: 'film-fallback', key });
		// A retry can acknowledge a film which has already finished.
		const object = this.s.objects[address.store];
		if (object && readFilm(address.store, object, address, this.host.now).status === 'Ready')
			this.announce(pickup, this.host.now);
	}
	private announce(pickup: FilmPickup, at: number) {
		if (pickup.loggedNotice) this.filmLog.publish(pickup, at);
		else this.notices.send(pickup, at);
	}
	private askForFilm(pickup: FilmPickup, at: number, manual = false) {
		if (pickup.pending !== undefined || pickup.deliveredAt !== undefined || (!manual && pickup.attempts >= pickup.profile.checks)) return;
		pickup.attempts++;
		pickup.pending = this.act('play', { at, film: { address: pickup.address, order: pickup.upload.upload!.order } });
	}
	private observeFilm(sample: CitySample, sent: number, at: number, correct: boolean) {
		const { address, reply } = sample.film!;
		const pickup = this.s.filmPickups[filmKey(address)];
		if (!pickup || pickup.pending !== sample.id) return;
		delete pickup.pending;
		pickup.last = sample;
		if (!correct) pickup.refused = (pickup.refused ?? 0) + 1;
		if (correct && reply?.status === 'Ready') pickup.deliveredAt = at;
		else if (!pickup.noticeMode || pickup.fallbackStarted)
			this.askForFilm(pickup, Math.max(at, sent + pickup.profile.checkEveryMs));
	}
	private listener(r: Request): FilmListener | undefined {
		const host = r.handler;
		if (!host) return;
		const last = r.path.findIndex(hops => this.net.cables.get(hops.at(-1)?.id ?? '')?.to === host);
		if (last < 0) return;
		const gateway = r.visits.map(id => this.net.units.get(id)).findLast(unit => unit?.role === 'gateway');
		return { host, pod: r.roof?.pod, returnPath: r.path.slice(0, last + 1),
			gateway: gateway && { id: gateway.id, epoch: gateway.gatewayEpoch ?? 0 } };
	}
	private finish(r: Request, at: number, ok: boolean, detail: string, businessReply = false, poolTimeout?: string) {
		this.packets.end(r.id, at, !ok && !businessReply);
		const elapsed = at - r.start, ms = +elapsed.toFixed(2),
			s = this.s;
		if (ok) {
			s.served++;
			if (!r.access && !r.film) this.publicSuccesses.set(r.operation, r.id);
			s.latencies.push(ms);
			if (s.latencies.length > 256) s.latencies.shift();
		} else s.failed++;
		let correct = r.checkoutCorrect;
		if (ok && (canSetWriteAck(r.operation, 'writer') || r.operation === 'linked-write' || r.requireReplicaAck)) {
			if (!r.sqlCommit) {
				correct = false;
				detail = 'A receipt arrived without a committed write.';
			} else if (r.requireReplicaAck && r.sqlCommit.acknowledgedAt === undefined) {
				correct = false;
				detail = 'Primary receipt delivered. The caller required replica confirmation.';
			}
		}
		const joined = wantsHeadline(r);
		const reply = joined ? r.briefing?.headline : servesPosts(r.operation) ? undefined : r.headlineReply;
		if (ok && r.operation === 'publish' && reply) s.headlineDataset = reply.dataset;
		const promisedDataset = r.expectedHeadlineDataset ?? reply?.dataset;
		const expectedHeadline = promisedDataset && r.openingHeadlines?.[promisedDataset];
		const posts = joined ? r.briefing?.posts : r.feedReply;
		const feed = servesPosts(r.operation) ? closeFeed(s.publications, r.id, ok ? posts : undefined) : undefined;
		const currentHeadline = ok && reply && expectedHeadline
			? reply.dataset === promisedDataset && (reply.recoveryEpoch ?? 0) === (expectedHeadline.recoveryEpoch ?? 0) &&
				(reply.version > expectedHeadline.version
					|| (reply.version === expectedHeadline.version && reply.deleted === expectedHeadline.deleted))
			: undefined;
		const fresh = joined && ok ? !!feed && exactFeed(feed) && currentHeadline === true
			: feed ? exactFeed(feed) : currentHeadline;
		if (ok && reply && expectedHeadline && reply.dataset !== promisedDataset)
			r.trace.push('Expected dataset ' + promisedDataset + '. Received ' + reply.dataset + '.');
		r.trace.push(detail);
		const sample: CityState['samples'][number] = {
			id: r.id,
			manual: r.manual,
			promiseMs: r.promiseMs,
			collection: r.collection,
			requireReplicaAck: r.requireReplicaAck,
			offerOrdinal: r.offerOrdinal,
			handler: r.handler,
			roof: r.roof,
			timing: { network: r.transportMs ?? 0, wait: (r.waitMs ?? 0) + (r.roof?.wait ?? 0),
				query: r.queryMs ?? 0, cpu: r.roof?.cpu, cpuWait: r.roof?.wait, replicaApply: r.replicaApplyMs },
			...(r.sqlCommit && { sqlCommit: r.sqlCommit }),
			operation: r.operation,
			ok,
			time: s.time,
			ms,
			detail,
			steps: r.trace,
			units: r.visits,
			cacheLookup: r.cacheLookup,
			...(poolTimeout && { poolTimeout }),
			...(r.admissionRefusal && { admissionRefusal: r.admissionRefusal }),
			...(r.routeFailure && { routeFailure: r.routeFailure }),
			...(r.wanFailure && { wanFailure: r.wanFailure }),
			...(r.operation === 'upload' && { upload: { intent: r.token, order: r.routingOrder ?? r.id,
				started: r.uploadStarted ?? r.start, elapsed: +(at - (r.uploadStarted ?? r.start)).toFixed(2),
				store: r.uploadStore, receipt: r.uploadReceipt } }),
		};
		if (r.film) {
			const returned = ok ? r.filmReply : undefined;
			correct = !!returned && filmKey(returned) === filmKey(r.film);
			sample.film = { address: r.film, requestedAt: r.start, reply: returned };
			this.observeFilm(sample, r.start, at, correct);
		}
		if (r.operation === 'linked-write') {
			sample.edit = r.edit;
			sample.mutation = r.mutation;
			sample.savedRow = r.savedRow;
			sample.committed = r.committed ?? false;
		}
		if (r.linked) {
			const returned = ok ? r.linked.reply : undefined;
			sample.records = { request: r.linked.offer.request, expected: r.linked.offer.expected, returned };
			correct = exactLinkedReply(returned, r.linked.offer.expected);
		}
		if (ok && reply && expectedHeadline) {
			sample.headline = { returned: reply.version, expected: expectedHeadline.version, stale: !currentHeadline };
		}
		if (joined && ok && reply && r.reader)
			sample.observedHeadline = observe(s.readerMemory, r.reader.name, { revision: reply.version, request: r.id }, reply.dataset);
		if (r.reader) sample.reader = r.reader;
		if (feed) {
			sample.feed = feed;
			const revision = newestPost(feed.returned);
			if (r.reader) {
				sample.feedRegression = !meetsRevision({ minimum: r.reader.known?.revision, returned: revision });
				if (revision !== undefined)
					sample.observedRevision = observe(s.readerMemory, r.reader.name, { revision, request: r.id }, r.dataset,
						this.postsMemoryScope(r));
			}
		}
		if (r.post !== undefined) sample.post = r.post;
		if (r.access) {
			const expected = checkCityAccess(r.access.job, r.access.actor, undefined, r.access.ownerId);
			let outcome: CityAccessOutcome = 'unavailable';
			if (r.access.violation) outcome = 'violation';
			else if (ok && r.access.impact) outcome = 'allowed';
			else if (ok && r.access.decision && r.access.decision !== 'allowed')
				outcome = expected === r.access.decision ? 'correct-refusal' : 'wrong-refusal';
			correct = outcome === 'violation' || outcome === 'wrong-refusal' ? false
				: outcome === 'correct-refusal' || outcome === 'allowed' ? true : undefined;
			sample.access = { ...r.access, id: r.id, outcome, replied: ok };
			if (outcome !== 'violation') s.access.totals[outcome]++;
			if (outcome !== 'violation') this.accessObserved(sample.access);
			this.rememberAccess(sample);
		}
		const drill = s.drillWindow;
		if (drill && (ok || businessReply) && r.id > (drill.afterRequest ?? Infinity) && r.start < drill.end * 1000) {
			if (at <= drill.end * 1000) drill.replies++;
			else drill.lateReplies = (drill.lateReplies ?? 0) + 1;
		}
		const began = r.uploadStarted ?? r.start;
		sample.quality = replyQuality(at - began, ok, correct, fresh, began, r.promiseMs);
		if (r.screening !== undefined) {
			const wave = s.screenings[r.screening - 1];
			sample.screening = r.screening;
			wave.uploads[r.token] = sample;
			if (wave.mode !== 'uploads') {
				const push = wave.mode === 'poll' ? undefined : { listener: this.listener(r), logged: wave.mode === 'log-notice',
					fallbackAt: wave.mode === 'notice-and-poll' ? wave.startedAt + (wave.profile.fallbackAfterMs ?? wave.profile.openAfterMs) : undefined };
				this.openPickup(sample, wave.profile.rendition, wave.profile.pickup, Math.max(at, wave.opensAt), push);
			}
		}
		scoreReply(s.score, r, elapsed, ok || businessReply, correct, fresh, ok);
		s.samples.push(sample);
		if (s.samples.length > 16) s.samples.shift();
		if (r.manual) s.lastManual = sample;
		this.replyObserved?.(sample);
	}
	private noteWanInterruption(r: Request, wire: readonly Transit[]) {
		for (const { id, epoch, wan } of wire) {
			const c = this.net.cables.get(id);
			if ((wan || c?.trunk) && (!c || (c.epoch ?? 0) !== epoch || !this.net.open(c))) {
				r.wanFailure = { link: id, kind: 'interrupted' };
				return;
			}
		}
	}
	private noteLostHost(r: Request, wire?: readonly Transit[]) {
		const { handler, roof } = r;
		if (!handler || !roof || this.s.fleets[handler]?.copies.some(c => c.id === roof.pod)) return;
		if (wire && !wire.some(({ id, epoch }) => {
			const cable = this.net.cables.get(id);
			return cable && (cable.from === handler || cable.to === handler) &&
				((cable.epoch ?? 0) !== epoch || !this.net.open(cable));
		})) return;
		r.routeFailure = { kind: 'interrupted-host', station: handler };
		return handler;
	}
	private fail(r: Request, at: number, detail: string, poolTimeout?: string): void {
		const prepared = r.roof?.trace.replyTrain;
		if (prepared && prepared.end === undefined) {
			prepared.end = r.hostStoppedAt ?? at;
			prepared.failed = true;
			// A booked outlet can be interrupted before its first car is sent.
			prepared.cars.length = 0;
		}
		this.packets.end(r.id, at, true);
		if (r.readCallerId !== undefined) {
			const pending = this.s.readAttempts[r.id];
			if (pending?.caller) pending.lost = { detail, at };
			else delete this.s.readAttempts[r.id];
			return;
		}
		if (r.branch) return this.settleBranch(r, at, undefined, detail, poolTimeout);
		this.s.routeFailures++;
		if (!r.access && !r.film) {
			const failure = this.publicFailures.get(r.operation);
			if (failure) failure.count++;
			else this.publicFailures.set(r.operation, { count: 1, target: r.visits.at(-1) ?? r.from, detail });
		}
		this.finish(r, at, false, detail, false, poolTimeout);
	}
	private split(r: Request, app: Unit, at: number, paths: Parameters<RoofPort['split']>[0]) {
		const run = r.roof!;
		if (!canSplitRoof(r.operation) || r.branch || run.branches || run.trace.steps.some(step => step.call))
			return this.fail(r, at, 'Split needs one read-only request before either Call.');
		const pod = this.s.fleets[app.id].copies.find(copy => copy.id === run.pod)!;
		const step = run.trace.steps.at(-1)!;
		this.s.roofSplits[r.id] = { parent: r, arrivals: [] };
		this.packets.end(r.id, at, false);
		for (const lane of [0, 1] as const) {
			const { direction, target } = paths[lane];
			const id = this.host.allocateId();
			const child: Request = {
				...r, id, branch: { parent: r.id, lane }, path: [], trace: [], visits: [],
				queryMs: 0, waitMs: 0, transportMs: 0,
				roof: { ...run, results: undefined, assembled: undefined, visited: run.visited.slice(), trace: {
					id, at: step.start, key: run.trace.key, stamp: run.trace.stamp,
					minimumRevision: run.trace.minimumRevision, steps: [{ ...step, out: direction }], end: at,
				}, cpu: 0, wait: 0 },
			};
			enterModule(child.roof!, pod, target, at, this.programPort(child, app, at));
		}
	}
	private settleBranch(r: Request, at: number, socket?: number, failure?: string, pool?: string): void {
		const branch = r.branch!;
		const group = this.s.roofSplits[branch.parent];
		if (!group || group.arrivals.some(lane => lane.request.branch?.lane === branch.lane)) return;
		const run = r.roof!;
		const receiving = socket !== undefined && run.grid[socket]?.kind === 'merge' ? 'Merge' : 'Pack';
		if (socket !== undefined) {
			const received = group.arrivals.length + 1;
			const step = { index: socket, arrive: at, start: at, end: at };
			if (receiving === 'Merge') run.trace.steps.push({ ...step,
				merge: { lane: branch.lane === 0 ? 0 : 1, received, total: 2 } });
			else run.trace.steps.push({ ...step, pack: { received, total: 2, strokes: 0, products: [] } });
			run.trace.end = at;
			this.packets.end(r.id, at, false);
		}
		group.arrivals.push({ request: r, at, socket, failure, pool });
		if (group.arrivals.length < 2) return;
		delete this.s.roofSplits[branch.parent];
		const parent = group.parent, roof = parent.roof!;
		roof.branches = group.arrivals.map(({ request, at: arrivedAt, failure }) =>
			({ lane: request.branch!.lane + 1, arrivedAt, trace: request.roof!.trace, failure }))
			.sort((left, right) => left.lane - right.lane);
		for (const { request: child } of group.arrivals) {
			if (parent.visits.at(-1) !== parent.handler) parent.visits.push(parent.handler!);
			parent.visits.push(...child.visits);
			parent.trace.push('Lane ' + (child.branch!.lane + 1), ...child.trace);
			parent.transportMs = (parent.transportMs ?? 0) + (child.transportMs ?? 0);
			parent.queryMs = (parent.queryMs ?? 0) + (child.queryMs ?? 0);
			parent.waitMs = (parent.waitMs ?? 0) + (child.waitMs ?? 0);
			roof.cpu += child.roof!.cpu;
			roof.wait += child.roof!.wait;
			parent.wanFailure ??= child.wanFailure;
			parent.routeFailure ??= child.routeFailure;
		}
		const failed = group.arrivals.find(visit => visit.failure);
		if (failed) return this.fail(parent, at, 'Lane ' + (failed.request.branch!.lane + 1) + ' · ' + failed.failure, failed.pool);
		if (socket === undefined || group.arrivals[0].socket !== socket)
			return this.fail(parent, at, 'Both lanes must reach the same ' + receiving + '.');
		for (const { request: child } of group.arrivals) {
			if (!child.roof?.results) continue;
			for (const label of resultLabels) {
				const result = child.roof.results[label];
				if (!result) continue;
				const error = stampCollectionResult(roof.results ??= {}, label, result.value, result.source);
				if (error) return this.fail(parent, at, 'Merge · ' + error);
			}
		}
		if (canonicalEndpoint(parent.operation) === 'read') {
			const [left, right] = group.arrivals.map(lane => lane.request.headlineReply);
			if (!left || !right || left.dataset !== right.dataset)
				return this.fail(parent, at, 'Pack needs two editions of the same headline.');
		}
		const app = this.net.units.get(parent.handler!);
		const pod = app && this.s.fleets[app.id]?.copies.find(copy => copy.id === roof.pod);
		if (!app || !pod || !this.net.up(app.id)) return this.fail(parent, at, 'Joining Pod unavailable.');
		const joined = parent.roof = {
			...roof, prefix: roof.trace,
			prepared: undefined,
			join: { socket, inputs: group.arrivals.map(({ request }) => ({ feedReply: request.feedReply, headlineReply: request.headlineReply })) },
			visited: [...new Set(group.arrivals.flatMap(visit => visit.request.roof!.visited))],
			trace: { ...roof.trace, at, steps: [], end: at },
		};
		enterModule(joined, pod, socket, at, this.programPort(parent, app, at));
	}
	private authorize(r: Request, n: Unit, at: number, ownerId?: string) {
		const access = r.access;
		if (!access) {
			this.fail(r, at, 'Access identity missing.');
			return false;
		}
		access.node ??= n.id;
		access.rule ??= cityAccessRule(this.s.access, access.node, access.job);
		access.ownerId = ownerId;
		access.decision = checkCityAccess(access.job, access.actor, access.rule, ownerId);
		r.trace.push(cityDecisionLabels[access.decision] + ' · ' + n.id);
		if (access.decision === 'allowed') return true;
		if (access.job === 'preview' && access.decision === 'sign-in-required') r.trace.push(guestPreview);
		this.respond(r, at);
		return false;
	}
	private rememberAccess(sample: CityState['samples'][number]) {
		const samples = this.s.accessSamples;
		const existing = samples.findIndex(previous => previous.id === sample.id);
		if (existing >= 0) samples[existing] = sample;
		else samples.push(sample);
		if (samples.length > 16) {
			const oldestOrdinary = samples.findIndex(previous => previous.access?.outcome !== 'violation');
			samples.splice(oldestOrdinary < 0 ? 0 : oldestOrdinary, 1);
		}
	}
	private accessEffect(r: Request, impact: CityAccessImpact, at: number) {
		const access = r.access;
		if (!access) return;
		access.impact = impact;
		if (checkCityAccess(access.job, access.actor, undefined, access.ownerId) === 'allowed') return;
		access.violation = true;
		const state = this.s.access;
		state.totals.violation++;
		if (impact === 'price-change') state.priceChanges++;
		else state.exposures++;
		if (!r.manual && r.start >= this.s.score.start * 1000) this.s.score.violations++;
		const result: CityAccessResult = { ...access, id: r.id, outcome: 'violation', replied: null };
		this.rememberAccess({
			id: r.id, operation: r.operation, ok: false, time: this.s.time, ms: Math.round(at - r.start),
			detail: 'Awaiting reply', steps: [...r.trace], units: [...r.visits], access: result,
		});
		this.accessObserved(result);
	}
	target(from: string, role: Role, ordinal = 0, dataset?: string, operation?: Operation, uploadStore?: string) {
		const eligible = this.net.targets(from, role);
		if (role === 'app' && operation) {
			// Balance only across reachable handlers. Probing from a dead slot in the
			// original ring would send every displaced request to the same neighbour.
			let count = 0;
			for (const app of eligible) {
				if (this.receives(app, dataset, operation, uploadStore) && this.net.path(from, app.id))
					eligible[count++] = app;
			}
			return count ? eligible[ordinal % count] : undefined;
		}
		// A writer is authoritative for its shard. Unavailability cannot redirect a write to another data set.
		if (role === 'writer') {
			if (dataset !== undefined) return eligible.find(n => this.s.dbs[n.id]?.dataset === dataset);
			const pinned = this.net.units.get(from)?.writerId;
			return pinned ? eligible.find(n => n.id === pinned)
				: eligible[ordinal % Math.max(1, Math.min(eligible.length, this.s.policy.shards))];
		}
		for (let i = 0; i < eligible.length; i++) {
			const n = eligible[(i + ordinal) % eligible.length];
			if (this.receives(n, dataset, operation, uploadStore) && this.net.path(from, n.id)) return n;
		}
	}
	private receives(unit: Unit, dataset?: string, op?: Operation, uploadStore?: string) {
		if (unit.role === 'app' && ((op && !handles(unit, op)) || (uploadStore &&
			!this.net.targets(unit.id, 'object').some(store => store.id === uploadStore)))) return false;
		if (unit.role === 'object' && uploadStore && unit.id !== uploadStore) return false;
		if (unit.role === 'chat' && op === 'subscribe' && unit.inboxAudienceMax !== undefined) return false;
		if (unit.role === 'reader' && ((op && unit.holdReads) ||
			(dataset !== undefined && this.s.copies[unit.id]?.dataset !== dataset))) return false;
		return (!this.s.fleets[unit.id] || this.ready(unit.id) > 0) && !Object.hasOwn(this.s.coldReaders, unit.id);
	}
	private wanBooking(from: string, role: Role, r: Request, dataset: string | undefined, target?: Unit) {
		if (target) return this.net.wanBlock(from, target.id);
		if (role === 'writer') return;
		for (const candidate of this.net.targets(from, role)) {
			if (!this.receives(candidate, dataset, r.operation, r.uploadStore)) continue;
			const blocked = this.net.wanBlock(from, candidate.id);
			if (blocked) return blocked;
		}
	}
	private hop(r: Request, source: Unit, role: Role, at: number) {
		// Stripe the public stream first, then advance through each gateway's own app pool.
		// Using the same ordinal twice would skip every other app with two gateways.
		let ordinal = 0;
		if (role === 'gateway' && source.role === 'fiber') {
			const count = this.net.targets(source.id, role).length;
			ordinal = (r.routingOrder ?? r.id) - 1;
			if (count > 1) r.appOrdinal = Math.floor(ordinal / count);
		} else if (role === 'app') ordinal = r.appOrdinal ?? r.routingOrder ?? r.id;
		else if (role === 'writer' && r.operation === 'shorten') ordinal = r.routingOrder ?? r.token;
		const call = source.id === r.handler ? r.roof?.active : undefined;
		const step = call && r.roof?.trace.steps.at(-1);
		const block = step && r.roof?.grid[step.index];
		const configuredRead = call && canLimitRead(r.operation, call.source);
		if (canSetWriteAck(r.operation, call?.source))
			r.waitForReplica = block?.writeAck ? block.writeAck === 'replica' : this.s.policy.sync;
		const side = rowSide(call?.source);
		const range = role === 'writer' && side === 'root' ? this.s.layout.tableRange : undefined;
		const table = range && this.s.layout.linkedSchema?.root;
		const key = table && this.rangeKey(r, table);
		const named = range && key !== undefined
			? block?.target ?? rangeOwner(range, key, this.s.rangeMove?.switchedAt !== undefined)
			: namedCallLead(r.operation, call?.source, block?.target, !!this.s.layout.feedAudience);
		const dataset = side ? this.s.layout.linkedSchema?.[side].id
			: readsHeadline(call?.source) ? r.expectedHeadlineDataset : r.dataset;
		const n = named
			? this.net.targets(source.id, role).find(n => n.id === named && (role === 'writer'
				? dataset === undefined || this.s.dbs[n.id]?.dataset === dataset
				: this.receives(n, dataset, r.operation)))
			: role === 'writer' && r.short
				? this.net.targets(source.id, 'writer').find(n => n.id === r.short!.writer &&
					(dataset === undefined || this.s.dbs[n.id]?.dataset === dataset))
				: this.target(source.id, role, ordinal, dataset, r.operation, r.uploadStore);
		const path = n && this.net.path(source.id, n.id);
		if (!n || !path || !this.net.send(path)) {
			if (role === 'app' && source.role === 'gateway') r.routeFailure = { kind: 'no-app-route', station: source.id };
			const wan = named ? this.net.wanBlock(source.id, named) : this.wanBooking(source.id, role, r, dataset, n);
			if (wan) r.wanFailure = wan;
			const detail = (wan && (wan.kind === 'offline' ? 'WAN link is offline.' : 'WAN transfer limit reached.')) ||
				(r.film && source.id + ' cannot reach ' + r.film.store + ' for this film.') ||
				(role === 'reader' && this.readerRefusal(source.id, dataset, named)) ||
				(r.uploadStore && (role === 'app' || role === 'object') && 'No available route to upload store ' + r.uploadStore + '.') ||
				(named && named + ' cannot serve this read from ' + source.id + '.') ||
				(dataset && (role === 'writer' || role === 'reader')
					? source.id + ' could not reach a ' + role + ' for dataset ' + dataset + '.'
					: role === 'app' ? source.id + ' has no available app serving ' + r.operation + '.'
					: source.id + ' could not reach an available ' + equipment[role][0] + '.');
			if (call && bindingRole(call.source) === role && this.routeRefusal(r, at, { detail })) return;
			return this.fail(r, at, detail);
		}
		if (configuredRead && call) {
			call.target = n.id;
			const wait = block?.waitForReadMs;
			if (wait !== undefined && Number.isInteger(wait) && wait >= 1 && wait <= 1000)
				r = this.beginReadAttempt(r, n.id, wait, at);
		}
		const wire = inFlight(path);
		if (role === 'object' && r.operation === 'upload') r.uploadStore ??= n.id;
		r.from = source.id;
		r.path.push(wire);
		for (const c of path)
			if (c.trunk) r.trace.push('Cross-site transfer · ' + c.id + ' · ' + c.latency + ' ms');
		const arrive = this.travel(r, path, at);
		if (r.roof?.active) {
			r.roof.active.arrive ??= arrive;
			const step = r.roof.trace.steps.at(-1)!;
			if (step.unanswered) step.unanswered.arrive = arrive;
		}
		this.host.schedule(arrive, { kind: 'arrive', r, node: n.id, wire });
	}
	private readerRefusal(from: string, dataset?: string, target?: string) {
		const copying: string[] = [], held: string[] = [];
		for (const reader of this.net.targets(from, 'reader')) {
			if (target && target !== reader.id) continue;
			if (!this.net.path(from, reader.id, 0)) continue;
			if (Object.hasOwn(this.s.coldReaders, reader.id)) {
				const link = this.s.layout.cables.find(cable => cable.to === reader.id && this.s.dbs[cable.from]);
				if (link && (dataset === undefined || this.s.dbs[link.from].dataset === dataset)) copying.push(reader.id);
			} else if (reader.holdReads && (dataset === undefined || this.s.copies[reader.id]?.dataset === dataset))
				held.push(reader.id);
		}
		const waiting = copying.length === 1 ? copying[0] + ' is waiting for its first copy.'
			: copying.length > 1 ? copying.length + ' matching replicas are waiting for their first copy.' : '';
		const onHold = held.length === 1 ? held[0] + ' is holding new reads.'
			: held.length > 1 ? held.length + ' matching replicas are holding new reads.' : '';
		return [waiting, onHold].filter(Boolean).join(' ');
	}
	private travel(r: Request, path: readonly Crossing[], at: number, reply = false) {
		const delay = transitDelay(path, reply);
		r.transportMs = (r.transportMs ?? 0) + delay;
		this.record(r, path, at, reply);
		return at + delay;
	}
	/** Records the request leaving its machine and crossing each cable of `path`; a reply runs the path backwards. */
	private record(r: Request, path: readonly Crossing[], at: number, reply: boolean) {
		if (!path.length) return;
		const packet = this.packet(r);
		const service = path[path.length - 1];
		this.packets.stayBefore(packet, reply ? service.to : service.from, at);
		recordTransit(this.packets, packet, path, at, reply);
	}
	private packet(r: Request): Packet {
		return { id: r.id, kind: r.film || canonicalEndpoint(r.operation) === 'read' || r.operation === 'redirect' ||
			servesPosts(r.operation) || r.operation === 'linked-read' || r.readCallerId !== undefined ? 'read' : 'edit',
			...(r.readCallerId === undefined ? {} : { key: r.readCallerId }) };
	}

	private readRole(r: Request, app: Unit, route: AppRoute = appRoute(app, this.s, r.operation)): Role {
		if (!route.fallback) return route.role;
		return ((r.routingOrder ?? r.id) * 37) % 100 < route.replicaShare && this.target(app.id, 'reader', 0, r.dataset, r.operation)
			? 'reader' : route.fallback;
	}
	private shortKey(r: Request) {
		return r.short ? r.short.writer + '/' + r.short.key : 'starter/1';
	}
	private respond(r: Request, at: number) {
		const run = r.roof, call = run?.active, step = run?.trace.steps.at(-1);
		const fitted = step && run?.grid[step.index];
		const wire = r.path.at(-1);
		if (call && wire && fitted?.resultLabel && !call.refusal && !r.businessRejection &&
			servesPosts(r.operation) && r.feedReply &&
			(call.source === 'chat' || call.source === 'writer' || call.source === 'reader')) {
			const items = r.feedReply.map(post => ({ post, value: String(post), cargo: 'feed page' }));
			const train = this.newTrain('posts', [wire], items.length ? items : [{ value: 'empty', empty: true }], at);
			if (r.readCallerId !== undefined) {
				const attempt = this.s.readAttempts[r.id];
				if (attempt) attempt.replyAt = at;
			}
			return this.moveTrain(r, train, at);
		}
		const items = !call && this.replyTrainItems(r);
		if (items && items.length > 1) return this.respondAssembled(r, at, items);
		this.returns.send(r, r.path, r.path.length - 1, at, undefined);
	}
	private replyTrainItems(r: Request): TrainItem[] | undefined {
		if (r.businessRejection || r.branch || r.roof?.join) return;
		const output = r.roof?.assembled;
		if (output) {
			if (!servesPosts(r.operation) || wantsHeadline(r) !== (output.kind === 'briefing')) return;
			const items: TrainItem[] = output.posts.map(id => ({ value: String(id), cargo: 'feed page' }));
			if (output.kind === 'briefing')
				items.unshift({ value: String(output.headline.version), cargo: 'headline edition' });
			return items;
		}
		const reply = r.linked?.reply;
		if (reply && 'items' in reply) return reply.items.map(item => ({
			value: String(item.root.name ?? item.root.id ?? 'schematic'), cargo: 'schematic',
		}));
	}
	private prepareReplyTrain(r: Request, step: Step, items: readonly TrainItem[]) {
		const run = r.roof!, trace = run.trace;
		const outlet = r.handler + '/' + run.pod + '/reply/' + step.index;
		const ready = this.s.returnWells[outlet];
		if (ready !== undefined && ready + unloadCarMs > step.end) {
			step.blockedAt = step.end;
			step.end = ready + unloadCarMs;
			r.waitMs = (r.waitMs ?? 0) + step.end - step.blockedAt;
		}
		const train = this.newTrain('reply', r.path.slice().reverse(), items, step.end);
		train.trace.port = step.index;
		train.trace.direction = trace.steps.at(-2)?.out ?? run.grid[step.index]?.direction;
		for (let row = 0; row < items.length; row++) {
			const car = this.newTrainCar(r, train, row);
			car.roofAt = Math.max(step.start, car.depart - unloadCarMs);
			train.trace.cars.push(car);
		}
		this.s.returnWells[outlet] = carDeparture(train, items.length - 1);
		trace.end = Math.max(trace.end, this.s.returnWells[outlet]);
		return trace.replyTrain = train.trace;
	}
	private respondAssembled(r: Request, at: number, items: readonly TrainItem[]) {
		if (items.length < 2 || !r.path.length)
			return this.returns.send(r, r.path, r.path.length - 1, at, undefined);
		const prepared = r.roof?.trace.replyTrain;
		const train = this.newTrain('reply', r.path.slice().reverse(), items, at, prepared?.at === at ? prepared : undefined);
		this.moveTrain(r, train, at);
	}
	private deliver(r: Request, at: number) {
		if (r.businessRejection) return this.finish(r, at, false, r.businessRejection, true);
		if (r.roof && canReplyEmpty(r.operation) && !wantsHeadline(r) && r.feedReply?.length === 0) r.roof.trace.empty = true;
		if (r.protectedPayload) this.accessEffect(r, 'protected-read', at);
		const expires = (at + this.s.policy.ttl * 1000) / 1000;
		const cacheLifetime = (r.cache && this.net.units.get(r.cache)?.cacheLifetime) || this.s.policy.ttl;
		if (r.access?.job === 'preview' && r.cache && r.previewStore && r.cachePath && this.net.resolve(r.cachePath))
			this.s.access.previews[r.cache] = { store: r.previewStore, expires };
		if (r.savedEdge) {
			this.s.edge[r.savedEdge] = expires;
			this.s.edgeKeys[r.savedEdge] = this.shortKey(r);
		}
		if (r.cache && r.version !== undefined && r.cachePath && this.net.resolve(r.cachePath))
			this.s.caches[r.cache] = {
				version: r.version,
				recoveryEpoch: r.headlineReply?.recoveryEpoch,
				expires: at / 1000 + cacheLifetime,
				dataset: r.headlineReply?.dataset ?? r.visits.at(-1) ?? '',
			};
		const decision = r.access?.decision;
		const detail = r.filmReply ? r.filmReply.status + ' · ' + r.filmReply.rendition + ' for file ' + r.filmReply.file
			: r.roof?.emptyReply ? 'Empty page · sent from the roof'
			: decision && decision !== 'allowed' ? cityDecisionLabels[decision]
			: r.operation === 'linked-write' && r.sqlCommit ? 'Schematic save acknowledged' : 'Delivered to caller';
		this.finish(r, at, true, detail);
	}
	ready(id: string) {
		return this.s.fleets[id]?.copies.filter((c) => c.phase === 'ready').length ?? 1;
	}
	requestsAt(id: string) { return this.load.get(id) ?? 0; }
	admissionRefusalsAt(id: string) { return this.closedAdmissions.get(id) ?? 0; }
	private admit(n: Unit, pooled = false) {
		const f = this.s.fleets[n.id];
		// SQL pool demand queues at the installed server. It cannot add replicas to that machine.
		if (f && !pooled) f.busy++;
		const used = (this.load.get(n.id) ?? 0) + 1;
		this.load.set(n.id, used);
		return !f || (pooled ? this.ready(n.id) > 0 : used <= this.ready(n.id) * podAdmissionsPerSecond);
	}
	private rateLimited(n: Unit, op: Operation) {
		const { limit, redirectLimitPerSecond } = this.s.policy;
		if (limit && (this.load.get(n.id) ?? 0) > 14) return true;
		if (redirectLimitPerSecond === undefined || op !== 'redirect') return false;
		const count = (this.gatewayRedirects.get(n.id) ?? 0) + 1;
		this.gatewayRedirects.set(n.id, count);
		return count > redirectLimitPerSecond;
	}
	private publishEvent(from: string, kind: StreamKind, value: number, deleted?: boolean, post?: Publication) {
		const n = this.target(from, 'log');
		const path = n && this.net.path(from, n.id);
		if (!n || !path || !this.net.send(path)) return false;
		if (kind === 'feed-post' && post) {
			const at = this.host.now;
			this.host.schedule(at + transitDelay(path), { kind: 'feed-publish', source: from, target: n.id, post,
				wire: inFlight(path), packet: backgroundTrip(this.packets, path, at) });
			return true;
		}
		append(this.s.logs[n.id], kind, value, this.s.time, deleted, post);
		return true;
	}
	appendFrom(from: string, kind: StreamKind, value: number, deleted?: boolean, post?: Publication) {
		if (kind === 'click') this.s.clicksProduced++;
		let pending = 0;
		for (const item of this.s.outbox) if (item.from === from) pending++;
		if (!pending && this.publishEvent(from, kind, value, deleted, post)) return;
		this.queuePublication(from, kind, value, deleted, post, pending);
	}
	private queuePublication(from: string, kind: StreamKind, value: number, deleted?: boolean, post?: Publication,
		pending = this.s.outbox.filter(item => item.from === from).length) {
		if (pending < 256) this.s.outbox.push({ from, kind, value, deleted, post });
		else this.s.undelivered++;
	}
	/** The normal return walker hands the result to the same Pod that issued
	 * this call. The original gateway path stays intact until a real Reply. */
	private programPort(r: Request, app: Unit, at: number): RoofPort {
		return {
			returnedRows: r.linked?.page?.length,
			headlineRequested: wantsHeadline(r),
			extraWork: block => (block.kind === 'query' || block.kind === 'read' && rowSide(block.source) === 'related' && !r.roof?.prepared?.binding)
				&& block.lookup?.from === 'row' && block.lookup.mode === 'batch' && r.linked ? keyCollectionMs(r.linked.page?.length ?? 1) : 0,
			schedule: end => {
				const step = r.roof!.trace.steps.at(-1)!;
				this.packets.stay(this.packet(r), app.id, at, step.call?.resume ?? step.start, step.blockedAt ?? end);
				this.host.schedule(end, { kind: 'instruction', node: app.id, r });
			},
			prepareReply: step => {
				const items = this.replyTrainItems(r);
				if (items && items.length > 1 && r.path.length) this.prepareReplyTrain(r, step, items);
			},
			prepare: block => {
				if (r.linked && block.lookup) return this.prepareRowLookup(r.linked, block.lookup);
				const authors = this.requestAuthors(r, block.audienceAbove);
				if (authors) return { authors };
			},
			send: (binding, prepared) => {
				const side = rowSide(binding);
				const feedQuery = servesPosts(r.operation) && (binding === 'writer' || binding === 'reader');
				const step = r.roof!.trace.steps.at(-1)!;
				const block = r.roof!.grid[step.index]!;
				if (prepared?.binding && !side || prepared?.authors && !feedQuery)
					return this.fail(r, at, 'The Call cannot send this prepared query.');
				if (block.resultLabel) {
					const kind = servesPosts(r.operation) && collectionCallKind(binding);
					if (!kind) return this.fail(r, at, 'This Call cannot label a collection result.');
					if (kind === 'headline') delete r.headlineReply;
					else delete r.feedReply;
				}
				if (r.operation === 'linked-write') {
					if (!side || !this.s.layout.linkedSchema?.[side].storable || !r.edit)
						return this.fail(r, at, 'A schematic save needs a write ticket and a writable table.');
					if (side !== (r.mutation?.target ?? 'root'))
						return this.fail(r, at, 'That Call writes a different record type from the ticket.');
				} else if (side && !this.stampRowCall(r, side, at, prepared)) return;
				if (feedQuery) {
					r.roof!.active!.authors = prepared?.authors?.slice() ?? this.requestAuthors(r, block.audienceAbove);
				}
				if (r.operation === 'play' && !r.film && appRoute(app, this.s, r.operation).edge) {
					const key = 'media-' + app.id;
					if (cacheIsLive(this.s.edge[key], at / 1000)) {
						this.s.hits++;
						r.trace.push('Host cache served the playable preview.');
						r.roof!.active!.arrive = at;
						return this.resumeProgram(r, at, true);
					}
					r.savedEdge = key;
				}
				// A fitted destination is authoritative. A legacy traffic split
				// must never silently turn an unavailable replica into a writer.
				this.hop(r, app, bindingRole(binding), at);
			},
			split: paths => this.split(r, app, at, paths),
			park: (socket, kind) => {
				if (!r.branch) return false;
				const parent = this.s.roofSplits[r.branch.parent]?.parent.roof;
				const split = parent?.trace.steps.at(-1)?.index;
				const legacy = split !== undefined && parent?.grid[split]?.kind === 'filter';
				if (kind === 'pack' && !legacy) this.fail(r, at, 'Send both lanes to Merge before Pack.');
				else if (r.roof?.value === undefined) this.fail(r, at, 'This lane reached ' + (kind === 'merge' ? 'Merge' : 'Pack') + ' without a result.');
				else this.settleBranch(r, at, socket);
				return true;
			},
			assemble: (fitting, label) => this.assemble(r, fitting, label),
			pack: () => {
				const run = r.roof!;
				delete run.assembled;
				if (run.join) {
					for (const input of run.join.inputs) {
						if (input.feedReply) (r.feedPages ??= []).push(input.feedReply);
						const header = input.headlineReply, known = r.headlineReply;
						if (header && (!known || (header.recoveryEpoch ?? 0) > (known.recoveryEpoch ?? 0) ||
							(header.recoveryEpoch ?? 0) === (known.recoveryEpoch ?? 0) && header.version > known.version))
							r.headlineReply = header;
					}
					if (canonicalEndpoint(r.operation) === 'read') r.version = r.headlineReply?.version;
					delete run.join;
				}
				if (r.feedPages?.length) {
					r.feedReply = packFeed(r.feedPages);
					run.revision = newestPost(r.feedReply);
				}
				if (servesPosts(r.operation) && r.feedReply) {
					if (wantsHeadline(r)) {
						if (!r.headlineReply) return;
						r.briefing = { posts: r.feedReply.slice(), headline: { ...r.headlineReply } };
						r.trace.push('Packed the headline and feed page.');
						return { value: 'briefing', rows: 2 };
					}
					r.trace.push('Packed feed · ' + (r.feedReply.join(', ') || 'empty'));
					return { value: String(r.feedReply.length), rows: r.feedReply.length };
				}
				if (r.linked) {
					const schema = this.s.layout.linkedSchema;
					if (!schema) return;
					if (r.linked.offer.request.take !== undefined) {
						if (!r.linked.page) return;
						r.linked.reply = packLinkedPage(schema, r.linked.offer.request, r.linked.page, r.linked.relatedRows ?? []);
						if (r.linked.reply) return { value: 'schematic page', rows: r.linked.page.length };
						return;
					}
					r.linked.reply = packLinkedRows(schema, r.linked.offer.request, r.linked.rows.root, r.linked.rows.related);
					if (r.linked.reply) return { value: 'schematic', rows: r.linked.reply.related ? 2 : 1 };
					return;
				}
				if (canonicalEndpoint(r.operation) === 'read' && run.branches && r.headlineReply)
					return { value: String(r.headlineReply.version), rows: 2 };
			},
			reply: empty => {
				if (r.branch) return this.fail(r, at, 'Send both lanes to Merge before Reply.');
				if (r.roof?.join) return this.fail(r, at, 'Send the merged results through Pack before Reply.');
				if (!empty && r.roof?.assembled) return this.replyAssembly(r, at);
				if (empty) {
					if (!canReplyEmpty(r.operation) || wantsHeadline(r)) return this.fail(r, at, 'This request requires a result.');
					r.feedReply = [];
					r.roof!.emptyReply = true;
				}
				if (wantsHeadline(r) && !r.briefing)
					return this.fail(r, at, 'The briefing needs both records in Pack.');
				if (servesPosts(r.operation) && r.feedReply === undefined)
					return this.fail(r, at, 'The collection needs a page of posts.');
				if (r.linked && !r.linked.reply)
					return this.fail(r, at, 'Send the requested fields through Pack before Reply.');
				this.respond(r, at);
			},
			fail: reason => r.businessRejection ? this.respond(r, at) : this.fail(r, at, app.id + ' · ' + reason),
		};
	}
	private assemble(r: Request, fitting: CollectionFitting, label?: ResultLabel) {
		const run = r.roof!;
		const visit = assembleCollection(fitting, run.results ?? {});
		if (visit.error || !visit.output) return visit;
		if (label) {
			const socket = run.trace.steps.at(-1)!.index + 1;
			const error = stampCollectionResult(run.results ??= {}, label, visit.output, 'Assembler ' + socket);
			if (error) return { ...visit, output: undefined, error };
		}
		delete run.join;
		run.assembled = visit.output;
		run.revision = newestPost(visit.output.posts);
		delete run.revisionKind;
		r.trace.push('Assembled ' + resultNames[visit.output.kind] + (label ? ' as ' + label : '') + '.');
		return { ...visit, outputLabel: label };
	}

	private replyAssembly(r: Request, at: number) {
		const output = r.roof!.assembled!;
		if (!servesPosts(r.operation) || wantsHeadline(r) !== (output.kind === 'briefing'))
			return this.fail(r, at, 'The ticket needs ' + (wantsHeadline(r) ? 'a launch briefing.' : 'a post page.'));
		r.feedReply = output.posts.slice();
		if (output.kind === 'briefing') {
			r.briefing = { posts: r.feedReply, headline: { ...output.headline } };
		}
		this.respondAssembled(r, at, this.replyTrainItems(r)!);
	}

	private prepareRowLookup(linked: NonNullable<Request['linked']>, binding: RowBinding): PreparedQuery {
		const address = linked.offer.request.address;
		const inputs = linked.page ?? (binding.mode === 'batch' ? (linked.last ? [linked.last] : []) : undefined);
		return { binding, value: boundKey(binding, address, linked.last),
			input: inputs?.map(row => boundKey(binding, address, row) ?? null) };
	}
	private stampRowCall(r: Request, side: 'root' | 'related', at: number, prepared?: PreparedQuery) {
		const schema = this.s.layout.linkedSchema, linked = r.linked;
		if (!schema || !linked) {
			this.fail(r, at, 'A table Call needs a record ticket and a configured table.');
			return false;
		}
		const run = r.roof!, flight = run.active!;
		const table = schema[side];
		const binding = prepared?.binding ?? run.grid[run.trace.steps.at(-1)!.index]?.lookup
			?? { field: table.primary, from: 'ticket', key: schema.ticketFields[0] };
		const stamped = prepared?.binding ? prepared : this.prepareRowLookup(linked, binding);
		const request = linked.offer.request;
		delete linked.rows[side];
		delete linked.returning;
		delete linked.reply;
		if (side === 'root') delete linked.page;
		if (side === 'related') {
			delete linked.relatedRows;
			delete linked.nextKey;
		}
		if (!table.columns.includes(binding.field)) {
			this.fail(r, at, table.title + ' has no column ' + binding.field + '.');
			return false;
		}
		if (side === 'root' && request.take !== undefined) {
			if (!schema.pageOrder || !Number.isInteger(request.take) || request.take < 1 || request.take > rowPageLimit) {
				this.fail(r, at, 'This table cannot supply the requested page size.');
				return false;
			}
		}
		const batch = side === 'related' && binding.from === 'row' && binding.mode === 'batch';
		if (side === 'related' && (stamped.input || batch)) {
			const input = stamped.input?.slice() ?? [];
			const keys = input.filter(key => key !== null);
			linked.nextKey = 0;
			flight.lookup = { ...binding, mode: batch ? 'batch' : undefined, keys: batch ? [...new Set(keys)] : keys,
				input, queries: 0, packets: 0, received: 0 };
			if (keys.length) return true;
			r.trace.push(table.title + ' · no keys · no query sent');
			this.resumeProgram(r, at, false);
			return false;
		}
		const value = stamped.value;
		flight.lookup = { ...binding, value };
		if (side === 'root' && request.take !== undefined)
			Object.assign(flight.lookup, { page: true, queries: 0, packets: 0, received: 0 });
		if (value === undefined) {
			if (side === 'related' && binding.from === 'row' && binding.key === schema.reference && hasEmbeddedComponent(schema, linked.last)) {
				flight.lookup.embedded = true;
				r.trace.push(table.title + ' · component stored in the returned row · no query sent');
			} else r.trace.push(table.title + ' · ' + binding.key + ' is missing · no query sent');
			this.resumeProgram(r, at, false);
			return false;
		}
		return true;
	}
	/** A known refusal can be routed. A packet lost in flight still has no reply. */
	private routeRefusal(r: Request, at: number, refusal: CallRefusal) {
		const run = r.roof, active = run?.active;
		if (!run || !active || !canRouteRefusal(r.operation) || r.committed) return false;
		const step = run.trace.steps.at(-1);
		if (!step || (!run.grid[step.index]?.refusalOnMiss && r.readCallerId === undefined)) return false;
		active.refusal = refusal;
		if (refusal.pool) active.start = active.end = at;
		r.trace.push(refusal.detail);
		if (servesPosts(r.operation) && !readsHeadline(active.source)) delete r.feedReply;
		if (!servesPosts(r.operation) || readsHeadline(active.source)) {
			delete r.headlineReply;
			delete r.version;
		}
		// A server refusal can only reach the lift over the actual reply cable.
		if (r.path.length === active.depth) this.resumeProgram(r, at, false);
		else this.respond(r, at);
		return true;
	}

	private beginReadAttempt(caller: Request, target: string, waitMs: number, at: number): Request {
		const run = caller.roof!, flight = run.active!, step = run.trace.steps.at(-1)!;
		const id = this.packets.fragment(this.packet(caller)).id;
		const remote: Request = { ...caller, id, readCallerId: caller.id, branch: undefined,
			path: [], visits: [], trace: [], transportMs: 0, queryMs: 0, waitMs: 0,
			roof: { ...run, active: { ...flight, depth: 0 }, trace: { ...run.trace,
				steps: [{ ...step, unanswered: step.unanswered && { ...step.unanswered } }],
			} },
		};
		this.s.readAttempts[id] = { caller, remote, target, waitMs };
		this.host.schedule(at + waitMs, { kind: 'read-deadline', key: id }, 'deadline');
		return remote;
	}

	/** The caller can stop waiting while SQL and its reply still occupy real
	 * resources. The remote message never owns the public response path. */
	private continueAfterRead(attempt: ReadAttempt, at: number, expired: boolean) {
		const { caller, remote, target, waitMs, lost, replyAt } = attempt;
		if (!caller) return;
		delete attempt.caller;
		const run = caller.roof!, call = run.active!, observed = remote.roof!.active!;
		const seenUntil = lost?.at ?? at;
		call.arrive = Math.min(observed.arrive ?? seenUntil, seenUntil);
		call.start = Math.min(observed.start ?? seenUntil, seenUntil);
		call.end = Math.min(observed.end ?? seenUntil, seenUntil);
		const network = expired ? Math.min(remote.transportMs ?? 0, call.arrive - call.depart +
			(replyAt === undefined ? 0 : Math.max(0, seenUntil - replyAt))) : remote.transportMs ?? 0;
		caller.transportMs = (caller.transportMs ?? 0) + network;
		caller.queryMs = (caller.queryMs ?? 0) + Math.min(remote.queryMs ?? 0, Math.max(0, call.end - call.start));
		caller.waitMs = (caller.waitMs ?? 0) + Math.min(remote.waitMs ?? 0, Math.max(0, call.start - call.arrive));
		if (expired && lost) caller.waitMs += at - lost.at;
		caller.visits.push(...remote.visits);
		caller.trace.push(...remote.trace);
		caller.wanFailure ??= remote.wanFailure;
		const refused = observed.refusal;
		if (expired) {
			call.timeout = { ms: waitMs, target };
			caller.trace.push('Read deadline · ' + target + ' did not reply in ' + waitMs + ' ms.');
			if (lost) caller.trace.push(lost.detail);
		}
		if (refused && !expired) {
			call.refusal = refused;
			const step = run.trace.steps.at(-1)!;
			if (!run.grid[step.index]?.refusalOnMiss) return this.fail(caller, at, refused.detail, refused.pool);
		}
		const found = !expired && !refused;
		if (canonicalEndpoint(caller.operation) === 'read' || readsHeadline(call.source)) {
			caller.headlineReply = found ? remote.headlineReply : undefined;
			caller.version = found ? remote.version : undefined;
		} else caller.feedReply = found ? remote.feedReply : undefined;
		this.resumeProgram(caller, at, found);
	}

	private readReturned(key: number, at: number) {
		const attempt = this.s.readAttempts[key];
		if (!attempt) return;
		delete this.s.readAttempts[key];
		this.packets.end(attempt.remote.id, at, false);
		if (!attempt.caller) {
			const meter = this.s.readDeadlineMeters[attempt.target];
			if (meter) meter.lateReplies++;
		}
		this.continueAfterRead(attempt, at, false);
	}

	private readDeadline(key: number, at: number) {
		const attempt = this.s.readAttempts[key];
		if (!attempt?.caller) return;
		const meter = this.s.readDeadlineMeters[attempt.target] ??= { expired: 0, lateReplies: 0 };
		meter.expired++;
		if (attempt.lost) delete this.s.readAttempts[key];
		this.continueAfterRead(attempt, at, true);
	}

	private resumeProgram(r: Request, at: number, found: boolean) {
		const run = r.roof!;
		const app = this.net.units.get(r.handler!);
		const pod = app && this.s.fleets[app.id]?.copies.find(c => c.id === run.pod);
		if (!app || !pod || !this.net.up(app.id)) {
			this.noteLostHost(r);
			return this.fail(r, at, 'Calling Pod unavailable.');
		}
		found = found && run.active?.refusal === undefined;
		const side = rowSide(run.active?.source);
		if (side && r.linked) {
			const linked = r.linked, row = found ? linked.returning : undefined;
			delete linked.returning;
			linked.last = row;
			if (row) linked.rows[side] = row;
			const table = this.s.layout.linkedSchema?.[side];
			return completeCall(run, pod, at, row && table ? String(row[table.primary]) : undefined, this.programPort(r, app, at));
		}
		const headline = readsHeadline(run.active?.source);
		const posts = headline ? undefined : r.feedReply;
		const step = run.trace.steps.at(-1)!;
		const label = run.grid[step.index]?.resultLabel;
		let stamp: { label: ResultLabel; error?: string } | undefined;
		if (label && found && servesPosts(r.operation)) {
			const result: CollectionResult | undefined = headline && r.headlineReply
				? { kind: 'headline', headline: { ...r.headlineReply } }
				: !headline && posts !== undefined ? { kind: 'post-page', posts: posts.slice() } : undefined;
			if (result) {
				const source = run.active?.target ?? r.visits.at(-1) ?? run.active!.source;
				const error = stampCollectionResult(run.results ??= {}, label, result, source);
				stamp = { label, error };
				if (!error) r.trace.push('Stamped ' + label + ' · ' + resultNames[result.kind] + ' from ' + source + '.');
			}
		}
		if (found && posts && servesPosts(r.operation))
			(r.feedPages ??= []).push(posts);
		const value = !found ? undefined : posts !== undefined ? String(posts.length)
			: r.headlineReply !== undefined ? String(r.headlineReply.version) : r.sqlCommit ? 'saved'
			: r.businessRejection ? 'rejected' : r.filmReply?.status ?? 'ok';
		let revision: number | undefined;
		if (found && headline) revision = r.headlineReply?.version;
		else if (found && posts) revision = newestPost(posts);
		const cargo = found && posts !== undefined && servesPosts(r.operation) ? 'feed page'
			: found && r.headlineReply && (headline || r.operation === 'read' || r.operation === 'replica') ? 'headline edition'
			: undefined;
		completeCall(run, pod, at, value, this.programPort(r, app, at), revision, cargo, stamp);
	}
	private serve(r: Request, n: Unit, at: number) {
		const s = this.s,
			p = s.policy,
			op = r.operation;
		r.visits.push(n.id);
		r.trace.push(equipmentName(n) + ' · ' + n.id);
		const headline = readsHeadline(r.roof?.active?.source);
		if (!this.admit(n, n.role === 'reader' && servesPosts(op) && !headline)) {
			if (n.role === 'app') {
				r.admissionRefusal = n.id;
				this.closedAdmissions.set(n.id, this.admissionRefusalsAt(n.id) + 1);
			}
			const detail = 'Ready capacity exhausted at ' + n.id + '.';
			const binding = r.roof?.active?.source;
			if (binding && bindingRole(binding) === n.role && this.routeRefusal(r, at, { detail })) return;
			return this.fail(r, at, detail);
		}
		switch (n.role) {
			case 'fiber':
				return this.hop(r, n, this.target(n.id, 'gateway') ? 'gateway' : 'app', at);
			case 'gateway': {
				if (r.visits.indexOf(n.id) !== r.visits.length - 1)
					return this.fail(r, at, 'Forwarding loop at ' + n.id + '.');
				if (this.rateLimited(n, op)) {
					s.rateLimited++;
					r.businessRejection = '429 · gateway rate limit';
					return this.respond(r, at);
				}
				if (
					op === 'redirect' &&
					p.edge &&
					cacheIsLive(s.edge[n.id], at / 1000) &&
					s.edgeKeys[n.id] === this.shortKey(r)
				) {
					s.hits++;
					r.trace.push('Edge returned a cached redirect.');
					this.appendFrom(n.id, 'click', r.id);
					return this.respond(r, at);
				}
				if (this.net.targets(n.id, 'gateway').length &&
					!this.target(n.id, 'app', r.appOrdinal ?? r.routingOrder ?? r.id, r.dataset, op, r.uploadStore))
					return this.hop(r, n, 'gateway', at);
				return this.hop(r, n, 'app', at);
			}
			case 'app': {
				const endpoint = canonicalEndpoint(op);
				const route = appRoute(n, s, op);
				if (!route.enabled) return this.fail(r, at, n.id + ' does not serve ' + op + '.');
				r.handler = n.id;
				const program = n.programs?.[endpoint];
				if (program && !route.access && op !== 'private-report')
					return admitProgram(r, n, program, s, at, this.programPort(r, n, at));
				if (wantsHeadline(r) || op === 'linked-read' || op === 'linked-write') return this.fail(r, at, 'Fit a circuit for this endpoint.');
				if (route.access === 'price') {
					if (!r.access) return this.fail(r, at, 'Access identity missing.');
					r.access.node = n.id;
					r.access.rule = cityAccessRule(s.access, n.id, 'price');
					return this.hop(r, n, route.role, at);
				}
				const useCache = route.cache && this.target(n.id, 'cache');
				if (route.access === 'preview') {
					if (useCache && s.access.previewLookupFirst[n.id] && r.access) {
						r.access.node = n.id;
						r.access.rule = cityAccessRule(s.access, n.id, 'preview');
						r.trace.push('Cache lookup started before the member check.');
						return this.hop(r, n, 'cache', at);
					}
					if (!this.authorize(r, n, at)) return;
				}
				if (useCache) return this.hop(r, n, 'cache', at);
				if (route.edge && !r.film) {
					const key = 'media-' + n.id;
					if (cacheIsLive(s.edge[key], at / 1000)) {
						s.hits++;
						r.trace.push('Edge copy served the playable preview.');
						return this.respond(r, at);
					}
					// Only a delivered playable response fills the requesting app's cache.
					r.savedEdge = key;
				}
				return this.hop(r, n, endpoint === 'read' ? this.readRole(r, n, route) : route.role, at);
			}
			case 'cache': {
				const cached = s.caches[n.id],
					app = this.net.units.get(r.from)!;
				if (op === 'member-preview') {
					const preview = s.access.previews[n.id];
					if (
					preview && cacheIsLive(preview.expires, at / 1000) &&
						this.net.targets(app.id, 'object').some(store => store.id === preview.store)
					) {
						if (r.access && !r.access.decision) {
							r.access.decision = 'allowed';
							r.trace.push('The warm cache returned a private frame before the app checked access.');
						}
						r.trace.push(privatePreview + ' · cache');
						r.protectedPayload = true;
						return this.respond(r, at);
					}
					r.trace.push('Member preview cache missed · app queries object storage.');
					r.cache = n.id;
					r.cachePath = r.path.at(-1);
					return this.returns.send(r, r.path, r.path.length - 1, at, 'preview');
				}
				const writer = this.target(app.id, 'writer', 0, r.dataset);
				const dataset = r.dataset ?? (writer && (s.dbs[writer.id]?.dataset ?? writer.id));
				r.cacheLookup = cached && cached.dataset === dataset
					? cacheLookup(at / 1000, cached.expires, cached.version, 1000)
					: { outcome: 'cold' };
				if (cached && r.cacheLookup.outcome === 'hit') {
					s.hits++;
					r.headlineReply = { dataset: cached.dataset, version: cached.version, deleted: false, recoveryEpoch: cached.recoveryEpoch };
					return this.respond(r, at);
				}
				if (r.cacheLookup.outcome === 'expired') delete s.caches[n.id];
				s.misses++;
				r.trace.push(r.roof ? 'Redis miss · back to the return lift.' : 'App queries storage.');
				r.cache = n.id;
				r.cachePath = r.path.at(-1);
				return this.returns.send(r, r.path, r.path.length - 1, at, 'read');
			}
			case 'writer':
				s.origin++;
				r.seenStock = s.dbs[n.id].slots;
				return this.query(r, n, at);
			case 'reader': {
				if (servesPosts(op) && !headline) return this.query(r, n, at);
				const replica = s.copies[n.id];
				if (!replica.deleted) r.version = replica.version;
				const dataset = replica.dataset ?? s.layout.cables.find(cable => cable.to === n.id && s.dbs[cable.from])?.from;
				const expected = headline ? r.expectedHeadlineDataset : r.dataset;
				if (expected !== undefined && expected !== dataset)
					return this.fail(r, at, 'Replica no longer holds dataset ' + expected + '.');
				if (dataset) r.headlineReply = { dataset, version: replica.version, deleted: replica.deleted, recoveryEpoch: replica.recoveryEpoch };
				r.trace.push(
					s.copies[n.id].deleted
						? 'Headline deleted'
						: 'Replica returned headline v' + s.copies[n.id].version,
				);
				break;
			}
			case 'index': {
				const c = s.consumers[n.id];
				if (op === 'nearby') {
					const drivers = Object.entries(c.positions)
						.filter(([, cell]) => Math.abs(cell - 7) <= 2)
						.map(([driver]) => driver);
					r.trace.push(
						'Pickup at cell 7 · nearby drivers ' +
							(drivers.join(', ') || 'none') +
							' · index update ' +
							c.location,
					);
					break;
				}
				r.trace.push((c.deleted ? 'Headline deleted · v' : 'Searchable headline v') + c.version + ' · driver position ' + c.location);
				break;
			}
			case 'chat':
				if (op === 'subscribe') {
					const seen = s.consumers[n.id].messages;
					const session = (s.sessions[n.id] ??= {
						connected: false,
						seen: 0,
						live: 0,
						recovered: 0,
						wire: [],
					});
					const backlog = Math.max(0, seen - session.seen);
					session.recovered += backlog;
					session.seen = seen;
					session.connected = true;
					session.wire = r.path.flat();
					r.trace.push('Session connected · ' + backlog + ' missed deliveries recovered.');
					break;
				}
				const authors = this.requestAuthors(r);
				const c = s.consumers[n.id];
				const inbox = authors ? c.readerInboxes?.['reader/' + (r.reader?.name ?? '')] : c.inbox;
				r.feedReply = readFeed(inbox, r.feedCutoff ?? 0, r.dataset, authors);
				r.trace.push('Inbox posts · ' + (r.feedReply.join(', ') || 'empty'));
				break;
			case 'object': {
				if (op === 'member-preview') {
					if (!s.objects[n.id].previews) return this.finish(r, at, false, 'Member preview is still rendering.');
					r.previewStore = n.id;
					r.trace.push(privatePreview + ' · object storage');
					r.protectedPayload = true;
					break;
				}
				if (r.film) {
					r.filmReply = readFilm(n.id, s.objects[n.id], r.film, at);
					r.trace.push(r.filmReply.status + ' · file ' + r.film.file + ' · ' + r.film.rendition);
					break;
				}
				if (op === 'play') {
					const o = s.objects[n.id];
					if (!o.previews) return this.finish(r, at, false, 'Preview is still rendering.');
					r.trace.push('Object storage sent a playable preview.');
					break;
				}
				const store = s.objects[n.id];
				const receipt = upload(store, r.token, !!n.reuseUploadReceipts, at);
				if (!receipt) return this.fail(r, at, 'Upload staging is full.');
				if (!receipt.reused) {
					this.renders.waiting(n.id, store.jobs[store.jobs.length - 2], at);
					this.renders.waiting(n.id, store.jobs[store.jobs.length - 1], at);
				}
				r.uploadReceipt = receipt;
				r.committed = true;
				r.trace.push(receipt.reused ? 'Original upload receipt returned · file ' + receipt.file + '.'
					: 'Object durable. Preview and HD jobs queued.');
				break;
			}
			case 'log':
				if (op === 'private-report') return this.hop(r, n, 'analytics', at);
				return this.fail(r, at, 'Endpoint cannot serve this operation.');
			case 'analytics':
				if (op !== 'private-report') return this.fail(r, at, 'Endpoint cannot serve this operation.');
				if (!this.authorize(r, n, at)) return;
				r.trace.push('Private customer report read · ' + s.consumers[n.id].clicks + ' clicks recorded.');
				r.protectedPayload = true;
				break;
			default:
				return this.fail(r, at, 'Endpoint cannot serve this operation.');
		}
		this.respond(r, at);
	}
	private table(n: Unit) {
		const { layout, dbs, copies } = this.s;
		const data = dbs[n.id] ?? copies[n.id];
		const schema = layout.linkedSchema;
		if (!data || !schema) return;
		const id = data.dataset ?? n.id;
		const def = schema.root.id === id ? schema.root : schema.related.id === id ? schema.related : undefined;
		return def && { def, data };
	}

	private linkedStore(n: Unit, def: LinkedTable, data: Data) {
		const rows = data.tableRows ?? def.rows, indexed = !!n.tableIndex;
		let cached = this.rowTables.get(data);
		if (!cached || cached.rows !== rows || cached.indexed !== indexed) {
			cached = { rows, indexed, store: openLinkedTable(def, rows, indexed) };
			this.rowTables.set(data, cached);
		}
		return cached.store;
	}

	private persistLinkedRow(n: Unit, def: LinkedTable, data: Data,
		store: ReturnType<typeof openLinkedTable>, edit: Row) {
		const rows = data.tableRows ??= def.rows.slice();
		const key = edit[def.primary];
		const row = store.primary.get(key)!;
		const index = rows.findIndex(old => old[def.primary] === key);
		if (index === -1) rows.push(row);
		else rows[index] = row;
		this.rowTables.set(data, { rows, indexed: !!n.tableIndex, store });
		return row;
	}

	rangeProgress() {
		const range = this.s.layout.tableRange;
		const table = this.s.layout.linkedSchema?.root;
		if (!range || !table) return;
		const move = this.s.rangeMove;
		const rows = this.s.dbs[range.source]?.tableRows ?? table.rows;
		const total = move?.snapshot.length ?? rows.reduce((count, row) =>
			count + Number(rangeOwner(range, row[table.primary], true) === range.target), 0);
		return {
			...range, total, copied: move?.copied ?? 0, replayed: move?.replayed ?? 0,
			pending: Object.keys(move?.journal ?? {}).length, held: move?.held ?? false,
			started: !!move, switchedAt: move?.switchedAt, incomplete: move?.incomplete,
			wired: this.net.hasInstalledRoute(range.source, range.target),
			connected: !!this.net.path(range.source, range.target, 0),
		};
	}

	rangeCommand(action: RangeAction, at: number): string | undefined {
		const range = this.s.layout.tableRange, table = this.s.layout.linkedSchema?.root;
		const move = this.s.rangeMove;
		if (!range || !table || !this.s.dbs[range.source] || !this.s.dbs[range.target])
			return 'Both table vaults must be installed.';
		if (move?.switchedAt !== undefined) return 'The new vault already owns the range.';
		if (action === 'copy') {
			if (move) return 'The copy has already started.';
			if (!this.net.hasInstalledRoute(range.source, range.target)) return 'Connect the two vaults first.';
			this.s.rangeMove = startRangeMove(range, this.s.dbs[range.source].tableRows ?? table.rows, table.primary, at);
			this.scheduleRange(at);
			return;
		}
		if (!move) return 'Start the snapshot first.';
		if (action === 'hold' || action === 'release') {
			move.held = action === 'hold';
			return;
		}
		if (!this.net.up(range.target)) return 'The destination vault is offline.';
		let draining = 0;
		const counts = (r: Request) => {
			const key = this.rangeKey(r, table);
			if (r.operation === 'linked-write' && rowSide(r.roof?.active?.source) === 'root' &&
				key !== undefined && rangeOwner(range, key, true) === range.target) draining++;
		};
		for (const { r } of this.s.sqlWork[range.source]?.waiting ?? []) counts(r);
		this.host.eachPending(event => {
			if (event.kind === 'table-query' && event.node === range.source && !event.stopped) counts(event.r);
		});
		const missing = move.snapshot.length - move.copied + Object.keys(move.journal).length;
		if (action === 'switch' && (missing || draining))
			return missing ? 'Wait for the snapshot and committed edits to arrive.' : 'An admitted save is still finishing.';
		move.incomplete = missing + draining;
		move.switchedAt = at;
		move.held = false;
	}

	private scheduleRange(at: number) {
		const move = this.s.rangeMove;
		if (!move || move.switchedAt !== undefined || move.scheduled || !nextRangeRow(move)) return;
		move.scheduled = true;
		this.host.schedule(Math.max(at, move.nextSend), { kind: 'range-offer' });
	}

	private rangeDisk(node: Unit, side: 'read' | 'apply', transfer: RangeTransfer, at: number, packet?: number) {
		const table = this.table(node);
		if (!table || !this.net.up(node.id)) return false;
		const work = this.s.sqlWork[node.id] ??= { active: 0, waiting: [] };
		const pool = this.sqlPool(node.id);
		if (work.active >= pool.size || work.waiting.length) return false;
		const grant = pool.reserve(at);
		if (!grant || grant.start > at) return false;
		const duration = side === 'read' ? rowReadBaseMs : linkedWriteMs(this.linkedStore(node, table.def, table.data));
		const end = at + duration;
		work.active++;
		pool.commit(grant, end);
		if (packet !== undefined) this.packets.stay({ id: packet, kind: 'background' }, node.id, at, at, end);
		this.host.schedule(end, { kind: 'range-disk', node: node.id, side, transfer, packet });
		return true;
	}

	private advanceRange(event: RangeEvent, at: number) {
		const { tableRange: range } = this.s.layout, move = this.s.rangeMove;
		const node = event.kind === 'range-disk' ? this.net.units.get(event.node) : undefined;
		if (event.kind === 'range-disk' && node && !event.stopped) this.s.sqlWork[node.id].active--;
		const complete = () => {
			if (node) this.startTableWork(node, at);
			if (!move) return;
			move.scheduled = false;
			this.scheduleRange(at);
		};
		if (!range || !move || move.switchedAt !== undefined || 'stopped' in event && event.stopped) {
			if ('packet' in event && event.packet !== undefined) this.packets.end(event.packet, at, true);
			return complete();
		}
		if (event.kind === 'range-offer') {
			move.nextSend = at + 1000 / range.rowsPerSecond;
			const transfer = nextRangeRow(move), source = this.net.units.get(range.source);
			if (!transfer || !source || !this.net.path(range.source, range.target, 0)) return complete();
			const packet = this.packets.background();
			if (!this.rangeDisk(source, 'read', transfer, at, packet.id)) return complete();
			return;
		}
		const target = this.net.units.get(range.target), transfer = event.transfer;
		if (event.kind === 'range-disk' && event.side === 'read') {
			const path = this.net.path(range.source, range.target);
			if (path && this.net.send(path)) {
				if (node) this.startTableWork(node, at);
				const packet = event.packet === undefined
					? this.packets.background() : { id: event.packet, kind: 'background' as const };
				const due = recordTransit(this.packets, packet, path, at);
				return this.host.schedule(due, { kind: 'range-transit', transfer, packet: packet.id, wire: inFlight(path) });
			}
		} else if (event.kind === 'range-transit' || event.kind === 'range-slot') {
			if (target && this.net.up(target.id) && (event.kind === 'range-slot' || this.net.resolve(event.wire))) {
				if (!this.rangeDisk(target, 'apply', transfer, at, event.packet))
					this.host.schedule(at + rowWriteMs, { kind: 'range-slot', transfer, packet: event.packet });
				return;
			}
		} else if (node) {
			const table = this.table(node);
			if (table) {
				const { def, data } = table, store = this.linkedStore(node, def, data);
				const { row } = transfer.change;
				store.replace({ ...row });
				this.persistLinkedRow(node, def, data, store, row);
				data.generation++;
				completeRangeRow(move, transfer, def.primary);
				if (event.packet !== undefined) this.packets.end(event.packet, at, false);
				return complete();
			}
		}
		if (event.packet !== undefined) this.packets.end(event.packet, at, true);
		complete();
	}

	private sqlPool(id: string) {
		return ConnectionPool.over(this.s.pools[id] ??= ConnectionPool.fresh(sqlConnections, defaultPoolWaitMs));
	}

	private rangeKey(r: Request, table: LinkedTable) {
		if (r.operation === 'linked-write') return r.edit?.[table.primary];
		const lookup = r.roof?.active?.lookup;
		if (lookup?.field === table.primary && !lookup.page && !lookup.keys) return lookup.value;
	}

	private rangeRefusal(r: Request, node: Unit, table: LinkedTable, committing = false) {
		const { tableRange: range, linkedSchema } = this.s.layout;
		if (!range || table !== linkedSchema?.root) return;
		const key = this.rangeKey(r, table);
		if (key === undefined) return 'Use an exact primary key on a partitioned table.';
		const move = this.s.rangeMove;
		const owner = rangeOwner(range, key, move?.switchedAt !== undefined);
		if (owner !== node.id) return node.id + ' no longer owns key ' + key + '. Owner · ' + owner + '.';
		if (!committing && r.operation === 'linked-write' && move?.held &&
			rangeOwner(range, key, true) === range.target) return 'New saves for this range are on hold.';
	}

	private rejectTable(r: Request, at: number, detail: string) {
		if (this.routeRefusal(r, at, { detail })) return;
		r.trace.push(detail);
		r.businessRejection = detail;
		this.respond(r, at);
	}

	private query(r: Request, n: Unit, at: number) {
		const table = this.table(n);
		if (table && (table.def.storable || table.def.index)) {
			if (!r.linked && r.operation !== 'linked-write')
				return this.fail(r, at, 'This table cannot serve that operation.');
			const refusal = this.rangeRefusal(r, n, table.def);
			if (refusal) return this.rejectTable(r, at, refusal);
			const work = this.s.sqlWork[n.id] ??= { active: 0, waiting: [] };
			work.waiting.push({ r, at });
			this.startTableWork(n, at);
			if (work.waiting.at(-1)?.r === r) {
				const pool = this.sqlPool(n.id);
				pool.recordQueue(work.waiting.length);
				this.packets.enqueue(this.packet(r), n.id, at);
				if (Number.isFinite(pool.waitMs))
					this.host.schedule(at + pool.waitMs, { kind: 'table-wait', node: n.id, id: r.id }, 'deadline');
			}
			return;
		}
		const pool = this.sqlPool(n.id);
		const grant = pool.reserve(at);
		if (!grant) {
			// A forecast refusal is only visible when the caller gives up waiting.
			r.waitMs = (r.waitMs ?? 0) + pool.waitMs;
			this.packets.enqueue(this.packet(r), n.id, at);
			this.host.schedule(at + pool.waitMs, { kind: 'pool-timeout', r, node: n.id });
			return;
		}
		const rowBatch = r.roof?.active?.lookup;
		const extraProbes = rowBatch?.mode === 'batch' ? Math.max(0, (rowBatch.keys?.length ?? 0) - 1) : 0;
		const authorProbes = readsHeadline(r.roof?.active?.source) ? 0 : Math.max(0, (this.feedAuthors(r)?.length ?? 0) - 1);
		const end = grant.start + flatQueryMs + extraProbes * batchKeyProbeMs + authorProbes * extraAuthorProbeMs;
		pool.commit(grant, end);
		if (r.roof?.active) {
			r.roof.active.start ??= grant.start;
			r.roof.active.end = end;
		}
		r.waitMs = (r.waitMs ?? 0) + (grant.start - at);
		r.queryMs = (r.queryMs ?? 0) + (end - grant.start);
		this.packets.stay(this.packet(r), n.id, at, grant.start, end);
		this.host.schedule(end, { kind: 'charge', node: n.id, r });
	}
	/** Acquire a real connection first. A queued SELECT observes commits made
	 * before it starts, and keeps that result while the connection is busy. */
	private startTableWork(node: Unit, at: number) {
		const work = this.s.sqlWork[node.id];
		const table = this.table(node);
		if (!work?.waiting.length || !table || !this.net.up(node.id)) return;
		const pool = this.sqlPool(node.id);
		while (work.active < pool.size && work.waiting.length) {
			const waiting = work.waiting.shift()!;
			const { r } = waiting;
			const refusal = this.rangeRefusal(r, node, table.def, true);
			if (refusal) {
				r.waitMs = (r.waitMs ?? 0) + at - waiting.at;
				this.packets.dequeue(r.id, at);
				this.rejectTable(r, at, refusal);
				continue;
			}
			const grant = pool.reserve(at)!;
			const store = this.linkedStore(node, table.def, table.data);
			const key = r.roof?.active?.lookup;
			const plan = key && planLinkedRead(store, key, r.linked?.offer.request.take,
				this.s.layout.linkedSchema?.pageOrder, r.linked?.nextKey);
			const duration = r.operation === 'linked-write' ? linkedWriteMs(store)
				: plan?.workMs ?? rowReadBaseMs;
			const end = at + duration;
			work.active++;
			pool.commit(grant, end);
			pool.recordWait(at - waiting.at);
			if (r.roof?.active) {
				r.roof.active.start ??= at;
				r.roof.active.end = end;
			}
			r.waitMs = (r.waitMs ?? 0) + at - waiting.at;
			r.queryMs = (r.queryMs ?? 0) + duration;
			this.packets.dequeue(r.id, at);
			this.packets.stay(this.packet(r), node.id, at, at, end);
			this.host.schedule(end, { kind: 'table-query', node: node.id, r, startedAt: at, plan });
		}
	}

	interruptTable(id: string, at: number, detail = 'Power interrupted SQL work at ' + id + '.') {
		for (const well of Object.keys(this.s.returnWells))
			if (well.startsWith(id + '/')) delete this.s.returnWells[well];
		const work = this.s.sqlWork[id];
		if (!work) return;
		for (const { r, at: arrived } of work.waiting) {
			r.waitMs = (r.waitMs ?? 0) + at - arrived;
			this.fail(r, at, detail);
		}
		work.waiting.length = 0;
		work.active = 0;
		this.sqlPool(id).disconnect();
		this.host.eachPending(event => {
			if (event.kind === 'range-disk' && event.node === id ||
				event.kind === 'range-slot' && this.s.layout.tableRange?.target === id) {
				event.stopped = true;
				if (event.packet !== undefined) this.packets.end(event.packet, at, true);
				return;
			}
			if (event.kind !== 'table-query' || event.node !== id || event.stopped) return;
			event.stopped = true;
			const { r } = event;
			const call = r.roof?.active;
			if (call?.end !== undefined) r.queryMs = (r.queryMs ?? 0) - (call.end - at);
			if (call) call.end = at;
			this.fail(r, at, detail);
		});
	}

	private feed(r: Request, data: Data, source: 'Replica' | 'Stored') {
		const authors = this.feedAuthors(r);
		const cutoff = r.feedCutoff ?? 0;
		r.feedReply = authors && data.authorPosts
			? packFeed(authors.map(author => readFeed(data.authorPosts!['author/' + author], cutoff, r.dataset)))
			: readFeed(data.posts, cutoff, r.dataset, authors);
		if (authors) r.trace.push('Author probes · ' + (authors.join(', ') || 'none'));
		r.trace.push(source + ' posts · ' + (r.feedReply.join(', ') || 'empty'));
	}
	private feedAuthors(r: Request) {
		return r.roof?.active?.authors ?? this.requestAuthors(r);
	}
	private requestAuthors(r: Request, above = 0): string[] | undefined {
		if (r.collection?.scope !== 'following') return;
		const audience = this.s.layout.feedAudience;
		if (!audience) return [];
		const following = r.following ?? followedAuthors(audience, r.reader?.name ?? '');
		return following.filter(author => (audience.authors[author]?.length ?? 0) > above);
	}
	private postsMemoryScope(r: Request) {
		// A public post the reader does not follow cannot invalidate a personal page.
		return this.s.layout.feedAudience && r.collection?.scope === 'public' ? 'public' : undefined;
	}

	private commitRowTrain(r: Request, plan: TableRead, at: number) {
		const linked = r.linked!, key = r.roof!.active!.lookup!;
		const { found, examined } = plan;
		if (key.keys) linked.nextKey = (linked.nextKey ?? 0) + (key.mode === 'batch' ? key.keys.length : 1);
		key.matches = (key.matches ?? 0) + found.length;
		key.examined = (key.examined ?? 0) + examined;
		key.queries = (key.queries ?? 0) + 1;
		if (key.keys && new Set(found.map(row => row[key.field])).size !== found.length) {
			const detail = 'The related key matched more than one row.';
			if (this.routeRefusal(r, at, { detail })) return;
			return this.fail(r, at, detail);
		}
		const items = this.tableTrainItems(r, found);
		this.moveTrain(r, this.newTrain('table', [r.path.at(-1)!], items, at), at);
	}

	private tableTrainItems(r: Request, rows: readonly (Row | null)[]): ResultTrain['items'] {
		const side = rowSide(r.roof?.active?.source)!;
		const primary = this.s.layout.linkedSchema![side].primary;
		const items = rows.flatMap(row => row ? [{ row, value: String(row[primary]), cargo: 'schematic' }] : []);
		return items.length ? items : [{ value: 'empty', empty: true }];
	}

	/** Pending saves from before result trains used a single table-only event. */
	private restoreRowTrain(r: Request, old: RowTrain, at: number) {
		const train = this.newTrain('table', [old.wire], this.tableTrainItems(r, old.rows), old.at);
		train.next = old.next;
		train.trace.failed = old.failed;
		for (const row of old.received) {
			const index = old.rows.findIndex(candidate => candidate !== null &&
				Object.keys(row).every(field => candidate[field] === row[field]));
			if (index !== -1) train.received.push(index);
		}
		const offset = train.firstCar = old.next - old.flights.length;
		for (const [i, flight] of old.flights.entries()) {
			const row = offset + i;
			train.trace.cars[i] = {
				...train.items[row], row, packet: flight.id, depart: carDeparture(train, row),
			};
			train.flights.push({ trainRow: row, leg: 0, due: flight.due });
		}
		this.moveTrain(r, train, at);
	}

	private newTrain(kind: ResultTrain['kind'], route: ResultTrain['route'], items: ResultTrain['items'],
		at: number, prepared?: ResultTrain['trace']) {
		return resultTrain(kind, route, items, prepared ?? { id: this.packets.background().id,
			total: items[0]?.empty ? 0 : items.length, at, cars: [] });
	}

	private newTrainCar(r: Request, train: ResultTrain, row: number): TrainCar {
		const { value, cargo, empty } = train.items[row];
		return { row, packet: this.packets.fragment(this.packet(r)).id, depart: carDeparture(train, row), value, cargo, empty };
	}

	private attachCallTrain(r: Request, train: ResultTrain) {
		const run = r.roof, call = run?.active, step = run?.trace.steps.at(-1);
		if (!run || !call || !step?.unanswered) return;
		const block = run.grid[step.index]!;
		const found = train.kind === 'posts' || !!call.lookup?.page || !train.items[0]?.empty;
		train.trace.port = returnTile(step.index, block.direction, exitFor(block, found), run.width ?? roofWidth);
		train.trace.direction = opposite[block.direction];
		call.train = step.unanswered.train = train.trace;
		const traces = step.trains ??= [];
		const existing = traces.findIndex(candidate => candidate.id === train.trace.id);
		if (existing === -1) traces.push(train.trace);
		else traces[existing] = train.trace;
	}

	/** Expose each landed pallet on the same well while SQL is still returning
	 * later cars. A well occupancy can delay the next landing but never change the wire time. */
	private raiseTrainCar(r: Request, train: ResultTrain, car: TrainCar, at: number) {
		const run = r.roof, socket = train.trace.port;
		if (!r.handler || !run || socket === undefined || train.items[car.row].empty) return;
		const well = r.handler + '/' + run.pod + '/' + socket;
		car.roofAt = Math.max(at, this.s.returnWells[well] ?? at);
		car.raisedAt = car.roofAt + raiseCarMs;
		car.beltEnd = car.raisedAt + unloadCarMs;
		this.s.returnWells[well] = car.raisedAt;
		const step = run.trace.steps.at(-1);
		if (step) run.trace.end = step.end = Math.max(step.end, car.beltEnd);
	}

	/** The row pump owns every real booking in both directions of the roof.
	 * Only the public request owns a verdict, after its last successful car. */
	private moveTrain(r: Request, train: ResultTrain, at: number) {
		const attempt = r.readCallerId === undefined ? undefined : this.s.readAttempts[r.id];
		const receiver = r.readCallerId === undefined ? r : attempt?.caller;
		const step = r.roof?.trace.steps.at(-1), key = r.roof?.active?.lookup;
		if (train.kind === 'reply') {
			if (r.roof) r.roof.trace.replyTrain = train.trace;
		} else {
			this.attachCallTrain(r, train);
			if (receiver && receiver !== r) this.attachCallTrain(receiver, train);
		}
		const due = advanceResultTrain(train, at, {
			car: row => this.newTrainCar(r, train, row),
			send: (car, wire, sent) => {
				const path = this.net.resolve(wire, true);
				if (!path || !this.net.send(path, true)) {
					if (path) r.wanFailure ??= this.net.wanFull(path);
					this.noteWanInterruption(r, wire);
					this.noteLostHost(r, wire);
					this.packets.end(car.packet, sent, true);
					return;
				}
				if (key) key.packets = (key.packets ?? 0) + 1;
				if (path.some(hop => hop.dropped)) car.wireDropped = true;
				return recordTransit(this.packets, { ...this.packet(r), id: car.packet, key: r.id }, path, sent, true);
			},
			arrive: (car, wire, landed) => {
				if (!car.wireDropped && this.net.resolve(wire, true)) return true;
				this.noteWanInterruption(r, wire);
				this.noteLostHost(r, wire);
				this.packets.end(car.packet, landed, true);
				return false;
			},
			land: (car, landed) => {
				this.packets.end(car.packet, landed, false);
				const item = train.items[car.row];
				if (item.row && key) {
					key.received = (key.received ?? 0) + 1;
					const side = rowSide(r.roof!.active!.source)!;
					(key.receivedKeys ??= []).push(item.row[this.s.layout.linkedSchema![side].primary]);
				}
				if (train.kind !== 'reply' && receiver) this.raiseTrainCar(receiver, train, car, landed);
			},
		});
		if (Number.isFinite(due)) return this.host.schedule(due, { kind: 'result-train', r, train });
		train.trace.end = at;
		r.transportMs = (r.transportMs ?? 0) + at - train.trace.at;
		if (train.trace.failed) {
			if (step?.unanswered && key) step.unanswered.lookup = key;
			if (train.kind === 'reply') train.trace.cars.length = train.next;
			const received = train.received.filter(row => !train.items[row].empty).length;
			const label = train.kind === 'table' ? 'SQL reply' : train.kind === 'posts' ? 'Posts reply' : 'Customer reply';
			return this.fail(r, at, label + ' train interrupted · ' + received +
				(received === 1 ? ' row arrived.' : ' rows arrived.'));
		}
		if (train.kind === 'reply') return this.deliver(r, at);
		const run = r.roof!, call = run.active!;
		if (train.kind === 'posts') {
			r.feedReply = train.received.flatMap(row => train.items[row].post ?? []);
			r.path.length = call.depth;
			if (r.readCallerId !== undefined) return this.readReturned(r.id, at);
			return this.resumeProgram(r, at, true);
		}
		this.finishTableTrain(r, train, at);
	}

	private finishTableTrain(r: Request, train: ResultTrain, at: number) {
		const run = r.roof!, call = run.active!, key = call.lookup!, linked = r.linked!;
		const rows = train.received.flatMap(index => {
			const row = train.items[index].row;
			return row ? [row] : [];
		});
		r.path.length = call.depth;
		const app = this.net.units.get(r.handler!);
		const pod = app && this.s.fleets[app.id]?.copies.find(copy => copy.id === run.pod);
		if (!app || !pod || !this.net.up(app.id)) {
			this.noteLostHost(r);
			return this.fail(r, at, 'Calling Pod unavailable.');
		}
		if (key.page) {
			linked.page = rows;
			linked.last = rows[0];
		} else {
			(linked.relatedRows ??= []).push(...rows);
			linked.last = rows[0];
			if (linked.nextKey! < key.keys!.length) return this.hop(r, app, bindingRole(call.source), at);
			if (!linked.page && linked.relatedRows.length === 1) linked.rows.related = linked.relatedRows[0];
		}
		const value = key.page || linked.relatedRows?.length ? String(key.received ?? 0) : undefined;
		completeCall(run, pod, at, value, this.programPort(r, app, at));
	}

	private commit(r: Request, n: Unit, at: number, readPlan?: TableRead) {
		if (r.operation === 'linked-read') {
			const key = r.roof?.active?.lookup, table = this.table(n), linked = r.linked;
			if (!linked || !table || !key) return this.fail(r, at, 'The table could not read the bound key.');
			const store = this.linkedStore(n, table.def, table.data);
			const plan = readPlan ?? planLinkedRead(store, key,
				linked.offer.request.take, this.s.layout.linkedSchema?.pageOrder, linked.nextKey);
			if (!plan) return this.fail(r, at, 'The query had no bound key.');
			if (key.page || key.keys) return this.commitRowTrain(r, plan, at);
			const matches = plan.found.length;
			key.matches = matches;
			key.examined = plan.examined;
			linked.returning = matches === 1 ? plan.found[0] : undefined;
			r.trace.push(n.id + ' · ' + key.field + ' = ' + key.value + ' · ' +
				(matches > 1 ? 'multiple matches' : matches ? 'one row' : 'no matching row'));
			return this.respond(r, at);
		}
		const s = this.s,
			db = s.dbs[n.id],
			p = s.policy;
		const before = db.generation;
		switch (readsHeadline(r.roof?.active?.source) ? 'read' : r.operation) {
			case 'linked-write': {
				const table = this.table(n), schema = s.layout.linkedSchema, side = r.mutation?.target ?? 'root';
				if (!table || !schema || !r.edit || table.def !== schema[side])
					return this.fail(r, at, 'The table could not save this ticket.');
				const { def, data } = table;
				const refusal = this.rangeRefusal(r, n, def, true);
				if (refusal) return this.rejectTable(r, at, refusal);
				const store = this.linkedStore(n, def, data);
				const indexOfCall = r.roof?.trace.steps.at(-1)?.index;
				const copy = indexOfCall !== undefined && r.roof?.grid[indexOfCall]?.copyRelated;
				const edit = bindLinkedWrite(schema, side, r.edit, r.mutation, copy);
				const rejection = typeof edit === 'string' ? edit : upsertLinkedRow(def, store, edit);
				if (typeof edit === 'string' || rejection) {
					r.businessRejection = rejection;
					return this.respond(r, at);
				}
				const row = this.persistLinkedRow(n, def, data, store, edit);
				const value = row[def.primary];
				const range = s.layout.tableRange, move = s.rangeMove;
				if (range && move && move.switchedAt === undefined && n.id === range.source &&
					rangeOwner(range, value, true) === range.target) {
					recordRangeWrite(move, row, def.primary);
					this.scheduleRange(at);
				}
				r.committed = true;
				r.savedRow = row;
				r.trace.push(def.title + ' · saved ' + def.primary + ' ' + value
					+ (store.secondary ? ' · updated secondary index' : ''));
				break;
			}
			case 'price-edit': {
				const key = r.access?.listing ?? 'crater-map';
				const listing = (db.catalog ??= newCatalog())[key];
				r.trace.push(cityListings[key].label + ' · owner ' + listing.ownerId);
				if (!this.authorize(r, n, at, listing.ownerId)) return;
				listing.price++;
				r.committed = true;
				r.trace.push(cityListings[key].label + ' · price committed at $' + listing.price);
				this.accessEffect(r, 'price-change', at);
				break;
			}
			case 'checkout': {
				r.checkoutCorrect = true;
				const receipt = s.paymentReceipts[r.token];
				if (p.idempotent && (receipt || Object.hasOwn(db.holds, r.token))) {
					s.duplicates++;
					r.checkoutCorrect = receipt?.correct ?? true;
					const charge = receipt?.charge ?? db.holds[r.token];
					r.trace.push('Original charge receipt returned for order ' + r.token + ' · charge ' + charge + '.');
				} else {
					const stock = p.atomic ? db.slots : (r.seenStock ?? 0);
					if (stock <= 0) {
						s.stockouts++;
					r.businessRejection = 'Sold out · no charge';
					return this.respond(r, at);
					}
					db.slots--;
					db.oversells += Number(db.slots < 0);
					r.checkoutCorrect = db.slots >= 0;
					db.charges++;
					if (receipt || Object.hasOwn(db.holds, r.token)) s.duplicateCharges++;
					db.holds[r.token] = db.charges;
					if (r.manual) s.paymentReceipts[r.token] ??= { charge: db.charges, correct: r.checkoutCorrect };
					db.lastCharge = r.token;
					const keys = Object.keys(db.holds);
					if (keys.length > 256) delete db.holds[Number(keys[0])];
					r.trace.push('Charge ' + db.charges + ' committed for order ' + r.token + '.');
				}
				r.committed = true;
				break;
			}
			case 'crawl':
				this.appendFrom(n.id, 'crawl', db.version % 8);
				r.trace.push('Catalog URL queued for indexing.');
				break;
			case 'publish':
				db.version++;
				db.deleted = false;
				r.headlineReply = { dataset: db.dataset ?? n.id, version: db.version, deleted: false, recoveryEpoch: db.recoveryEpoch };
				r.committed = true;
				r.trace.push('Headline committed v' + db.version);
				this.appendFrom(n.id, 'change', db.version, db.deleted);
				break;
			case 'shorten':
				db.shortLinks++;
				s.latestShort = { writer: n.id, key: db.shortLinks };
				r.committed = true;
				r.trace.push('Created short link ' + n.id + '-' + db.shortLinks);
				break;
			case 'redirect': {
				const gateway = r.visits.find((id) => this.net.units.get(id)?.role === 'gateway');
				if (gateway && p.edge) r.savedEdge = gateway;
				if (r.short && r.short.key > db.shortLinks)
					return this.finish(r, at, false, 'Short link missing from restored data.');
				this.appendFrom(n.id, 'click', r.id);
				r.trace.push('Redirect resolved · ' + this.shortKey(r));
				break;
			}
			case 'message': {
				const post = publish(s.publications, db.dataset ?? n.id, r.author);
				storePost(db.posts ??= [], post);
				r.post = post.id;
				db.chats++;
				r.committed = true;
				if (r.author !== undefined) {
					const index = db.authorPosts ??= {};
					storePost(index['author/' + r.author] ??= [], post);
					this.appendFrom(n.id, 'feed-post', 0, undefined, post);
					r.trace.push('Post #' + post.id + ' stored · ' + r.author + ' · '
						+ s.layout.feedAudience!.authors[r.author].length + ' followers');
					break;
				}
				this.appendFrom(n.id, 'chat', p.push ? 12 : 1, undefined, post);
				r.trace.push(
					'Post #' + post.id + ' stored · ' +
						(p.push ? '12 follower deliveries queued' : 'followers assemble the feed on read'),
				);
				break;
			}
			case 'feed':
			case 'briefing':
				this.feed(r, db, 'Stored');
				break;
			case 'location':
				db.latestLocation++;
				r.committed = true;
				this.appendFrom(n.id, 'location', db.latestLocation);
				r.trace.push('Location updated · ' + db.latestLocation);
				break;
			default:
				if (!db.deleted) r.version = db.version;
				r.headlineReply = { dataset: db.dataset ?? n.id, version: db.version, deleted: db.deleted, recoveryEpoch: db.recoveryEpoch };
				r.trace.push(db.deleted ? 'Headline deleted' : 'Writer returned headline v' + db.version);
		}
		const paired = r.waitForReplica ?? p.sync;
		if (r.committed) {
			db.generation++;
			r.sqlCommit = { writer: n.id, required: paired ? 'replica' : 'local', committedAt: at };
			r.trace.push(n.id + ' committed locally · ' + (paired ? 'waiting for a replica.' : 'primary receipt.'));
		}
		const synchronous = r.sqlCommit && paired ? this.net.targets(n.id, 'reader').find(reader => {
			// An existing unbound copy can take its installed writer's dataset.
			// A newly wired reader still has to catch up before it can confirm.
			const dataset = s.copies[reader.id]?.dataset;
			return !reader.replicationPaused && this.receives(reader, dataset === undefined ? undefined : db.dataset)
				&& this.net.path(n.id, reader.id);
		}) : undefined;
		if (db.generation !== before) {
			for (const reader of this.net.targets(n.id, 'reader')) {
				if (reader.id === synchronous?.id || !reader.streamCommits || reader.replicationPaused || !this.ready(reader.id)) continue;
				sendReplicaCopy(s, this.net, this.host, n.id, reader.id, at, commitApplyMs, this.packets);
			}
		}
		if (r.sqlCommit && paired) {
			const reader = synchronous,
				path = reader && this.net.path(n.id, reader.id);
			if (!reader || !path || !this.net.send(path))
				return this.fail(r, at, 'Local commit recorded. Remote acknowledgement unavailable.');
			r.sqlCommit.replica = reader.id;
			const wire = inFlight(path);
			r.path.push(wire);
			this.host.schedule(this.travel(r, path, at), {
				kind: 'commit-arrival', r, source: n.id, target: reader.id, wire, data: structuredClone(db),
			});
			return;
		}
		if (r.sqlCommit && this.dropPaymentReply(r, at)) return;
		this.respond(r, at);
	}
	/** Losing a payment reply must not cancel the commit or its replication. */
	private dropPaymentReply(r: Request, at: number) {
		if (r.operation !== 'checkout' || !this.s.dropAck) return false;
		this.s.dropAck = false;
		this.fail(r, at, 'Payment committed. Acknowledgement lost. Retry order ' + r.token + '.');
		return true;
	}
	/** A later snapshot from the same timeline already includes earlier
	 * commits. A promoted or restored writer may have a different timeline. */
	private applyReplica(source: string, target: string, data: Data) {
		if (!this.net.targets(source, 'reader').some(reader => reader.id === target)) return false;
		const current = this.s.copies[target];
		if (current && current.generation > data.generation)
			return current.dataset === data.dataset && current.recoveryEpoch === data.recoveryEpoch;
		this.s.copies[target] = data;
		delete this.s.coldReaders[target];
		return true;
	}
	/** One event of a request, at its own time. */
	handle(at: number, e: CityEvent) {
		if (e.kind === 'range-offer' || e.kind === 'range-disk' || e.kind === 'range-slot' || e.kind === 'range-transit')
			return this.advanceRange(e, at);
		if (e.kind === 'feed-copy') {
			const inbox = this.s.consumers[e.target];
			const finished = inbox?.copyDue === at && this.net.up(e.target);
			if (e.packet !== undefined) this.packets.end(e.packet, at, !finished);
			if (!finished) return;
			delete inbox.copyDue;
			drain(inbox, 1);
			if (this.net.units.get(e.target)?.inboxAudienceMax !== undefined)
				startInboxCopy(this.s, this.host, e.target, at, this);
			return;
		}
		if (e.kind === 'feed-publish' || e.kind === 'feed-consume') {
			const delivered = !!this.net.resolve(e.wire);
			if (e.packet !== undefined) this.packets.end(e.packet, at, !delivered);
			if (e.kind === 'feed-publish') {
				if (delivered) append(this.s.logs[e.target], 'feed-post', 0, Math.floor(at / 1000), undefined, e.post);
				else this.queuePublication(e.source, 'feed-post', 0, undefined, e.post);
			} else if (delivered) {
				const target = this.net.units.get(e.target), authors = this.s.layout.feedAudience?.authors;
				const through = target?.inboxAudienceMax, log = this.s.logs[e.source];
				if (authors && through !== undefined && log) {
					const inbox = this.s.consumers[e.target];
					inbox.subscriptionSource = e.source;
					consume(inbox, { next: e.through, records: log.records.filter(record => record.id <= e.through) },
						8, 'chat', { through, authors });
					startInboxCopy(this.s, this.host, e.target, at, this);
				}
			}
			return;
		}
		if (e.kind === 'read-deadline') return this.readDeadline(e.key, at);
		if (e.kind === 'row-train') return this.restoreRowTrain(e.r, e.train, at);
		if (e.kind === 'result-train') {
			const r = e.r.readCallerId === undefined ? e.r : this.s.readAttempts[e.r.id]?.remote;
			if (r) return this.moveTrain(r, e.train, at);
			return;
		}
		if (e.kind === 'film-notice') return this.notices.handle(e, at);
		if (e.kind === 'film-publish' || e.kind === 'film-published' || e.kind === 'film-consume' || e.kind === 'film-commit')
			return this.filmLog.handle(e, at);
		if (e.kind === 'film-fallback') {
			const pickup = this.s.filmPickups[e.key];
			if (pickup && pickup.deliveredAt === undefined) {
				pickup.fallbackStarted = true;
				this.askForFilm(pickup, at);
			}
			return;
		}
		if (e.kind === 'render-dispatch') return this.renders.dispatch(at);
		if (e.kind === 'render') return this.renders.handle(at, e);
		if (e.kind === 'commit-arrival') {
			if (!this.net.resolve(e.wire)) {
				this.noteWanInterruption(e.r, e.wire);
				return this.fail(e.r, at, 'Local commit recorded. Copy interrupted before reaching ' + e.target + '.');
			}
			e.r.visits.push(e.target);
			this.packets.stay(this.packet(e.r), e.target, at, at, at + commitApplyMs);
			this.host.schedule(at + commitApplyMs, { ...e, kind: 'commit-apply' });
			return;
		}
		if (e.kind === 'commit-apply') {
			const { r, source, target, data } = e;
			r.replicaApplyMs = commitApplyMs;
			// A copy that arrived can still apply after a cable cut. Its ACK
			// must travel back on the original, uninterrupted return path.
			if (!this.net.up(target) || !this.applyReplica(source, target, data))
				return this.fail(r, at, 'Local commit recorded. ' + target + ' could not confirm the copy.');
			r.sqlCommit!.appliedAt = at;
			r.trace.push(target + ' applied the commit in ' + commitApplyMs + ' ms.');
			return this.respond(r, at);
		}
		if (e.kind === 'sync') {
			const reachable = this.net.resolve(e.wire) && this.net.up(e.target);
			if (e.packet !== undefined) this.packets.end(e.packet, at, !reachable);
			if (!reachable) return;
			const role = this.net.units.get(e.target)?.role;
			if (role === 'reader') this.applyReplica(e.source, e.target, e.data);
			if (role === 'backup' && e.data.dataset) {
				this.s.vaults[e.target] = e.data;
				const history = this.s.snapshots[e.target] ??= [];
				history.unshift({ source: e.source, dataset: e.data.dataset, at: e.capturedAt ?? this.s.time, data: e.data });
				if (history.length > 8) history.pop();
			}
			return;
		}
		if (e.kind === 'table-wait') {
			const waiting = this.s.sqlWork[e.node]?.waiting;
			const index = waiting?.findIndex(item => item.r.id === e.id) ?? -1;
			if (!waiting || index < 0) return;
			const [{ r, at: arrived }] = waiting.splice(index, 1);
			r.waitMs = (r.waitMs ?? 0) + at - arrived;
			this.sqlPool(e.node).recordWait(at - arrived, true);
			this.packets.dequeue(r.id, at);
			this.packets.stay(this.packet(r), e.node, at, at, at, { rejected: true });
			return this.fail(r, at, 'Writer connection pool timed out.', e.node);
		}
		if (e.kind === 'table-query') {
			if (e.stopped) return;
			this.s.sqlWork[e.node].active--;
			const node = this.net.units.get(e.node);
			if (!node || node.role !== 'writer' || !this.net.up(e.node)) return this.fail(e.r, at, 'Table unavailable · ' + e.node);
			this.commit(e.r, node, at, e.plan);
			this.startTableWork(node, at);
			return;
		}
		// Rejoin a restored event to the in-flight message after JSON save.
		const r = e.r.readCallerId === undefined ? e.r : this.s.readAttempts[e.r.id]?.remote;
		if (!r) return;
		r.collection ??= collectionRequest(r.operation, !!this.s.layout.feedAudience);
		if (e.kind === 'start' && r.film) {
			const pickup = this.s.filmPickups[filmKey(r.film)];
			if (pickup?.pending === r.id) pickup.sent = (pickup.sent ?? 0) + 1;
		}
		if (e.kind === 'pool-timeout') {
			this.packets.dequeue(r.id, at);
			this.packets.stay(this.packet(r), e.node, at, at, at, { rejected: true });
			const name = this.net.units.get(e.node)?.role === 'reader' ? 'Replica' : 'Writer';
			const detail = name + ' connection pool timed out.';
			if (this.routeRefusal(r, at, { detail, pool: e.node })) return;
			return this.fail(r, at, detail, e.node);
		}
		if (e.kind === 'start' && servesPosts(r.operation)) {
			if (r.reader) r.reader.known = lastSeen(this.s.readerMemory, r.reader.name, r.dataset, this.postsMemoryScope(r));
			r.following = this.requestAuthors(r);
			r.feedCutoff = openFeed(this.s.publications, r.id, r.dataset, r.following);
		}
		if (e.kind === 'start' && (canonicalEndpoint(r.operation) === 'read' || wantsHeadline(r))) {
			r.openingHeadlines = {};
			r.expectedHeadlineDataset = (wantsHeadline(r) ? datasetFor(this.s, 'read') : r.dataset)
				?? this.s.headlineDataset ?? undefined;
			for (const [id, { dataset, version, deleted, recoveryEpoch }] of Object.entries(this.s.dbs))
				r.openingHeadlines[dataset ?? id] = { version, deleted, recoveryEpoch };
			if (wantsHeadline(r) && r.reader)
				r.reader.knownHeadline = lastSeen(this.s.readerMemory, r.reader.name, r.expectedHeadlineDataset);
		}
		if (e.kind === 'wire-timeout') return this.fail(r, at, r.committed ? 'Acknowledgement lost after commit.' : 'Request timed out after packet loss.');
		if (e.dropped || e.wire?.some(hop => hop.dropped)) {
			this.packets.end(r.id, at, true);
			if (r.readCallerId !== undefined) return;
			return this.host.schedule(Math.max(at, r.start + 1200), { kind: 'wire-timeout', r, node: e.node });
		}
		if (r.readCallerId === undefined && at - r.start > 1200)
			return this.fail(r, at, r.committed ? 'Timed out after commit.' : 'Request deadline exceeded.');
		if (e.wire && !this.net.resolve(e.wire)) {
			this.noteWanInterruption(r, e.wire);
			const host = this.noteLostHost(r, e.wire);
			return this.fail(
				r,
				at,
				r.committed ? 'Acknowledgement lost after commit.' : host ? 'Connection to ' + host + ' lost in transit.' : 'Cable cut in transit.',
			);
		}
		if (e.kind === 'reply') {
			// Earlier saves already popped the in-flight leg. Its wire was checked above.
			if (e.returnIndex === undefined) return this.respond(r, at);
			return this.returns.arrive(r, r.path, e.returnIndex, at, e.resume);
		}
		if (e.kind === 'instruction' && r.hostStoppedAt !== undefined) {
			stopInstruction(r.roof!, r.hostStoppedAt);
			this.noteLostHost(r);
			return this.fail(r, at, 'Power interrupted the admitted Pod at ' + e.node + '.');
		}
		const n = this.net.units.get(e.node);
		if (!n || !this.net.up(n.id)) return this.fail(r, at, 'Endpoint unavailable · ' + e.node);
		if (e.kind === 'instruction') {
			const run = r.roof!;
			const pod = this.s.fleets[n.id]?.copies.find(copy => copy.id === run.pod);
			if (!pod) {
				this.noteLostHost(r);
				return this.fail(r, at, 'Pod no longer available.');
			}
			return finishInstruction(run, pod, at, r.path.length, this.programPort(r, n, at));
		}
		if (e.kind !== 'charge') return this.serve(r, n, at);
		if (n.role === 'writer') return this.commit(r, n, at);
		if (n.role !== 'reader' || !servesPosts(r.operation)) return this.fail(r, at, 'Writer fenced before commit.');
		const data = this.s.copies[n.id];
		if (!data || Object.hasOwn(this.s.coldReaders, n.id) || (r.dataset !== undefined && data.dataset !== r.dataset)) {
			const detail = 'Replica no longer holds dataset ' + (r.dataset ?? 'for this feed') + '.';
			if (this.routeRefusal(r, at, { detail })) return;
			return this.fail(r, at, detail);
		}
		this.feed(r, data, 'Replica');
		this.respond(r, at);
	}
}
