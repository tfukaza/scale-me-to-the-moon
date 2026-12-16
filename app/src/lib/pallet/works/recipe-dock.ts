import type { PackingSlip } from '../../game/resources/packing-slip';
import type { Assembly } from '../../game/resources/recipe-store';

/** Compare the two sockets in order. A revision number cannot fill an
 * unrelated key, even if their printed numbers happen to be the same. */
export class RecipeDock {
	readonly models: number[];
	private readonly rejected = new Set<number>();

	constructor(wells: number) {
		this.models = Array(wells).fill(-1);
	}

	rejections() {
		return this.rejected.size ? [...this.rejected] : undefined;
	}

	receive<K extends string>(well: number, wanted: Assembly<K>, item: Assembly<K> | undefined, model: number) {
		const bays: PackingSlip['bays'][number][] = [];
		const extras: number[] = [];
		let matched = 0;
		let issue: string | undefined;
		let missing = false;
		function inspect(plan?: Assembly<K>, actual?: Assembly<K>) {
			const same = !!plan && plan.kind === actual?.kind && plan.id === actual.id;
			const fits = same && plan.revision === actual.revision;
			if (plan) {
				bays.push(
					{ id: plan.id, via: same ? 'primary' : 'missing' },
					{ id: plan.revision, via: fits ? 'primary' : 'missing' },
				);
				matched += Number(same) + Number(fits);
				if (!actual) {
					if (!missing) issue = 'Missing ' + plan.kind;
					missing = true;
				} else if (!same) issue ??= 'Wrong ' + plan.kind;
				else if (!fits) issue ??= plan.kind + ' v' + actual.revision + ' · need v' + plan.revision;
			}
			if (actual && !same) {
				extras.push(actual.id, actual.revision);
				issue ??= 'Extra ' + actual.kind;
			}
			if (plan?.parts || actual?.parts) {
				inspect(plan?.parts?.[0], actual?.parts?.[0]);
				inspect(plan?.parts?.[1], actual?.parts?.[1]);
			}
		}
		inspect(wanted, item);
		const slip: PackingSlip = { bays, extras, matched, complete: !issue, late: false, lateByMs: undefined };
		this.models[well] = missing ? -1 : model;
		if (issue) this.rejected.add(well);
		else this.rejected.delete(well);
		return {
			slip,
			issue,
			models: [...this.models],
			rejected: this.rejections(),
		};
	}
}
