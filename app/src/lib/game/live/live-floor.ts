// A floor of placeables that runs as a live service. Every change goes through the floor first, which checks
// footprints, module cells and port protocols, and then into the running engine at the current moment. The journal
// keeps each change with its moment and every id it made, so an attempt replays exactly from its starting floor.
import { Floor } from '../placeables/floor';
import { Platform, type Cable } from '../placeables/entities';
import { cableLive } from '../placeables/ports';
import type { CableType, ModuleType } from '../placeables/catalog';
import { configured, type CableRecord, type FloorRecord, type Footprint, type PartConfig, type ModuleRecord, type PlaneRecord, type Role } from '../placeables/defs';
import type { Population, TableDef } from '../resources/statement';
import { boardOf, machineOf, plugCalls, requestDirection } from './floor-board';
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
	| { readonly kind: 'remove'; readonly id: string }
	| { readonly kind: 'mount'; readonly id: string; readonly host: string; readonly type: ModuleType;
		readonly cell: ModuleRecord['cell']; readonly direction: ModuleRecord['direction']; readonly config?: PartConfig }
	/**
	 * Sets a fitted module of platform `host` (the endpoint a Filter matches, the statement a Call asks), or with no
	 * `host` the building `id` (what a Cron sends). An empty `config` clears it.
	 */
	| { readonly kind: 'configure'; readonly id: string; readonly host?: string; readonly config: PartConfig }
	| { readonly kind: 'unmount'; readonly id: string; readonly host: string }
	| { readonly kind: 'connect'; readonly id: string; readonly from: string; readonly to: string; readonly type?: CableType;
		readonly seats?: CableRecord['seats'] }
	| { readonly kind: 'disconnect'; readonly id: string }
	| { readonly kind: 'set'; readonly id: string; readonly key: string; readonly value: number };

export interface FloorJournalEntry { readonly at: number; readonly command: FloorCommand }

export interface LiveFloorSave {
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
	connect(from: string, to: string, type: CableType = 'cable', seats?: CableRecord['seats']) {
		const id = this.freeId(type);
		return this.run({ kind: 'connect', id, from, to, type, ...(seats ? { seats } : {}) }) ?? { id };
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
				const machine = machineOf(building, this.setup.scaleWarmMs, this.setup.tables);
				const reason = machine && world.edit({ kind: 'install', machine });
				if (reason) floor.remove(c.id);
				return reason;
			}
			case 'move':
				return floor.move(c.id, plane(c.at)) ? undefined : 'That spot is taken';
			case 'remove': {
				if (!floor.get(c.id)) return 'No such building';
				if (running(c.id)) {
					const reason = world.edit({ kind: 'remove', id: c.id });
					if (reason) return reason;
				}
				floor.remove(c.id);
				return;
			}
			case 'mount':
			case 'unmount': {
				const host = floor.get(c.host);
				if (!(host instanceof Platform)) return 'No such platform';
				if (c.kind === 'mount' ? !host.mount(c.id, c.type, c.cell, c.direction, c.config) : !host.unmount(c.id))
					return c.kind === 'mount' ? 'That module cell is taken' : 'No such module';
				// Fitting or lifting an In or a Call plugs in or unplugs the cables on its connector.
				return this.sync(host.id) ?? this.relink(floor.cables().filter(x => x.from === host || x.to === host));
			}
			case 'configure': {
				const host = c.host === undefined ? undefined : floor.get(c.host);
				const part = c.host === undefined ? floor.get(c.id) : host instanceof Platform ? host.modules.find(m => m.id === c.id) : undefined;
				if (!part) return c.host === undefined ? 'No such building' : 'No such module';
				part.config = configured(c.config) ? c.config : undefined;
				return this.sync(c.host ?? c.id);
			}
			case 'set': {
				const building = floor.get(c.id);
				if (!building) return 'No such building';
				building.settings.set(c.key, c.value);
				return this.sync(c.id);
			}
			case 'connect': {
				const cable = floor.connect(c.from, c.to, c.type, { id: c.id, seats: c.seats });
				if (!cable) return 'Those ports do not fit';
				const reason = this.relink([cable]);
				if (reason) floor.disconnect(c.id);
				return reason ?? this.sync(cable.from.id);
			}
			case 'disconnect': {
				const cable = floor.cables().find(x => x.id === c.id);
				if (!cable) return 'No such cable';
				floor.disconnect(c.id);
				this.sync(cable.from.id);
				const carried = world.board.links.some(([, , id]) => id === c.id);
				if (!carried) return;
				world.edit({ kind: 'disconnect', from: cable.from.id, to: cable.to.id });
				// Another cable between the same two machines takes over their requests, if it can carry them.
				return this.relink(floor.cables().filter(x => (x.from === cable.from && x.to === cable.to) || (x.from === cable.to && x.to === cable.from)));
			}
		}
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
		// A platform's Calls ask the machines their cables reach, whatever else about it changed.
		plugCalls(machine, this.floor);
		return this.world.edit({ kind: 'update', machine });
	}

	private freeId(type: string) {
		const taken = (id: string) => !!this.floor.get(id) || this.floor.cables().some(c => c.id === id);
		let n = 1;
		while (taken(type + '-' + n)) n++;
		return type + '-' + n;
	}

	checkpoint(): LiveFloorSave {
		return { floor: this.floor.toRecord(), journal: structuredClone(this.journal), world: this.world.checkpoint() };
	}

	/** Continues a saved attempt of `setup`. */
	static restore(setup: LiveFloorSetup, save: LiveFloorSave) {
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
