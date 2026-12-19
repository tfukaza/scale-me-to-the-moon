// The one mutation API for a floor of placeables. Place, move and remove
// buildings, mount modules on platforms and lay cables between ports here;
// callers never edit the entity lists directly.
import type { FloorRecord, Role, WorldPoint } from './defs';
import { buildingDef, isBuildingType, portsMatch, type CableType, type ModuleType } from './catalog';
import { Building, Cable, Platform } from './entities';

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
	/** The building whose footprint would overlap a footprint at `at`. */
	occupied(at: WorldPoint, footprint: { tiles: number; depth?: number }, except?: string) {
		const size = { tiles: footprint.tiles, depth: footprint.depth ?? footprint.tiles };
		for (const b of this.byId.values()) if (b.id !== except && b.overlaps(at, size)) return b;
	}
	/** Returns the new building, or undefined when the spot is taken. */
	place(type: string, at: WorldPoint, options: { id?: string; role?: Role } = {}) {
		if (!isBuildingType(type)) throw new RangeError('Unknown building type ' + type);
		const def = buildingDef(type);
		if (this.occupied(at, def.footprint)) return;
		const id = options.id ?? this.nextId(type);
		if (this.byId.has(id)) throw new RangeError('Duplicate placeable id ' + id);
		const building = def.roof ? new Platform(id, type, at, options.role) : new Building(id, type, at, options.role);
		this.byId.set(id, building);
		return building;
	}
	move(id: string, at: WorldPoint) {
		const building = this.byId.get(id);
		if (!building || this.occupied(at, building.def.footprint, id)) return false;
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
	mount(hostId: string, type: ModuleType, cell: { col: number; row: number; storey?: number },
		direction: 'up' | 'right' | 'down' | 'left' = 'right', id = this.nextId(type)) {
		const host = this.byId.get(hostId);
		return host instanceof Platform ? host.mount(id, type, cell, direction) : undefined;
	}
	/** Lays a cable when an output of `from` matches an input of `to`. */
	connect(fromId: string, toId: string, type: CableType = 'cable', options: { id?: string; reply?: 'block' } = {}) {
		const from = this.byId.get(fromId), to = this.byId.get(toId);
		if (!from || !to || from === to || !portsMatch(from.def, to.def)) return;
		if (this.cableList.some((c) => c.from === from && c.to === to)) return;
		const cable = new Cable(options.id ?? this.nextId(type), type, from, to, options.reply);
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
			const building = floor.place(b.type, { u: b.at.u, v: b.at.v, z: 0 }, { id: b.id, role: b.role });
			if (!building) throw new RangeError('Overlapping building ' + b.id);
			for (const [key, value] of Object.entries(b.settings ?? {})) building.settings.set(key, value);
			for (const m of b.roof ?? []) {
				if (!(building instanceof Platform) || !building.mount(m.id, m.type as ModuleType, m.cell, m.direction))
					throw new RangeError('Cannot mount ' + m.id + ' on ' + b.id);
			}
		}
		for (const c of record.cables) {
			if (!floor.connect(c.from, c.to, c.type as CableType, { id: c.id, reply: c.reply }))
				throw new RangeError('Cannot connect ' + c.id);
		}
		return floor;
	}
	private nextId(type: string) {
		let id: string;
		do id = type + '-' + ++this.serial; while (this.byId.has(id) || this.cableList.some((c) => c.id === id));
		return id;
	}
}
