import { WorkDispatcher } from '../../game/work-queue';
import { Wakes } from '../../game/engine/wakes';
import type { EventScheduler } from '../../game/world';
import type { Packet, Traffic } from '../../game/traffic';
import { dispatchOf, renderPacketId } from '../video';
import { inFlight, recordTransit, type Cable, type Crossing, type Network } from './network';
import type { CityRenderJob } from './operations';
import type { CityEvent, CityRenderEvent, CityState } from './state';
import type { FilmAddress } from './film-delivery';

type Work = { store: string; job: CityRenderJob };
const reservationPasses = [true, false] as const;

/** Durable film jobs use a wired worker slot and become playable on the result's arrival. */
export class CityRenderQueue {
	private readonly dispatcher = new WorkDispatcher();
	private readonly workers = new Map<string, Work>();
	private readonly storeNumbers = new Map<string, number>();
	private readonly rounds = new Wakes(at => this.clock.schedule(at, { kind: 'render-dispatch' }, 'sample'));

	constructor(private readonly state: CityState, private readonly net: Network,
		private readonly clock: EventScheduler<CityEvent>, private readonly traffic: Traffic,
		private readonly ready: (address: FilmAddress, at: number) => void) {
		state.encoderLastStore ??= {};
		for (const [store, data] of Object.entries(state.objects)) for (const job of data.jobs) {
			// Older checkpoints saved work at the next tick boundary, with no wire event to resume.
			if (!job.stage) job.worker = null;
			else if (job.worker && job.stage !== 'returning') this.workers.set(job.worker, { store, job });
		}
	}

	poll(at: number) {
		for (const [worker, work] of this.workers) {
			if (!this.state.objects[work.store]) {
				this.traffic.end(this.packet(work.store, work.job).id, at, true);
				this.workers.delete(worker);
			} else if (!this.net.up(worker)) this.requeue(work, at);
		}
		for (const unit of this.state.layout.units) {
			if (unit.role !== 'worker' || !this.net.up(unit.id)) continue;
			const work = this.workers.get(unit.id);
			if (work?.job.stage === 'holding') this.sendResult(work, unit.id, at);
		}
		this.rounds.at(at);
	}

	dispatch(at: number) {
		this.rounds.begin(at);
		// Match the narrower slots first when several workers are free at this time.
		for (const reserved of reservationPasses)
			for (const unit of this.state.layout.units) {
				if (unit.role !== 'worker' || !!unit.renderOnly !== reserved ||
					this.workers.has(unit.id) || !this.net.up(unit.id)) continue;
				this.assign(unit.id, at, unit.renderOnly);
			}
		// A loan fills an otherwise idle slot after ordinary pickups at this instant.
		for (const unit of this.state.layout.units) {
			if (unit.role !== 'worker' || !unit.renderOnly || !unit.renderLend ||
				this.workers.has(unit.id) || !this.net.up(unit.id)) continue;
			this.assign(unit.id, at, unit.renderOnly === 'Preview' ? 'HD' : 'Preview', true);
		}
	}

	inspect(worker: string) { return this.workers.get(worker); }

	stop(worker: string, at: number) {
		const work = this.workers.get(worker);
		if (work) this.requeue(work, at);
	}

	waiting(store: string, job: CityRenderJob, at: number) {
		this.traffic.enqueue(this.packet(store, job), store, at);
	}

	private assign(worker: string, at: number, only?: CityRenderJob['type'], borrowed?: true) {
		const stores = this.net.targets(worker, 'object');
		if (stores.length > 1) stores.sort((a, b) => a.id < b.id ? -1 : 1);
		const last = this.state.encoderLastStore[worker];
		const start = stores.findIndex(store => store.id === last) + 1;
		for (let i = 0; i < stores.length; i++) {
			const unit = stores[(start + i) % stores.length];
			const data = this.state.objects[unit.id];
			if (!data?.jobs.length) continue;
			const out = this.net.path(unit.id, worker);
			if (!out || !this.net.path(worker, unit.id, 0)) continue;
			const job = this.dispatcher.take(data.jobs, dispatchOf(unit.renderPolicy ?? this.state.policy.schedule),
				job => !job.stage && (!only || job.type === only) && (job.availableAt ?? 0) * 1000 <= at, job => job.type);
			if (!job || !this.net.send(out)) continue;
			job.worker = worker;
			if (borrowed) job.borrowed = true;
			job.attempt = (job.attempt ?? 0) + 1;
			const work = { store: unit.id, job };
			this.workers.set(worker, work);
			this.state.encoderLastStore[worker] = unit.id;
			const film = (data.films ??= {})[job.upload] ??= { saved: at };
			film[job.type] = { worker, assigned: at };
			this.traffic.dequeue(this.packet(unit.id, job).id, at);
			this.book(work, 'outbound', this.cross(work, out, at), out);
			return;
		}
	}

	handle(at: number, event: CityRenderEvent) {
		const data = this.state.objects[event.store];
		if (!data) return;
		const index = data.jobs.findIndex(job => job.upload === event.film && job.type === event.rendition);
		const job = data.jobs[index];
		if (!job?.worker || job.stage !== event.phase || job.attempt !== event.attempt) return;
		const work = { store: event.store, job }, worker = job.worker;
		if (event.wire && !this.net.resolve(event.wire)) return this.requeue(work, at);
		const trace = data.films?.[job.upload]?.[job.type];
		if (event.phase === 'outbound') {
			if (trace) trace.started = at;
			const due = at + job.left * 1000;
			this.traffic.stay(this.packet(work.store, job), worker, at, at, due);
			this.book(work, 'encoding', due);
		} else if (event.phase === 'encoding') this.sendResult(work, worker, at);
		else {
			if (trace) trace.delivered = at;
			if (job.type === 'Preview') data.previews++;
			else data.full++;
			this.traffic.end(this.packet(event.store, job).id, at, false);
			data.jobs.splice(index, 1);
			this.ready({ store: event.store, file: event.film, rendition: event.rendition }, at);
		}
	}

	private sendResult(work: Work, worker: string, at: number) {
		const path = this.net.path(worker, work.store);
		if (!path || !this.net.send(path)) {
			work.job.stage = 'holding';
			return;
		}
		this.book(work, 'returning', this.cross(work, path, at), path);
		this.workers.delete(worker);
		this.rounds.at(at);
	}

	private requeue(work: Work, at: number) {
		const { job, store } = work;
		if (job.worker && this.workers.get(job.worker)?.job === job) this.workers.delete(job.worker);
		this.traffic.end(this.packet(store, job).id, at, true);
		job.worker = null;
		job.left = job.duration;
		delete job.stage;
		delete job.due;
		delete job.borrowed;
		const film = this.state.objects[store]?.films?.[job.upload];
		if (film) delete film[job.type];
		this.waiting(store, job, at);
	}

	private book({ store, job }: Work, phase: CityRenderEvent['phase'], at: number, path?: readonly Cable[]) {
		job.stage = phase;
		job.due = at;
		this.clock.schedule(at, { kind: 'render', store, film: job.upload, rendition: job.type,
			phase, attempt: job.attempt!, wire: path && inFlight(path) });
	}

	private cross({ store, job }: Work, path: readonly Crossing[], at: number) {
		return recordTransit(this.traffic, this.packet(store, job), path, at);
	}

	private packet(store: string, job: CityRenderJob): Packet {
		let number = this.storeNumbers.get(store);
		if (number === undefined) this.storeNumbers.set(store, number = this.storeNumbers.size);
		return { id: renderPacketId(job.upload, job.type, number), kind: 'job', key: job.upload };
	}
}
