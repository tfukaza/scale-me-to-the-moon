<script lang="ts">
	import type { RoutingRule, PacketMeta, HttpMethod } from '$lib/game/types';
	import { RULE_COLOR_PRESETS } from '$lib/game/types';
	import { X } from 'lucide-svelte';

	interface Props {
		rule: RoutingRule;
		reachableTargets: { ip: string; label: string }[];
		onchange: (rule: RoutingRule) => void;
		ondelete: () => void;
	}

	let { rule, reachableTargets, onchange, ondelete }: Props = $props();

	const methodOptions: { value: string; label: string }[] = [
		{ value: '', label: 'Any' },
		{ value: 'GET', label: 'GET' },
		{ value: 'POST', label: 'POST' },
	];

	const purposeMatchOptions: { value: string; label: string }[] = [
		{ value: '', label: 'Any' },
		{ value: 'request', label: 'request' },
		{ value: 'query_response', label: 'query_response' },
		{ value: 'write_ack', label: 'write_ack' },
	];

	const purposeActionOptions: { value: string; label: string }[] = [
		{ value: 'query', label: 'query' },
		{ value: 'write', label: 'write' },
		{ value: 'response', label: 'response' },
	];

	function updateMatch(field: string, value: string) {
		const updated = { ...rule, match: { ...rule.match, [field]: value || undefined } };
		onchange(updated);
	}

	function updateAction(field: string, value: string | undefined) {
		const updated = { ...rule, action: { ...rule.action, [field]: value } };
		onchange(updated);
	}
</script>

<div class="rule-row">
	<div class="rule-line">
		<span class="rule-keyword">IF</span>
		<select
			class="rule-select method"
			value={rule.match.httpMethod ?? ''}
			onchange={(e) => updateMatch('httpMethod', (e.target as HTMLSelectElement).value)}
		>
			{#each methodOptions as opt}
				<option value={opt.value}>{opt.label}</option>
			{/each}
		</select>
		<input
			class="rule-input"
			type="text"
			placeholder="/endpoint"
			value={rule.match.endpoint ?? ''}
			oninput={(e) => updateMatch('endpoint', (e.target as HTMLInputElement).value)}
		/>
		<select
			class="rule-select purpose"
			value={rule.match.purpose ?? ''}
			onchange={(e) => updateMatch('purpose', (e.target as HTMLSelectElement).value)}
		>
			{#each purposeMatchOptions as opt}
				<option value={opt.value}>{opt.label}</option>
			{/each}
		</select>
	</div>
	<div class="rule-line">
		<span class="rule-keyword">THEN</span>
		<select
			class="rule-select action-purpose"
			value={rule.action.purpose}
			onchange={(e) => updateAction('purpose', (e.target as HTMLSelectElement).value)}
		>
			{#each purposeActionOptions as opt}
				<option value={opt.value}>{opt.label}</option>
			{/each}
		</select>
		<span class="rule-arrow">→</span>
		<select
			class="rule-select target"
			value={rule.action.targetIp}
			onchange={(e) => updateAction('targetIp', (e.target as HTMLSelectElement).value)}
		>
			{#each reachableTargets as t}
				<option value={t.ip}>{t.label}</option>
			{/each}
		</select>
		<span class="color-dot" style="background: {rule.action.color || '#1b2332'};"></span>
		<select
			class="rule-select color"
			value={rule.action.color ?? ''}
			onchange={(e) => updateAction('color', (e.target as HTMLSelectElement).value || undefined)}
		>
			{#each RULE_COLOR_PRESETS as c}
				<option value={c.value}>{c.label}</option>
			{/each}
		</select>
		<button class="rule-delete" onclick={ondelete}>
			<X size={12} />
		</button>
	</div>
</div>

<style>
	.rule-row {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 8px;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
	}

	.rule-line {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.rule-keyword {
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--text-dim);
		width: 32px;
		flex-shrink: 0;
	}

	.rule-select, .rule-input {
		font-family: var(--font-mono);
		font-size: 11px;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		padding: 3px 6px;
		color: var(--text-primary);
		outline: none;
	}

	.rule-select:focus, .rule-input:focus {
		border-color: var(--primary);
	}

	.rule-select.method { width: 56px; }
	.rule-select.purpose { flex: 1; min-width: 0; }
	.rule-select.action-purpose { width: 80px; }
	.rule-select.target { flex: 1; min-width: 0; }
	.rule-select.color { width: 64px; }

	.color-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		flex-shrink: 0;
	}
	.rule-input { flex: 1; min-width: 0; }

	.rule-arrow {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
	}

	.rule-delete {
		background: none;
		border: none;
		padding: 2px;
		cursor: pointer;
		color: var(--text-dim);
		border-radius: var(--radius-sm);
		display: flex;
		align-items: center;
	}

	.rule-delete:hover { color: var(--red); }
</style>
