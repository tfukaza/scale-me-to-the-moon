<script lang="ts">
	import { ops, type Condition, type Op } from '$lib/game/resources/statement';
	import type { Value } from '$lib/game/resources/rows';

	/**
	 * A list of conditions to edit, one row each: the field it tests, how it compares, and what with: a value the
	 * player types, or one of the request's own fields. A Query's WHERE and a Router's rules both edit theirs here.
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
	function compare(i: number, kind: string) {
		const { field, op } = conditions[i];
		change(i, kind === 'field' ? { field, op, from: sources[0] ?? field } : { field, op, value: '' });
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
			<select aria-label="Compare with" value={'from' in condition ? 'field' : 'value'} onchange={e => compare(i, e.currentTarget.value)}>
				<option value="value">Value</option>
				{#if sources.length}<option value="field">Field</option>{/if}
			</select>
			{#if 'from' in condition}
				<select aria-label="Request field" value={condition.from} onchange={e => change(i, { field: condition.field, op: condition.op, from: e.currentTarget.value })}>
					{#each sources as source (source)}<option value={source}>:{source}</option>{/each}
				</select>
			{:else}
				<input aria-label="Value" placeholder="Enter value" value={String(condition.value)} list={listId + '-' + i}
					onchange={e => change(i, { field: condition.field, op: condition.op, value: parse(e.currentTarget.value) })} />
				<datalist id={listId + '-' + i}>{#each values?.(condition.field) ?? [] as value (value)}<option {value}></option>{/each}</datalist>
			{/if}
			<button type="button" class="drop" aria-label="Remove condition" onclick={() => onchange(conditions.filter((_, j) => j !== i))}>×</button>
		</div>
	{/each}
	<div class="foot">
		{#if empty && !conditions.length}<span class="empty">{empty}</span>{/if}
		<button type="button" class="add" data-ui="condition.add" disabled={!fields.length} onclick={add}>+ Add condition</button>
	</div>
</div>

<style>
	.conditions { display: grid; gap: var(--ui-gap, 4px); }
	.condition { display: grid; grid-template-columns: minmax(0, 1.2fr) 3.2em minmax(0, 1fr) minmax(0, 1.2fr) 1.6em; gap: 3px; align-items: center; }
	select, input { min-width: 0; font: 11px 'Space Mono', monospace; }
	input { padding: 1px 3px; }
	button { min-width: 0; padding: 2px 4px; font: 11px 'Space Mono', monospace; }
	.drop { padding: 0; }
	.foot { display: flex; align-items: center; gap: 6px; }
	.empty { padding: 1px 6px; font: 11px 'Space Mono', monospace; background: var(--lunar-inset); box-shadow: inset 1px 1px #0a0a0a; }
</style>
