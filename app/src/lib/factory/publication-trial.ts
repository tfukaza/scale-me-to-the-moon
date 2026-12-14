import { Engine } from '../game/engine/engine';
import type { PlayableModel } from '../game/model-run';
import { messageHopMs as hop, type Packet } from '../game/traffic';
import type { RunEvent } from '../measure/run';
import { Publication, type CopyShipment, type PublicationRules } from './publication';
import { ConnectionPool } from './connection-pool';
import type { Board, Machine } from './topology';

export interface PublicationLoad {
	readonly at: number;
	readonly label: string;
	readonly action: 'rush' | 'edit' | 'verify' | 'disconnect' | 'restore' | 'fail' | 'recover';
	readonly readers?: number;
}
export interface PublicationPath extends PublicationRules {
	readonly board: Board;
	readonly client: Machine;
	readonly app: Machine;
	readonly db: Machine;
	readonly copy?: Machine;
	readonly queryCopy: boolean;
	readonly pause: boolean;
	readonly route: 'primary' | 'public' | 'all';
}

type Task = { run(at: number): void };
/** A bounded replay of public lookups and edits to one publication. The writable
 * store and the read-only store have distinct, fixed query pools. */
export function publicationTrial(path: PublicationPath, load: readonly PublicationLoad[], seed: number): PlayableModel {
	const { board, app, db, copy, client, queryCopy } = path;
	const pool = new ConnectionPool(1, 190), readPool = new ConnectionPool(4, 190);
	const history: string[][] = [];
	const journal: RunEvent[] = [];
	let lastCut = -1;
	let cut = false, down = false, failedAt = 0;
	let offered = 0, timely = 0, missing = 0, stale = 0, verified = 0, throughCopy = 0;
	let safe = 0, latency = 0, lag = 0, refused = 0, unconfirmed = 0, restored = 0;
	const commits = new Map<number, number>();
	const pending = new Set<number>();
	const engine = new Engine<Task>({
		open() {}, close() { engine.traffic.roll(); }, handle(at, task) { task.run(at); },
	}, seed, { intervalMs: 100 });
	const traffic = engine.traffic;
	function note(at: number, label: string, kind: RunEvent['kind'] = 'device') {
		journal.push({ at: at / 1000, label, kind });
		history.push([String(at), label, String(store.read(db.id) ?? '–'), String(copy && store.read(copy.id) || '–')]);
	}
	function acknowledge(version: number, at: number) {
		store.acknowledge(version);
		latency = Math.max(latency, at - commits.get(version)!);
		if (copy && (store.read(copy.id) ?? 0) >= version) safe++;
		note(at, 'Saved v' + version);
	}
	function send(shipment: CopyShipment) {
		const { writer, reader, sent, due } = shipment;
		const packet: Packet = { id: engine.allocateId(), kind: 'background' };
		traffic.count(writer + '>' + reader);
		traffic.leg(packet, writer, reader, sent, due);
		engine.schedule(due, { run(at) {
			const ok = store.arrive(shipment, at);
			traffic.end(packet.id, at, !ok);
			if (!ok) return;
			const version = store.read(reader)!;
			const start = commits.get(version);
			if (start !== undefined) lag = Math.max(lag, at - start);
			note(at, 'Replica applied v' + version);
			if (pending.has(version)) {
				const ackAt = at + hop;
				traffic.leg({ id: engine.allocateId(), kind: 'background' }, writer, reader, at, ackAt, true);
				engine.schedule(ackAt, { run(time) {
					if (!cut && !down && lastCut < at && pending.delete(version)) acknowledge(version, time);
				} });
			}
			// A later change may have committed during this transfer.
			tick(at);
		} });
	}
	const store = new Publication(db, copy ? [copy] : [], path, {
		down: id => down && id === db.id, cable: () => !cut && !down, sent: send,
	});
	function tick(at: number, promote = false) {
		const notice = store.tick(at, promote, () => queryCopy);
		if (notice) note(at, notice, 'recovery');
	}
	function edit(at: number) {
		if (cut && path.pause) {
			refused++;
			note(at, 'Save declined before commit', 'impact');
			return;
		}
		const packet: Packet = { id: engine.allocateId(), kind: 'edit' };
		traffic.count(app.id + '>' + store.writer);
		traffic.leg(packet, app.id, store.writer, at, at + hop);
		engine.schedule(at + hop, { run(time) {
			const writer = store.writer;
			if (down && writer === db.id) return;
			const { version } = store.write(writer, time);
			commits.set(version, time);
			note(time, 'Local commit v' + version);
			if (path.synchronous) {
				pending.add(version);
				engine.schedule(time + 500, { run(deadline) {
					if (!pending.delete(version)) return;
					unconfirmed++;
					note(deadline, 'v' + version + ' unconfirmed', 'impact');
				} });
			} else acknowledge(version, time);
			tick(time);
		} });
	}
	function read(at: number, author: boolean) {
		const viaCopy = !!(copy && queryCopy && path.route !== 'primary' && (!author || path.route === 'all'));
		const target = viaCopy ? copy!.id : store.writer;
		const slots = viaCopy ? readPool : pool;
		if (!author) {
			offered++;
			if (viaCopy) throughCopy++;
		}
		const packet: Packet = { id: engine.allocateId(), kind: author ? 'author' : 'read' };
		const arrive = at + 2 * hop;
		traffic.count(client.id + '>' + app.id);
		traffic.count(app.id + '>' + target);
		traffic.leg(packet, client.id, app.id, at, at + hop);
		traffic.leg(packet, app.id, target, at + hop, arrive);
		const grant = slots.reserve(arrive);
		if (!grant || (target === db.id && down)) {
			traffic.end(packet.id, arrive, true);
			if (!author) missing++;
			else note(at, 'Verification missing', 'impact');
			return;
		}
		const end = grant.start + 5;
		slots.commit(grant, end);
		traffic.stay(packet, target, arrive, grant.start, end);
		traffic.countReply(app.id + '>' + target);
		traffic.countReply(client.id + '>' + app.id);
		traffic.leg(packet, app.id, target, end, end + hop, true);
		traffic.leg(packet, client.id, app.id, end + hop, end + 2 * hop, true);
		traffic.end(packet.id, end + 2 * hop, false);
		const expected = store.acknowledged;
		engine.schedule(end, { run(time) {
			const version = store.read(target);
			const onTime = time + 2 * hop - at <= 200;
			if (author) {
				const fresh = version !== undefined && version >= expected && expected > 1;
				if (fresh && onTime) verified++;
				note(time, (viaCopy ? 'Replica' : 'Primary') + ' returned v' + (version ?? '–') +
					(!onTime ? ' (late)' : fresh ? ' (fresh)' : ' (stale)'), fresh && onTime ? 'result' : 'impact');
			} else if (version === undefined) missing++;
			else {
				if (onTime) timely++;
				if (version < expected) stale++;
			}
		} });
	}

	tick(0);
	for (const step of load) engine.apply({ run(at) {
		note(at, step.label, 'traffic');
		switch (step.action) {
			case 'rush':
				for (let i = 0; i < (step.readers ?? 0); i++) engine.schedule(at + i, { run: t => read(t, false) });
				break;
			case 'edit': edit(at); break;
			case 'verify': read(at, true); break;
			case 'disconnect': cut = true; lastCut = at; break;
			case 'restore': cut = false; tick(at); break;
			case 'fail': down = true; failedAt = at; break;
			case 'recover':
				tick(at, true);
				if (store.promoted) restored = at - failedAt;
				break;
		}
	} }, step.at);
	return {
		advanceTo: at => engine.advanceTo(at),
		planned: load.map(step => ({ at: step.at / 1000, label: step.label })),
		events: () => journal.splice(0),
		evidence: () => [{ title: 'Record versions', columns: ['ms', 'Event', 'Original', 'Copy'], rows: history }],
		floor: () => ({
			board, traffic, flow: traffic.flow, replyFlow: traffic.replyFlow,
			queue: node => node.id === db.id ? pool.queued(engine.now) : node.id === copy?.id ? readPool.queued(engine.now) : 0,
			condition: id => down && id === db.id ? 'Offline' : cut && id === copy?.id ? 'Disconnected' : '',
		}),
		metrics: () => ({
			'Public reads within 200 ms (%)': offered ? timely * 100 / offered : 0,
			'Replica reads': throughCopy, 'Stale public reads': stale, 'Missing reads': missing,
			'Late reads': offered - timely - missing, 'Fresh editor checks': verified,
			'Confirmed on two servers': safe, 'Longest confirmation (ms)': latency,
			'Replication lag (ms)': lag, 'Declined before commit': refused, 'Unconfirmed commits': unconfirmed,
			'Writer recovered': Number(restored > 0), 'Recovery time (ms)': restored,
			'Confirmed edits lost': store.lostEdits,
		}),
	};
}
