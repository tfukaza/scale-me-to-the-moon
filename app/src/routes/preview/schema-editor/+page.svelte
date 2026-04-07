<script lang="ts">
	import '$lib/ui/theme.css';
	import {
		Database, Plus, X, Table2, Hash, Type, FileText, Image,
	} from 'lucide-svelte';

	interface SchemaColumn {
		id: string;
		name: string;
		type: 'number' | 'text' | 'file' | 'image';
	}

	interface MockSchema {
		id: string;
		name: string;
		columns: SchemaColumn[];
	}

	let nextColId = 100;
	let nextSchemaId = 100;

	function makeCol(name: string, type: SchemaColumn['type']): SchemaColumn {
		return { id: `col-${nextColId++}`, name, type };
	}

	let schemas = $state<MockSchema[]>([
		{
			id: 'blog_posts', name: 'blog_posts',
			columns: [
				makeCol('id', 'number'),
				makeCol('title', 'text'),
				makeCol('body', 'text'),
				makeCol('author_id', 'number'),
				makeCol('thumbnail', 'image'),
				makeCol('attachment', 'file'),
			],
		},
		{
			id: 'users', name: 'users',
			columns: [
				makeCol('id', 'number'),
				makeCol('username', 'text'),
				makeCol('email', 'text'),
				makeCol('avatar', 'image'),
			],
		},
		{
			id: 'comments', name: 'comments',
			columns: [
				makeCol('id', 'number'),
				makeCol('post_id', 'number'),
				makeCol('author_id', 'number'),
				makeCol('body', 'text'),
			],
		},
	]);

	let selectedSchemaId = $state<string>('blog_posts');
	let selectedSchema = $derived(schemas.find(s => s.id === selectedSchemaId) ?? null);

	const typeColors: Record<SchemaColumn['type'], string> = {
		number: 'type-number',
		text: 'type-text',
		file: 'type-file',
		image: 'type-image',
	};

	const typeIcons: Record<SchemaColumn['type'], typeof Hash> = {
		number: Hash,
		text: Type,
		file: FileText,
		image: Image,
	};

	function addColumn() {
		if (!selectedSchema) return;
		selectedSchema.columns.push(makeCol('new_column', 'text'));
	}

	function removeColumn(colId: string) {
		if (!selectedSchema) return;
		selectedSchema.columns = selectedSchema.columns.filter(c => c.id !== colId);
	}

	function addTable() {
		const id = `table_${nextSchemaId++}`;
		schemas.push({ id, name: id, columns: [] });
		selectedSchemaId = id;
	}

	function removeTable(schemaId: string) {
		schemas = schemas.filter(s => s.id !== schemaId);
		if (selectedSchemaId === schemaId) {
			selectedSchemaId = schemas[0]?.id ?? '';
		}
	}
</script>

<svelte:head>
	<title>Schema Editor — Scale Me to the Moon</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="page">
	<a href="/preview" class="back-link">&larr; Back to preview</a>
	<h1>Database Schema Editor</h1>
	<p class="subtitle">Define table schemas for the scenario. These schemas are used by action pipeline steps for field mapping.</p>

	<div class="popup-mock">
		<div class="popup-header">
			<div class="popup-title">
				<Database size={18} />
				<span>Schema Editor</span>
				<span class="badge">Moonberry Pi</span>
				<span class="badge">SQLite</span>
			</div>
			<button class="close-btn"><X size={16} /></button>
		</div>

		<div class="popup-body">
			<!-- Left column: schema list -->
			<div class="schema-list">
				<div class="section-label">Tables</div>
				{#each schemas as schema (schema.id)}
					<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
					<div
						class="schema-item"
						class:selected={schema.id === selectedSchemaId}
						onclick={() => selectedSchemaId = schema.id}
					>
						<Table2 size={14} />
						<span class="schema-name">{schema.name}</span>
						<span class="col-count">{schema.columns.length}</span>
						<button
							class="delete-inline"
							onclick={(e) => { e.stopPropagation(); removeTable(schema.id); }}
						>
							<X size={12} />
						</button>
					</div>
				{/each}
				<button class="add-btn" onclick={addTable}>
					<Plus size={14} />
					Add Table
				</button>
			</div>

			<!-- Right column: column list -->
			<div class="column-panel">
				{#if selectedSchema}
					<div class="column-header">
						<input
							class="table-name-input"
							bind:value={selectedSchema.name}
						/>
						<span class="col-count-label">{selectedSchema.columns.length} columns</span>
					</div>

					<div class="column-list">
						{#each selectedSchema.columns as col (col.id)}
							<div class="column-row">
								{#if col.type === 'number'}<Hash size={14} />
								{:else if col.type === 'text'}<Type size={14} />
								{:else if col.type === 'file'}<FileText size={14} />
								{:else}<Image size={14} />
								{/if}
								<input
									class="col-name-input"
									bind:value={col.name}
								/>
								<select
									class="type-select {typeColors[col.type]}"
									bind:value={col.type}
								>
									<option value="number">number</option>
									<option value="text">text</option>
									<option value="file">file</option>
									<option value="image">image</option>
								</select>
								<button class="delete-col" onclick={() => removeColumn(col.id)}>
									<X size={14} />
								</button>
							</div>
						{/each}
					</div>

					<button class="add-btn add-col-btn" onclick={addColumn}>
						<Plus size={14} />
						Add Column
					</button>
				{:else}
					<div class="empty-state">Select a table to view its columns</div>
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		background: var(--bg);
		color: var(--text-primary);
		font-family: var(--font-body);
		font-size: 14px;
		line-height: 1.5;
	}

	.page {
		max-width: 760px;
		margin: 40px auto;
		padding: 0 var(--space-lg);
	}

	.back-link {
		font-family: var(--font-mono);
		font-size: 12px;
		color: var(--text-dim);
		text-decoration: none;
	}
	.back-link:hover { color: var(--text-primary); }

	h1 {
		font-family: var(--font-heading);
		font-size: 22px;
		font-weight: 700;
		margin: var(--space-md) 0 var(--space-xs);
	}

	.subtitle {
		color: var(--text-secondary);
		font-size: 13px;
		margin: 0 0 var(--space-xl);
	}

	/* ─── Popup container ─── */
	.popup-mock {
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		overflow: hidden;
		background: var(--bg);
	}

	.popup-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-md) var(--space-lg);
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}

	.popup-title {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
	}

	.badge {
		font-size: 11px;
		font-weight: 500;
		padding: 2px 8px;
		border-radius: 10px;
		background: var(--surface);
		color: var(--text-secondary);
		border: 1px solid var(--border);
	}

	.close-btn {
		background: none;
		border: none;
		color: var(--text-dim);
		cursor: pointer;
		padding: 4px;
		border-radius: var(--radius-sm);
	}
	.close-btn:hover { color: var(--text-primary); background: var(--surface); }

	/* ─── Two-column body ─── */
	.popup-body {
		display: flex;
		min-height: 360px;
	}

	/* ─── Left: Schema list ─── */
	.schema-list {
		width: 200px;
		min-width: 200px;
		border-right: 1px solid var(--border);
		padding: var(--space-md);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.section-label {
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 700;
		color: var(--text-dim);
		text-transform: uppercase;
		letter-spacing: 0.5px;
		margin-bottom: var(--space-sm);
	}

	.schema-item {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: var(--space-sm) var(--space-md);
		border-radius: var(--radius-md);
		cursor: pointer;
		font-family: var(--font-mono);
		font-size: 13px;
		color: var(--text-secondary);
		border-left: 3px solid transparent;
	}
	.schema-item:hover { background: var(--surface); color: var(--text-primary); }
	.schema-item.selected {
		background: var(--surface);
		color: var(--text-primary);
		border-left-color: var(--primary);
		font-weight: 700;
	}

	.schema-name { flex: 1; }

	.col-count {
		font-size: 11px;
		color: var(--text-dim);
		background: var(--surface);
		padding: 1px 6px;
		border-radius: 8px;
		border: 1px solid var(--border);
	}

	.delete-inline {
		background: none;
		border: none;
		color: var(--text-dim);
		cursor: pointer;
		padding: 2px;
		border-radius: var(--radius-sm);
		opacity: 0;
		transition: opacity 100ms;
	}
	.schema-item:hover .delete-inline { opacity: 1; }
	.delete-inline:hover { color: var(--red); }

	/* ─── Right: Column panel ─── */
	.column-panel {
		flex: 1;
		padding: var(--space-md) var(--space-lg);
		display: flex;
		flex-direction: column;
	}

	.column-header {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		margin-bottom: var(--space-lg);
		padding-bottom: var(--space-md);
		border-bottom: 1px solid var(--border);
	}

	.table-name-input {
		font-family: var(--font-mono);
		font-size: 16px;
		font-weight: 700;
		color: var(--text-primary);
		background: none;
		border: none;
		border-bottom: 1px dashed transparent;
		padding: 2px 0;
		outline: none;
	}
	.table-name-input:hover { border-bottom-color: var(--border); }
	.table-name-input:focus { border-bottom-color: var(--primary); }

	.col-count-label {
		font-size: 12px;
		color: var(--text-dim);
		font-family: var(--font-mono);
	}

	.column-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		flex: 1;
	}

	.column-row {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		padding: var(--space-sm) var(--space-md);
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--bg);
	}
	.column-row:hover { border-color: var(--border-active); }

	.col-name-input {
		flex: 1;
		font-family: var(--font-mono);
		font-size: 13px;
		color: var(--text-primary);
		background: none;
		border: none;
		padding: 2px 4px;
		outline: none;
	}

	.type-select {
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 500;
		padding: 2px 8px;
		border-radius: 10px;
		border: 1px solid transparent;
		cursor: pointer;
		outline: none;
		appearance: none;
		-webkit-appearance: none;
		text-align: center;
		min-width: 70px;
	}

	.type-number { background: #e0f4ff; color: var(--blue-dark); }
	.type-text { background: var(--surface); color: var(--text-primary); border-color: var(--border); }
	.type-file { background: #fff3e0; color: var(--orange-dark); }
	.type-image { background: #e8ffe0; color: var(--green-dark); }

	.delete-col {
		background: none;
		border: none;
		color: var(--text-dim);
		cursor: pointer;
		padding: 2px;
		border-radius: var(--radius-sm);
		opacity: 0;
		transition: opacity 100ms;
	}
	.column-row:hover .delete-col { opacity: 1; }
	.delete-col:hover { color: var(--red); }

	/* ─── Add buttons ─── */
	.add-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-xs);
		padding: var(--space-sm) var(--space-md);
		border: 1px dashed var(--border);
		border-radius: var(--radius-md);
		background: none;
		color: var(--text-dim);
		font-family: var(--font-mono);
		font-size: 12px;
		cursor: pointer;
		margin-top: var(--space-sm);
	}
	.add-btn:hover { border-color: var(--text-secondary); color: var(--text-secondary); }

	.add-col-btn {
		margin-top: var(--space-md);
	}

	.empty-state {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 1;
		color: var(--text-dim);
		font-size: 13px;
	}
</style>
