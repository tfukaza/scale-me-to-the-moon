import type { AssemblyCatalog, ContractError, Part } from '../../game/resources/assembly';
import { WorkLanes } from '../../game/resources/lanes';
import { RowStore, type Row } from '../../game/resources/rows';

interface Replacement {
	readonly address: string;
	readonly kind: string;
	readonly previous: Part;
	readonly payload: unknown;
}

function encode(address: string, revision: number, parts: Readonly<Record<string, Part>>) {
	const row: Row = { address, revision };
	for (const [slot, part] of Object.entries(parts)) row['slot.' + slot] = JSON.stringify(part);
	return row;
}

/** One whole-record replacement followed by an independent lookup. The
 * finite study counts disk work on one lane, without estimating latency. */
export function replaceAssembly(
	catalog: AssemblyCatalog,
	order: Replacement,
	accepts: string,
	columns: ReadonlySet<string>,
) {
	const { address, previous, kind } = order;
	if (!('slots' in previous) || !catalog.disassemble(kind, previous).ok)
		throw new Error('A saved revision must fit its declared contract.');
	const store = RowStore.keyed<Row>('address', undefined, 1);
	store.seed(encode(address, 1, previous.slots));

	const incoming = catalog.disassemble(kind, order.payload);
	const result = incoming.ok && accepts !== kind ? catalog.disassemble(accepts, order.payload) : incoming;
	let error: ContractError | undefined;
	let stage: 'input' | 'route' | 'storage' | undefined;
	let writes = 0, writeWork = 0;
	const outputs = result.ok ? result.outputs : [];
	if (!result.ok) {
		error = result.error;
		stage = incoming.ok ? 'route' : 'input';
	} else {
		const fields: Record<string, Part> = Object.create(null);
		for (const socket of outputs) {
			if (!socket.part) continue;
			if (!columns.has(socket.name)) {
				error = { path: kind + '.' + socket.name, expected: 'column', received: 'unwired' };
				stage = 'storage';
				break;
			}
			fields[socket.name] = socket.part;
		}
		if (!error) {
			const lane = new WorkLanes(['table']);
			store.write(encode(address, 2, fields), false, (p, work, commit) => {
				writeWork += work;
				lane.enqueue(p, work, false, commit);
			}, () => writes++, () => {});
			lane.step(writeWork);
		}
	}

	const [stored] = store.read({ field: 'address', value: address, limit: 1, order: [] }).found;
	const parts: Record<string, Part> = Object.create(null);
	for (const [field, value] of Object.entries(stored)) {
		if (field.startsWith('slot.')) parts[field.slice(5)] = JSON.parse(String(value));
	}
	const rebuilt = catalog.assemble(kind, parts);
	if (!rebuilt.ok) throw new Error('Invalid stored record at ' + rebuilt.error.path);
	return { stage, error, outputs, writes, writeWork, revision: stored.revision, rebuilt: rebuilt.part };
}
