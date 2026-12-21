<script lang="ts">
	import { ops, type Condition, type Op } from '$lib/game/resources/statement';
	import type { Value } from '$lib/game/resources/rows';

	/**
	 * A list of conditions to edit, one row each: the field it tests, how it compares, and what with. What it compares
	 * with is one box: a value the player types or picks, or one of the request's own fields, written `:field`.
	 * A Query's WHERE and a Router's outlets both edit theirs here.
	 */
	let { conditions, fields, sources, onchange, label = 'Conditions', values, empty }: {
		conditions: readonly Condition[];
		/** The fields a condition can test. */
		fields: readonly string[];
		/** The request's own fields a condition can compare with, by name. */
		sources: readonly string[];
		onchange: (next: Condition[]) => void;
		label?: string;
		/** The values worth offering for a field, such as the endpoints a level's requests name. */
		values?: (field: string) => readonly string[];
		/** What the list reads when it has no conditions. */
		empty?: string;
	} = $props();
	const listId = $props.id();

	/** What the player typed, as the value it means: a number, true or false, or else the text. */
	function parse(text: string): Value {
		const trimmed = text.trim();
		if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
		if (trimmed === 'true' || trimmed === 'false') return trimmed === 'true';
		return trimmed;
	}

	function change(i: number, next: Condition) {
		onchange(conditions.map((c, j) => (j === i ? next : c)));
	}
	/** What the box holds, as a condition: `:field` names one of the request's own fields, anything else is a value. */
	function compare(i: number, text: string) {
		const { field, op } = conditions[i], from = text.trim().slice(1);
		change(i, text.trim().startsWith(':') && sources.includes(from) ? { field, op, from } : { field, op, value: parse(text) });
	}
	/** A new condition tests the first field: against the first value offered for it, else a field of the request, else a value to type. */
	function add() {
		const field = fields[0] ?? '', offered = values?.(field)[0];
		onchange([...conditions, offered !== undefined ? { field, op: '=', value: offered } : sources.length ? { field, op: '=', from: sources[0] } : { field, op: '=', value: '' }]);
	}
	const isOp = (text: string): text is Op => (ops as readonly string[]).includes(text);
</script>

<div class="conditions" role="group" aria-label={label}>
	{#each conditions as condition, i (i)}
		<div class="condition" data-ui={'condition.' + i}>
			<select aria-label="Field" value={condition.field} onchange={e => change(i, { ...condition, field: e.currentTarget.value })}>
				{#each fields as field (field)}<option value={field}>{field}</option>{/each}
			</select>
			<select aria-label="Operator" value={condition.op} onchange={e => { const op = e.currentTarget.value; if (isOp(op)) change(i, { ...condition, op }); }}>
				{#each ops as op (op)}<option value={op}>{op}</option>{/each}
			</select>
			<input aria-label="Compare with" placeholder={sources.length ? 'value or :field' : 'value'} list={listId + '-' + i}
				value={'from' in condition ? ':' + condition.from : String(condition.value)} onchange={e => compare(i, e.currentTarget.value)} />
			<datalist id={listId + '-' + i}>
				{#each values?.(condition.field) ?? [] as value (value)}<option {value}></option>{/each}
				{#each sources as source (source)}<option value={':' + source} label={"the request's " + source}></option>{/each}
			</datalist>
			<button type="button" class="drop" aria-label="Remove condition" onclick={() => onchange(conditions.filter((_, j) => j !== i))}>×</button>
		</div>
	{/each}
	<div class="foot">
		{#if empty && !conditions.length}<span class="empty">{empty}</span>{/if}
		<button type="button" class="add" data-ui="condition.add" disabled={!fields.length} onclick={add}>+ Condition</button>
	</div>
</div>

<style>
	.conditions { display: grid; gap: var(--ui-gap, 4px); }
	.condition { display: grid; grid-template-columns: minmax(0, 5fr) 3.4em minmax(0, 7fr) 24px; gap: 3px; align-items: center; }
	select, input { box-sizing: border-box; width: 100%; min-width: 0; height: 26px; font: 12px 'Space Mono', monospace; }
	input { padding: 1px 4px; }
	button { min-width: 0; height: 26px; padding: 2px 6px; font: 12px 'Space Mono', monospace; }
	.drop { padding: 0; font-weight: bold; }
	.foot { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
	.empty { padding: 4px 6px; font: 12px 'Space Mono', monospace; background: var(--lunar-inset); box-shadow: inset 1px 1px #808080, inset -1px -1px #fff; }
</style>
