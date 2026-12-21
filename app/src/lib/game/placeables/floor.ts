// The one mutation API for a floor of placeables. Place, move and remove
// buildings, mount modules on platforms and lay cables between ports here;
// callers never edit the entity lists directly.
import type { CablePorts, FloorRecord, Footprint, ModuleRecord, PartConfig, Role, WorldPoint } from './defs';
import { buildingDef, isBuildingType, portsMatch, type CableType, type ModuleType } from './catalog';
import { Building, Cable, Platform } from './entities';
import { plug, pluggedInto, portOf } from './ports';

export class Floor {
	private readonly byId = new Map<string, Building>();
	private readonly cableList: Cable[] = [];
	private serial = 0;

	buildings(): readonly Building[] {
		return [...this.byId.values()];
	}
	cables(): readonly Cable[] {
		return this.cableList;
	}
	get(id: string) {
		return this.byId.get(id);
	}
	/** The building whose footprint would overlap a footprint at `at`,
	 * or come closer than `gap` tiles to it. */
	occupied(at: WorldPoint, footprint: Footprint, except?: string, gap = 0) {
		for (const b of this.byId.values()) if (b.id !== except && b.overlaps(at, footprint, gap)) return b;
	}
	/** Returns the new building, or undefined when the spot is taken.
	 * `size` overrides the catalog footprint for this building. */
	place(type: string, at: WorldPoint, options: { id?: string; role?: Role; size?: Footprint } = {}) {
		const building = Floor.building(type, at, options.id ?? this.nextId(type), options);
		return this.add(building) ? building : undefined;
	}
	/** Puts an existing building entity on the floor. False when its
	 * footprint is taken. */
	add(building: Building) {
		if (this.byId.has(building.id)) throw new RangeError('Duplicate placeable id ' + building.id);
		if (this.occupied(building.at, building.footprint())) return false;
		this.byId.set(building.id, building);
		return true;
	}
	/** A building entity that is not on any floor yet, such as an unbuilt
	 * lot. A platform type makes a Platform. */
	static building(type: string, at: WorldPoint, id: string,
		options: { role?: Role; size?: Footprint; grid?: Platform['grid'] } = {}) {
		if (!isBuildingType(type)) throw new RangeError('Unknown building type ' + type);
		return buildingDef(type).deck ? new Platform(id, type, at, options.role, options.size, options.grid)
			: new Building(id, type, at, options.role, options.size);
	}
	move(id: string, at: WorldPoint) {
		const building = this.byId.get(id);
		if (!building || this.occupied(at, building.footprint(), id)) return false;
		building.at = at;
		return true;
	}
	/** Removes a building and every cable that ends on it. */
	remove(id: string) {
		if (!this.byId.delete(id)) return false;
		let write = 0;
		for (const cable of this.cableList)
			if (cable.from.id !== id && cable.to.id !== id) this.cableList[write++] = cable;
		this.cableList.length = write;
		return true;
	}
	mount(hostId: string, type: ModuleType, cell: ModuleRecord['cell'], direction: ModuleRecord['direction'] = 'right',
		id = this.nextId(type), config?: PartConfig) {
		const host = this.byId.get(hostId);
		return host instanceof Platform ? host.mount(id, type, cell, direction, config) : undefined;
	}
	/** Lifts a module off a platform and unplugs the cables plugged into it. Returns the cables it took away, or
	 * undefined when there is no such module. */
	unmount(hostId: string, id: string) {
		const host = this.byId.get(hostId);
		if (!(host instanceof Platform) || !host.modules.some(m => m.id === id)) return;
		const unplugged = pluggedInto(host, id, this.cableList);
		for (const cable of unplugged) this.disconnect(cable.id);
		host.unmount(id);
		return unplugged;
	}
	/**
	 * Lays a cable when an output of `from` matches an input of `to`. On a server platform it plugs into the module
	 * `ports` names, or the platform's Ethernet module or first Query when it names none. Returns why it cannot be laid.
	 */
	connect(fromId: string, toId: string, type: CableType = 'cable', options: { id?: string; reply?: 'block'; ports?: CablePorts } = {}): Cable | string {
		const from = this.byId.get(fromId), to = this.byId.get(toId);
		if (!from || !to || from === to) return 'No such building';
		if (!portsMatch(from.def, to.def)) return 'Those ports do not fit';
		const ports = plug(from, to, options.ports);
		if (typeof ports === 'string') return ports;
		const cable = new Cable(options.id ?? this.nextId(type), type, from, to, options.reply, ports.from || ports.to ? ports : undefined);
		// One cable joins two buildings. A server platform may run one from each Query that asks the same machine.
		const port = portOf(cable, from);
		if (this.cableList.some((c) => c.from === from && c.to === to && portOf(c, from) === port)) return 'Those two are already cabled';
		this.cableList.push(cable);
		return cable;
	}
	disconnect(id: string) {
		const i = this.cableList.findIndex((c) => c.id === id);
		if (i >= 0) this.cableList.splice(i, 1);
		return i >= 0;
	}
	toRecord(): FloorRecord {
		return {
			buildings: this.buildings().map((b) => b.toRecord()),
			cables: this.cableList.map((c) => c.toRecord()),
		};
	}
	/** Rebuilds a floor exactly as recorded. Throws on a record that
	 * breaks the floor's rules (overlap, unknown type, mismatched ports). */
	static fromRecord(record: FloorRecord) {
		const floor = new Floor();
		for (const b of record.buildings) {
			const building = floor.place(b.type, { u: b.at.u, v: b.at.v, z: 0 }, { id: b.id, role: b.role, size: b.size });
			if (!building) throw new RangeError('Overlapping building ' + b.id);
			for (const [key, value] of Object.entries(b.settings ?? {})) building.settings.set(key, value);
			if (b.config) building.config = b.config;
			for (const m of b.modules ?? []) {
				if (!(building instanceof Platform) || !building.mount(m.id, m.type as ModuleType, m.cell, m.direction, m.config))
					throw new RangeError('Cannot mount ' + m.id + ' on ' + b.id);
			}
		}
		for (const c of record.cables) {
			const cable = floor.connect(c.from, c.to, c.type as CableType, { id: c.id, reply: c.reply, ports: c.ports });
			if (typeof cable === 'string') throw new RangeError('Cannot connect ' + c.id + ': ' + cable);
		}
		return floor;
	}
	private nextId(type: string) {
		let id: string;
		do id = type + '-' + ++this.serial; while (this.byId.has(id) || this.cableList.some((c) => c.id === id));
		return id;
	}
}
