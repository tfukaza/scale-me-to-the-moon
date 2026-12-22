// A floor of placeables that runs as a live service. Every change goes through the floor first, which checks
// footprints, module cells and port protocols, and then into the running engine at the current moment. The journal
// keeps each change with its moment and every id it made, so an attempt replays exactly from its starting floor.
import { defaultMaxConnections } from '../service/connection-pool';
import { Floor } from '../placeables/floor';
import { Platform, type Cable } from '../placeables/entities';
import { cableLive } from '../placeables/ports';
import type { CableType, ModuleType } from '../placeables/catalog';
import { configured, type CablePorts, type FloorRecord, type Footprint, type PartConfig, type ModuleRecord, type PlaneRecord, type Role } from '../placeables/defs';
import { allowedColumns } from '../resources/statement';
import { fieldNames, tableOf } from '../resources/store-model';
import type { Population, TableDef } from '../resources/statement';
import { boardOf, machineOf, plugPorts, requestDirection } from './floor-board';
import { LiveWorld, type LiveSave, type LiveSetup } from './world';

/** A live attempt's data: the level's setup with its starting floor in place of a board. */
export type LiveFloorSetup = Omit<LiveSetup, 'board'> & {
	readonly start: FloorRecord;
	/** How long a tier the scaler asks for takes to come online, in simulated ms. */
	readonly scaleWarmMs?: number;
	/** The tables the floor's databases hold, each building one of them, and the customers who own their rows. */
	readonly tables?: readonly TableDef[];
	readonly users?: Population;
};

/** One change to a running floor, with every id it names spelled out. */
export type FloorCommand =
	| { readonly kind: 'place'; readonly id: string; readonly type: string; readonly at: PlaneRecord; readonly role?: Role; readonly size?: Footprint }
	| { readonly kind: 'move'; readonly id: string; readonly at: PlaneRecord }
	/** Moves fitted module `id` of platform `host` to another cell, turned to `direction`. Its cables move with it. */
	| { readonly kind: 'move'; readonly id: string; readonly host: string; readonly cell: ModuleRecord['cell']; readonly direction: ModuleRecord['direction'] }
	| { readonly kind: 'remove'; readonly id: string }
	| { readonly kind: 'mount'; readonly id: string; readonly host: string; readonly type: ModuleType;
		readonly cell: ModuleRecord['cell']; readonly direction: ModuleRecord['direction']; readonly config?: PartConfig }
	/**
	 * Sets a fitted module of platform `host` (the statement a Query asks, a Router's rules and length), or with no
	 * `host` the building `id` (what a Cron sends, a Router building's rules). An empty `config` clears it.
	 */
	| { readonly kind: 'configure'; readonly id: string; readonly host?: string; readonly config: PartConfig }
	/** Lifts module `id` off platform `host`, unplugging the cables plugged into it. */
	| { readonly kind: 'unmount'; readonly id: string; readonly host: string }
	/** Lays a cable. On a server platform it plugs into the module `ports` names (see `ports.ts`). */
	| { readonly kind: 'connect'; readonly id: string; readonly from: string; readonly to: string; readonly type?: CableType;
		readonly ports?: CablePorts }
	| { readonly kind: 'disconnect'; readonly id: string }
	| { readonly kind: 'set'; readonly id: string; readonly key: string; readonly value: number };

export interface FloorJournalEntry { readonly at: number; readonly command: FloorCommand }

/**
 * The shape of what a running service saves. Raise it whenever a station or resource changes the shape of the state
 * it keeps between events: a save of another shape is refused, and its level starts over, instead of resuming into
 * state the engine can no longer read. Format 3 adds in-flight connections, PostgreSQL queues and active traffic.
 */
export const saveFormat = 3;

export interface LiveFloorSave {
	readonly format: number;
	readonly floor: FloorRecord;
	readonly journal: FloorJournalEntry[];
	readonly world: LiveSave;
}

const plane = (at: PlaneRecord) => ({ u: at.u, v: at.v, z: 0 });

export class LiveFloor {
	readonly journal: FloorJournalEntry[] = [];

	private constructor(readonly setup: LiveFloorSetup, readonly floor: Floor, readonly world: LiveWorld) {}

	/** Opens a new attempt on the setup's starting floor. */
	static open(setup: LiveFloorSetup) {
		const floor = Floor.fromRecord(setup.start);
		return new LiveFloor(setup, floor, new LiveWorld(LiveFloor.worldSetup(setup, floor)));
	}
	private static worldSetup(setup: LiveFloorSetup, floor: Floor): LiveSetup {
		const { start: _start, scaleWarmMs, tables, users, ...rest } = setup;
		return { ...rest, board: boardOf(floor, { ...(tables ? { tables } : {}), ...(users ? { users } : {}) }, scaleWarmMs) };
	}

	get now() { return this.world.now; }
	advanceTo(until: number) { return this.world.advanceTo(until); }

	/** Places a building. Returns its id, or why it cannot stand there. */
	place(type: string, at: PlaneRecord, options: { role?: Role; size?: Footprint; id?: string } = {}) {
		const id = options.id ?? this.freeId(type);
		return this.run({ kind: 'place', id, type, at, role: options.role, size: options.size }) ?? { id };
	}
	move(id: string, at: PlaneRecord) { return this.run({ kind: 'move', id, at }); }
	remove(id: string) { return this.run({ kind: 'remove', id }); }
	mount(host: string, type: ModuleType, cell: ModuleRecord['cell'], direction: ModuleRecord['direction'] = 'right', config?: PartConfig) {
		const id = host + '/' + cell.col + ',' + cell.row + (cell.storey ? ',' + cell.storey : '');
		return this.run({ kind: 'mount', id, host, type, cell, direction, ...(config ? { config } : {}) }) ?? { id };
	}
	configure(host: string | undefined, id: string, config: PartConfig) { return this.run({ kind: 'configure', id, ...(host === undefined ? {} : { host }), config }); }
	unmount(host: string, id: string) { return this.run({ kind: 'unmount', id, host }); }
	connect(from: string, to: string, type: CableType = 'cable', ports?: CablePorts) {
		const id = this.freeId(type);
		return this.run({ kind: 'connect', id, from, to, type, ...(ports ? { ports } : {}) }) ?? { id };
	}
	disconnect(id: string) { return this.run({ kind: 'disconnect', id }); }
	set(id: string, key: string, value: number) { return this.run({ kind: 'set', id, key, value }); }

	/** Applies a command now. Returns why it cannot be made, or undefined once the floor and the service both have it. */
	run(command: FloorCommand): string | undefined {
		const reason = this.apply(command);
		if (!reason) this.journal.push({ at: this.world.now, command });
		return reason;
	}

	private apply(c: FloorCommand): string | undefined {
		const floor = this.floor, world = this.world;
		const running = (id: string) => world.board.nodes.some(n => n.id === id);
		switch (c.kind) {
			case 'place': {
				if (floor.get(c.id)) return 'That id is taken';
				const building = floor.place(c.type, plane(c.at), { id: c.id, role: c.role, size: c.size });
				if (!building) return 'That spot is taken';
				if (building.def.storeModel) building.settings.set('emptyStore', 1);
				const machine = machineOf(building, this.setup.scaleWarmMs, this.setup.tables);
				const reason = machine && world.edit({ kind: 'install', machine });
				if (reason) floor.remove(c.id);
				return reason;
			}
			case 'move': {
				if (!('host' in c)) return floor.move(c.id, plane(c.at)) ? undefined : 'That spot is taken';
				const host = floor.get(c.host);
				if (!(host instanceof Platform)) return 'No such platform';
				return host.move(c.id, c.cell, c.direction) ? this.sync(host.id) : 'That module cell is taken';
			}
			case 'remove': {
				if (!floor.get(c.id)) return 'No such building';
				if (running(c.id)) {
					const reason = world.edit({ kind: 'remove', id: c.id });
					if (reason) return reason;
				}
				floor.remove(c.id);
				return;
			}
			case 'mount': {
				const host = floor.get(c.host);
				if (!(host instanceof Platform)) return 'No such platform';
				if (!host.mount(c.id, c.type, c.cell, c.direction, c.config)) return 'That module cell is taken';
				return this.sync(host.id);
			}
			case 'unmount': {
				const host = floor.get(c.host);
				if (!(host instanceof Platform)) return 'No such platform';
				const unplugged = floor.unmount(c.host, c.id);
				if (!unplugged) return 'No such module';
				for (const cable of unplugged) this.unplug(cable);
				return this.sync(host.id);
			}
			case 'configure': {
				const host = c.host === undefined ? undefined : floor.get(c.host);
				const part = c.host === undefined ? floor.get(c.id) : host instanceof Platform ? host.modules.find(m => m.id === c.id) : undefined;
				if (!part) return c.host === undefined ? 'No such building' : 'No such module';
				const config = configured(c.config) ? c.config : undefined;
				if (host instanceof Platform) {
					if (!host.reconfigure(c.id, config)) return 'The Router has no free cells to grow into there';
				} else {
					const machine = world.board.nodes.find(n => n.id === c.id);
					const table = machine && tableOf(machine, world.board);
					const next = config?.store, before = part.config?.store;
					if (next && (!table || machine?.kind !== 'primary')) return 'This machine has no editable table.';
					const extra = next?.columns ?? [];
					const catalog = new Set(allowedColumns.map(column => column.name));
					if (table && (new Set(extra).size !== extra.length || extra.some(name => !catalog.has(name) || fieldNames(table).includes(name))))
						return 'Choose a column that is available for this table.';
					for (const field of before?.columns ?? []) {
						if (extra.includes(field)) continue;
						if (world.engine.hasStoredField(c.id, field) || floor.get(c.id)?.settings.get('index:' + field)) return 'That column is in use.';
					}
					const flexible = machine?.storeModel && machine.storeModel !== 'cassandra';
					const fields = table ? new Set([...fieldNames(table), ...extra, ...(flexible ? catalog : [])]) : undefined;
					const key = (value?: string) => value === undefined || fields?.has(value);
					if (next && (![next.partition, next.sort, next.bucket, next.secondary, ...next.required ?? []].every(key)
						|| Object.keys(next.mapping ?? {}).some(field => !key(field)))) return 'Choose fields from this store.';
					const changesKey = before?.partition !== next?.partition || before?.sort !== next?.sort
						|| before?.bucket !== next?.bucket || !!before?.descending !== !!next?.descending;
					if (table && changesKey && (machine?.storeModel === 'cassandra' || machine?.storeModel === 'dynamodb')
						&& world.engine.storePopulated(c.id)) return 'Create an empty store to change the primary key.';
					part.config = config;
				}
				return this.sync(c.host ?? c.id);
			}
			case 'set': {
				const building = floor.get(c.id);
				if (!building) return 'No such building';
				if (c.key === 'poolSize' && (!(building instanceof Platform) || !Number.isInteger(c.value) || c.value < 1 || c.value > defaultMaxConnections))
					return 'Choose a connection pool size from 1 to ' + defaultMaxConnections + '.';
				building.settings.set(c.key, c.value);
				return this.sync(c.id);
			}
			case 'connect': {
				const cable = floor.connect(c.from, c.to, c.type, { id: c.id, ports: c.ports });
				if (typeof cable === 'string') return cable;
				const reason = this.relink([cable]);
				if (reason) floor.disconnect(c.id);
				return reason ?? this.sync(cable.from.id) ?? this.sync(cable.to.id);
			}
			case 'disconnect': {
				const cable = floor.cables().find(x => x.id === c.id);
				if (!cable) return 'No such cable';
				floor.disconnect(c.id);
				this.sync(cable.from.id);
				this.sync(cable.to.id);
				return this.unplug(cable);
			}
		}
	}

	/** Takes a cable that has left the floor out of the service. Another cable between the same two machines takes over
	 * their requests, if it can carry them. */
	private unplug(cable: Cable) {
		const world = this.world;
		if (!world.board.links.some(([, , id]) => id === cable.id)) return;
		world.edit({ kind: 'disconnect', from: cable.from.id, to: cable.to.id });
		return this.relink(this.floor.cables().filter(x => (x.from === cable.from && x.to === cable.to) || (x.from === cable.to && x.to === cable.from)));
	}

	/**
	 * Makes the service carry exactly those of `cables` that can carry requests: their machines exchange requests and,
	 * on a server platform, the cable is plugged into its module (`ports.ts`). Others stand on the floor and carry
	 * nothing. One cable carries a pair of machines' requests; a twin takes over when the carrying one goes dead.
	 */
	private relink(cables: readonly Cable[]) {
		const world = this.world;
		const node = (id: string) => world.board.nodes.find(n => n.id === id);
		const live = (cable: Cable) => {
			const a = node(cable.from.id), b = node(cable.to.id);
			return a && b && cableLive(cable) && requestDirection(a, b) ? [a, b] as const : undefined;
		};
		const linked = (a: string, b: string) => world.board.links.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
		for (const cable of cables) {
			const link = linked(cable.from.id, cable.to.id);
			if (link?.[2] !== cable.id || live(cable)) continue;
			world.edit({ kind: 'disconnect', from: cable.from.id, to: cable.to.id });
			// Another cable between the same two machines may still carry their requests.
			const twin = this.floor.cables().find(x => x !== cable && ((x.from === cable.from && x.to === cable.to) || (x.from === cable.to && x.to === cable.from)) && live(x));
			if (twin) world.edit({ kind: 'connect', from: twin.from.id, to: twin.to.id, id: twin.id });
		}
		for (const cable of cables) {
			const pair = live(cable);
			if (!pair || linked(pair[0].id, pair[1].id)) continue;
			const reason = world.edit({ kind: 'connect', from: pair[0].id, to: pair[1].id, id: cable.id });
			if (reason) return reason;
		}
	}

	/** Puts a building's current state (its modules, its level) into the service. */
	private sync(id: string) {
		const building = this.floor.get(id);
		const machine = building && machineOf(building, this.setup.scaleWarmMs, this.setup.tables);
		if (!machine || !this.world.board.nodes.some(n => n.id === id)) return;
		// A platform's Queries ask the machines their cables reach, and requests come in at the Ethernet their cable plugs into.
		plugPorts(machine, this.floor);
		return this.world.edit({ kind: 'update', machine });
	}

	private freeId(type: string) {
		const taken = (id: string) => !!this.floor.get(id) || this.floor.cables().some(c => c.id === id);
		let n = 1;
		while (taken(type + '-' + n)) n++;
		return type + '-' + n;
	}

	checkpoint(): LiveFloorSave {
		return { format: saveFormat, floor: this.floor.toRecord(), journal: structuredClone(this.journal), world: this.world.checkpoint() };
	}

	/** Continues a saved attempt of `setup`. Throws for a save of another format: it cannot be resumed. */
	static restore(setup: LiveFloorSetup, save: LiveFloorSave) {
		if (save.format !== saveFormat) throw new RangeError('This attempt was saved in format ' + save.format + '; the service resumes format ' + saveFormat + '.');
		const floor = Floor.fromRecord(save.floor);
		const live = new LiveFloor(setup, floor, LiveWorld.restore(LiveFloor.worldSetup(setup, Floor.fromRecord(setup.start)), save.world));
		for (const entry of save.journal) live.journal.push(entry);
		return live;
	}

	/** Replays an attempt of `setup` from its journal up to `until`: the same commands at the same moments. */
	static replay(setup: LiveFloorSetup, journal: readonly FloorJournalEntry[], until: number) {
		const live = LiveFloor.open(setup);
		for (const { at, command } of journal) {
			live.advanceTo(at);
			const reason = live.run(command);
			if (reason) throw new Error('Journal command failed at ' + at + ': ' + reason);
		}
		live.advanceTo(until);
		return live;
	}
}
