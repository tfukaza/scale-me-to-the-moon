<script lang="ts">
	import {
		clockwise, coupling, exitFor, isSplitter, returnTile, swapExits, toggleLift, perimeter, tileOwners, wall,
		type Block, type Direction, type Grid,
	} from '../../game/resources/module-grid';
	import { collectionRecipes, resultLabels, resultNames, type CollectionRecipe, type ResultLabel } from '../../game/resources/collection-assembly';
	import { bindingNames, bindings, canLimitRead, canReplyEmpty, canRouteRefusal, canSetWriteAck, canSplitRoof, rowSide, type Binding } from './application-roof';
	import type { RoofSize } from '../../game/resources/node-program';
	import type { RowBinding } from '../../game/resources/row-binding';
	import type { AppRoute } from './app-program';
	import type { LinkedSchema } from './linked-tables';
	import LinkedLookup from './LinkedLookup.svelte';
	import CallRouting from './CallRouting.svelte';
	import { servesPosts, type Operation } from './operations';
	import PixelIcon from '../PixelIcon.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';

	let { grid, index, current, route, size, viewTurn, schema, sqlLeads, outlet = $bindable(), install, waitingForLane = 0 }: {
		grid: Grid;
		index: number;
		outlet?: 'found' | 'miss';
		current: Operation;
		route: AppRoute;
		size: RoofSize;
		viewTurn: Direction;
		schema?: LinkedSchema;
		sqlLeads: { writer: readonly { id: string; dataset?: string }[]; reader: readonly { id: string; dataset?: string }[];
			inbox: readonly string[] };
		install: (grid: Grid) => void;
		waitingForLane?: number;
	} = $props();
	const arrows = ['↘', '↙', '↖', '↗'];
	const recipeOptions = Object.keys(collectionRecipes) as CollectionRecipe[];
	const tools = { in: 'Intake', turn: 'Belt', query: 'Query Builder', read: 'Call', filter: 'Filter', reply: 'Reply', empty: 'Empty reply', pack: 'Pack',
		splitter: 'Splitter', merge: 'Merge' };
	const owners = $derived(tileOwners(grid, size.width)!);
	const socket = $derived(owners[index]);
	const block = $derived(grid[socket]);
	const wellName = $derived.by(() => {
		if (block?.kind !== 'read' || socket === index) return;
		const hit = returnTile(socket, block.direction, exitFor(block, true), size.width) === index;
		const miss = returnTile(socket, block.direction, exitFor(block, false), size.width) === index;
		return hit && miss ? 'Hit + Miss' : hit ? 'Hit' : miss ? 'Miss' : 'Spare';
	});
	const splitter = $derived(isSplitter(block));
	const leads = $derived(block?.source === 'writer' || block?.source === 'headline-primary' ? sqlLeads.writer : sqlLeads.reader);
	const edge = $derived(wall(socket, size.width, grid.length));
	const allowed = $derived(bindings(current, route).filter(binding =>
		current !== 'linked-write' || binding !== 'related-table' || !!schema?.related.storable));
	const side = $derived(rowSide(allowed.find(binding => binding === block?.source)));
	const table = $derived(schema && side ? schema[side] : undefined);
	const lookup = $derived(block?.lookup);
	const rowFields = $derived(schema ? [...new Set([schema.reference, ...schema.root.columns, ...schema.related.columns])] : []);
	const canBuildQuery = $derived(current === 'linked-read' && !!schema || !!route.personalFeed);
	const canAssemble = $derived(servesPosts(current));
	const assembly = $derived(block?.kind === 'pack' ? block.assembly : undefined);
	const recipe = $derived(assembly && collectionRecipes[assembly.recipe]);
	const labeledResults = $derived.by(() => grid.flatMap((cell, i) => {
		if (!cell?.resultLabel || i === socket) return [];
		if (cell.kind === 'pack' && cell.assembly)
			return [{ label: cell.resultLabel, name: 'Assembler #' + (i + 1) }];
		if (cell.kind !== 'read') return [];
		const source = allowed.find(binding => binding === cell.source);
		return [{ label: cell.resultLabel, name: source ? sourceName(source) : 'Call #' + (i + 1) }];
	}));
	const querySide = $derived.by(() => {
		if (block?.kind !== 'query') return;
		let at = socket;
		for (let path = 0; path < grid.length; path++) {
			const next = coupling(grid, size.width, at, grid[at]!.direction);
			if (typeof next !== 'number') return;
			const fitting = grid[next];
			if (fitting?.kind === 'read') return rowSide(fitting.source);
			if (fitting?.kind !== 'turn') return;
			at = next;
		}
	});
	const queryTable = $derived(querySide && schema ? schema[querySide] : undefined);
	const queryColumns = $derived(queryTable?.columns ?? rowFields);
	let warning = $state('');
	const rim = $derived(perimeter(socket, size.width, grid.length));
	function inward(i: number): Direction {
		if (i % size.width === 0) return 0;
		if (i % size.width === size.width - 1) return 2;
		return i < size.width ? 1 : 3;
	}
	function put(next: Block | null) {
		const fitted = grid.slice();
		if (next?.kind === 'in') {
			const old = fitted.findIndex(cell => cell?.kind === 'in');
			if (old >= 0) fitted[old] = null;
		}
		fitted[socket] = next;
		if (!tileOwners(fitted, size.width)) {
			warning = 'Clear two sockets clockwise along this rim for the return lifts.';
			return;
		}
		warning = '';
		install(fitted);
	}
	function sourceName(source: Binding) {
		const side = rowSide(source);
		if (side && schema) return schema[side].title;
		if (route.personalFeed && source === 'chat') return 'Subscriber inbox';
		if (servesPosts(current) && source === 'writer') return 'Posts primary';
		if (servesPosts(current) && source === 'reader') return 'Posts replica';
		return bindingNames[source];
	}

	function rotate() {
		if (!block) return;
		const direction = clockwise[block.direction];
		put(block.kind === 'filter' || isSplitter(block) ? { ...block, direction,
			found: clockwise[exitFor(block, true)], miss: clockwise[exitFor(block, false)] } : { ...block, direction });
	}
	function swap() {
		if (!block) return;
		put({ ...block, ...swapExits(block) });
	}
	function putQuery(direction: Direction = 0) {
		const lookup: RowBinding | undefined = schema && current === 'linked-read'
			? { field: schema.root.primary, from: 'ticket', key: schema.ticketFields[0] } : undefined;
		put({ kind: 'query', direction, lookup });
	}
	function fitAssembly(id?: NonNullable<Block['assembly']>['recipe']) {
		put({ kind: 'pack', direction: block?.direction ?? 0, resultLabel: id ? block?.resultLabel : undefined,
			assembly: id ? { recipe: id, inputs: assembly?.inputs ?? {} } : undefined });
	}
	function resultName(label: ResultLabel) {
		const fittings = labeledResults.filter(result => result.label === label);
		return fittings.length === 1 ? label + ' · ' + fittings[0].name
			: fittings.length > 1 ? label + ' · ' + fittings.length + ' fittings' : label + ' · No fitted output';
	}
</script>

{#snippet stamp()}
	{#if block}
		<label>Output label
			<select class="game-field" aria-label="Output label" value={block.resultLabel ?? ''} onchange={event =>
				put({ ...block!, resultLabel: resultLabels.find(label => label === event.currentTarget.value) })}>
				<option value="">Unlabeled</option>
				{#each resultLabels as label}<option value={label}>{label}</option>{/each}
			</select>
		</label>
	{/if}
{/snippet}

<div class="tools">
	{#if block?.kind === 'read'}
		{#snippet routing()}
			<CallRouting {block} {socket} width={size.width} {viewTurn} {swap}
				split={() => put({ ...block!, ...toggleLift(block!) })}
				setRefusal={canRouteRefusal(current) ? enabled => put({ ...block!, refusalOnMiss: enabled }) : undefined} />
		{/snippet}
		{#if wellName}
			<b>{wellName} return #{index + 1}</b>
			{@render routing()}
		{:else}
		<div class="module-title">
			<b><PixelIcon name="Database" />Send #{socket + 1}</b>
			<HelpTip text="Remove Call" hold>
				{#snippet target(id)}
					<button class="game-key remove-call" aria-label="Remove Call" aria-describedby={id} onclick={() => put(null)}>
						<PixelIcon name="Trash2" />
					</button>
				{/snippet}
			</HelpTip>
		</div>
		{#snippet target(tip: string | undefined)}
			<label>
				{#if !table}<span>Call destination</span>{/if}
				<select class="game-field" aria-label={table ? 'Table' : undefined} aria-describedby={tip} value={block?.source} onchange={event => {
					const source = allowed.find(binding => binding === event.currentTarget.value);
					if (source && source !== block?.source) put({ ...block!, source, lookup: undefined, target: undefined, copyRelated: undefined });
				}}>
					{#if !allowed.some(source => source === block?.source)}
						<option value={block?.source} disabled>{block?.source || 'Choose destination'}</option>
					{/if}
					{#each allowed as source}<option value={source}>{sourceName(source)}</option>{/each}
				</select>
			</label>
		{/snippet}
		{#if schema && table && lookup}
			<LinkedLookup {lookup} reference={schema.reference} {rowFields} ticketFields={schema.ticketFields}
				columns={table.columns} destination={target} batchable={side === 'related' && !!schema.pageOrder}
				update={binding => put({ ...block!, lookup: binding })} />
		{:else if allowed.length}
			{@render target(undefined)}
		{/if}
		{#if canAssemble}{@render stamp()}{/if}
		<details>
			<summary>Return lifts</summary>
			{@render routing()}
		</details>
		{#if canSetWriteAck(current, block.source)}
			<button class="game-key" title="Choose when this Call can return a receipt. The primary may already have committed if the replica cannot confirm."
				onclick={() => put({ ...block!, writeAck: block?.writeAck === 'local' ? 'replica' : block?.writeAck === 'replica' ? undefined : 'local' })}>
				Receipt · {block.writeAck === 'replica' ? 'Wait for replica' : block.writeAck === 'local' ? 'Primary only' : 'SQL default'}
			</button>
		{/if}
		{#if current === 'linked-write' && side === 'root' && schema?.embedded}
			<button class="game-key" aria-pressed={!!block.copyRelated}
				title="Copy the submitted component into this row or store its key for a later lookup."
				onclick={() => put({ ...block!, copyRelated: block?.copyRelated ? undefined : true })}>
				{block.copyRelated ? 'Copy submitted component' : 'Keep component reference'}
			</button>
		{/if}
		{#if canLimitRead(current, block.source)}
			<details>
				<summary><span>SQL options</span><span>{block.waitForReadMs ? block.waitForReadMs + ' ms deadline' : ''}</span></summary>
				{#if leads.length > 1 || block.target}
					<label>SQL lead
						<select class="game-field" value={block.target ?? ''} onchange={event => put({ ...block!, target: event.currentTarget.value || undefined })}>
							<option value="">Automatic</option>
							{#if block.target && !leads.some(lead => lead.id === block?.target)}
								<option value={block.target}>{block.target} · no cable</option>
							{/if}
							{#each leads as lead}<option value={lead.id}>{lead.id}{lead.dataset ? ' · ' + lead.dataset : ''}</option>{/each}
						</select>
					</label>
				{/if}
				<label title="A timer expiry sends the request through Miss. Leave blank to wait for the reply.">Read deadline (ms)
					<input type="number" min="1" max="1000" step="1" placeholder="Wait" value={block.waitForReadMs ?? ''}
						onchange={event => {
							const field = event.currentTarget;
							if (!field.checkValidity()) {
								field.value = String(block?.waitForReadMs ?? '');
								return;
							}
							put({ ...block!, waitForReadMs: field.value ? field.valueAsNumber : undefined });
						}} />
				</label>
			</details>
		{/if}
		{#if route.personalFeed && block.source === 'chat'}
			<label>Inbox lead
				<select class="game-field" value={block.target ?? ''} onchange={event =>
					put({ ...block!, target: event.currentTarget.value || undefined })}>
					<option value="">Any connected inbox</option>
					{#if block.target && !sqlLeads.inbox.includes(block.target)}
						<option value={block.target}>{block.target} · no cable</option>
					{/if}
					{#each sqlLeads.inbox as inbox}<option value={inbox}>{inbox}</option>{/each}
				</select>
			</label>
		{:else if route.personalFeed && block.audienceAbove !== undefined && (block.source === 'writer' || block.source === 'reader')}
			<label>Read authors above
				<input type="number" min="0" step="1" value={block.audienceAbove ?? 0}
					title="Only followed authors with more subscribers than this number are queried."
					onchange={event => {
						const field = event.currentTarget;
						if (field.checkValidity()) put({ ...block!, audienceAbove: field.value ? field.valueAsNumber : undefined });
						else field.value = String(block?.audienceAbove ?? 0);
					}} /> followers
			</label>
		{/if}
		{/if}
	{:else if block?.kind === 'query'}
		<b>Query Builder #{socket + 1}</b>
		{#if current === 'linked-read' && schema && lookup}
			<LinkedLookup {lookup} reference={schema.reference} {rowFields} ticketFields={schema.ticketFields}
				columns={queryColumns} batchable={querySide !== 'root' && !!schema.pageOrder}
				update={binding => put({ ...block!, lookup: binding })} />
		{:else if route.personalFeed}
			<label>Read authors above
				<input type="number" min="0" step="1" value={block.audienceAbove ?? 0}
					title="Only followed authors with more subscribers than this number are queried."
					onchange={event => {
						const field = event.currentTarget;
						if (field.checkValidity()) put({ ...block!, audienceAbove: field.valueAsNumber || 0 });
						else field.value = String(block?.audienceAbove ?? 0);
					}} /> followers
			</label>
		{/if}
		<button class="game-key" onclick={rotate}>Rotate {arrows[block.direction]}</button>
	{:else}
		<b>Socket {socket + 1} · {assembly ? 'Assembler' : splitter ? 'Splitter' : block ? tools[block.kind] : 'Open'}</b>
		{#if block && block.kind !== 'reply' && block.kind !== 'empty'}
			<button class="game-key" onclick={rotate}>Rotate {arrows[block.direction]}</button>
		{/if}
		{#if block && (block.kind === 'filter' || splitter)}
			{#each ['found', 'miss'] as key}
				{@const port = key === 'found' ? 'found' : 'miss'}
				<button class="game-key" aria-pressed={outlet === port}
					onclick={() => outlet = outlet === port ? undefined : port}>
					{splitter ? (port === 'found' ? 'Lane 1' : 'Lane 2') : (port === 'found' ? 'Yes' : 'No')}
					{arrows[exitFor(block, port === 'found')]}
				</button>
			{/each}
			<button class="game-key" onclick={swap}>Swap exits</button>
			{#if splitter}<p>Send one copy through each outlet. Bring both lanes to the same Merge.</p>{/if}
			{#if servesPosts(current) && !splitter}
				<button class="game-key" aria-pressed={block.condition === 'headline-requested'}
					title="Yes for posts with the launch headline. No for posts alone."
					onclick={() => put({ ...block!, match: undefined, condition: 'headline-requested' })}>Headline requested?</button>
				<button class="game-key" aria-pressed={!block.match && !block.condition}
					onclick={() => put({ ...block!, match: undefined, condition: undefined })}>Has result?</button>
				<button class="game-key" aria-pressed={block.match === '3'}
					onclick={() => put({ ...block!, match: '3', condition: undefined })}>Three posts?</button>
				<button class="game-key" aria-pressed={block.condition === 'known-revision'}
					title="Compare the latest result with what the reader previously saw from that dataset. A first visit has no minimum."
					onclick={() => put({ ...block!, match: undefined, condition: 'known-revision' })}>At least last seen?</button>
			{/if}
			{#if current === 'linked-read' && !splitter}
				<button class="game-key" aria-pressed={!block.match && !block.condition}
					onclick={() => put({ ...block!, source: 'value', match: undefined, condition: undefined })}>Has result?</button>
				<button class="game-key" aria-pressed={block.source === 'stamp' && block.match === 'related'}
					onclick={() => put({ ...block!, source: 'stamp', match: 'related', condition: undefined })}>Related fields requested?</button>
				{#if schema?.pageOrder}
					<button class="game-key" aria-pressed={block.condition === 'multiple-rows'}
						onclick={() => put({ ...block!, source: 'value', match: undefined, condition: 'multiple-rows' })}>More than one row?</button>
				{/if}
			{/if}
			{#if current === 'linked-write' && schema?.embedded && !splitter}
				<button class="game-key" aria-pressed={block.source === 'stamp' && block.match === 'related'}
					onclick={() => put({ ...block!, source: 'stamp', match: 'related', condition: undefined })}>Component edit?</button>
				<button class="game-key" aria-pressed={block.source === 'stamp' && block.match === 'as-submitted'}
					onclick={() => put({ ...block!, source: 'stamp', match: 'as-submitted', condition: undefined })}>Preserve as submitted?</button>
			{/if}
		{:else if block?.kind === 'merge'}
			{#if waitingForLane}
				<p>{waitingForLane} {waitingForLane === 1 ? 'request' : 'requests'} waiting for the other lane.</p>
			{/if}
			<p>Release both results together for Pack.</p>
		{:else if block?.kind === 'pack'}
			{#if canAssemble}
				<div class="recipes" role="group" aria-label="Assembler output">
					<button class="game-key" aria-pressed={!assembly} onclick={() => fitAssembly()}>Pack</button>
					{#each recipeOptions as id}
						<button class="game-key" aria-pressed={assembly?.recipe === id}
							onclick={() => fitAssembly(id)}>{collectionRecipes[id].title}</button>
					{/each}
				</div>
			{/if}
			{#if assembly && recipe}
				{#if !labeledResults.length}<p>Label a Call’s output to bind it here.</p>{/if}
				{#each recipe.slots as slot (slot.key)}
					<label><span>{slot.name} · {resultNames[slot.kind]}{slot.optional ? ' · Optional' : ''}</span>
						<select class="game-field" aria-label={slot.name} value={assembly.inputs[slot.key] ?? ''}
							onchange={event => put({ ...block!, assembly: { recipe: assembly.recipe, inputs: {
								...assembly.inputs, [slot.key]: resultLabels.find(label => label === event.currentTarget.value),
							} } })}>
							<option value="">Unbound</option>
							{#each resultLabels as label}
								{#if assembly.inputs[slot.key] === label || labeledResults.some(result => result.label === label)}
									<option value={label}>{resultName(label)}</option>
								{/if}
							{/each}
						</select>
					</label>
				{/each}
				{@render stamp()}
			{:else}
				<p>{current === 'linked-read' ? 'Pack only the fields the ticket asks for.' : servesPosts(current)
					? 'Keep the newest three distinct posts. Include the headline when requested.' : 'Keep the newest returned edition.'}</p>
			{/if}
		{/if}
	{/if}
	{#if block}
		{#if block.kind === 'turn' && canBuildQuery}
			<button class="game-key" onclick={() => putQuery(block!.direction)}>Replace with Query Builder</button>
		{/if}
		{#if block.kind !== 'read'}
			<button class="game-key" onclick={() => put(null)}>Remove {assembly ? 'Assembler' : splitter ? 'Splitter' : tools[block.kind]}</button>
		{/if}
	{:else}
		{#if rim}<button class="game-key" onclick={() => put({kind:'in', direction:inward(socket)})}>Intake</button>{/if}
		<button class="game-key" onclick={() => put({kind:'turn', direction:0})}>Belt</button>
		{#if canBuildQuery}<button class="game-key" onclick={() => putQuery()}>Query Builder</button>{/if}
		<button class="game-key" onclick={() => put({kind:'filter', direction:0})}>Filter</button>
		{#if canSplitRoof(current)}
			<button class="game-key" onclick={() => put({kind:'splitter', direction:0, found:3, miss:1})}>Splitter</button>
			<button class="game-key" onclick={() => put({kind:'merge', direction:0})}>Merge</button>
		{/if}
		{#if edge !== undefined}<button class="game-key" onclick={() => put({kind:'read', direction:edge!, source:allowed[0]})}>Call</button>{/if}
		{#if canSplitRoof(current) || current === 'linked-read' || route.personalFeed}<button class="game-key" onclick={() => put({kind:'pack', direction:0})}>Pack</button>{/if}
		{#if canAssemble}<button class="game-key" onclick={() => fitAssembly('newest-posts')}>Assembler</button>{/if}
		<button class="game-key" onclick={() => put({kind:'reply', direction:0})}>Reply</button>
		{#if canReplyEmpty(current)}<button class="game-key" title="Send an empty list without requiring a stored result."
			onclick={() => put({kind:'empty', direction:0})}>Empty reply</button>{/if}
	{/if}
	{#if warning}<p role="status">{warning}</p>{/if}
</div>

<style>
	.tools { display: flow-root; padding: 0 0 3px; }
	.module-title, .module-title b { display: flex; align-items: center; gap: 5px; }
	.module-title { justify-content: space-between; margin-bottom: 4px; }
	.module-title b { padding: 0; }
	.module-title .remove-call { display: grid; place-items: center; min-height: 26px; width: 26px; padding: 0; }
	label { display: grid; gap: 2px; }
	.recipes { display: flex; flex-wrap: wrap; gap: 3px; }
	select { min-height: 28px; }
	details { margin-top: 4px; }
	details > label { margin-top: 4px; }
	summary { cursor: pointer; padding: 7px 4px; }
	summary > span + span { float: right; }
	b { display: block; padding: 2px 0 5px; }
	button { min-height: 30px; font: inherit; margin: 2px 0; }
	input[type=number] { inline-size: 7ch; min-height: 30px; font: inherit; }
	[aria-pressed=true] { background: var(--desktop-title); color: white; }
</style>
