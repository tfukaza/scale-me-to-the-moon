<script lang="ts">
	import '$lib/ui/theme.css';
	import GuideTable from '$lib/guide/GuideTable.svelte';

	let { data } = $props();
	const article = data.article;

	/** Simple inline markdown: **bold** and *italic* */
	function formatInline(text: string): string {
		return text
			.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
			.replace(/\*(.+?)\*/g, '<em>$1</em>');
	}
</script>

<svelte:head>
	<title>{article.title} — Scale Me to the Moon Guide</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="article">
	<header>
		<a href="/guide" class="back-link">&larr; All articles</a>
		<span class="category-tag">{article.category}</span>
		<h1>{article.title}</h1>
	</header>

	{#each article.sections as section}
		<section class="section">
			<h2>{section.heading}</h2>
			<div class="body">
				{#each section.body.split('\n\n') as paragraph}
					{@const tableMatch = paragraph.trim().match(/^\{\{table:(\w+)\}\}$/)}
					{#if tableMatch && section.tables?.[tableMatch[1]]}
						<GuideTable table={section.tables[tableMatch[1]]} />
					{:else if paragraph.startsWith('- ')}
						<ul>
							{#each paragraph.split('\n') as li}
								{#if li.startsWith('- ')}
									<li>{@html formatInline(li.slice(2))}</li>
								{/if}
							{/each}
						</ul>
					{:else if paragraph.startsWith('1. ') || paragraph.startsWith('2. ') || paragraph.startsWith('3. ')}
						<ol>
							{#each paragraph.split('\n') as li}
								{@const match = li.match(/^\d+\.\s*(.*)/)}
								{#if match}
									<li>{@html formatInline(match[1])}</li>
								{/if}
							{/each}
						</ol>
					{:else}
						<p>{@html formatInline(paragraph)}</p>
					{/if}
				{/each}
			</div>
		</section>
	{/each}

	<footer>
		<a href="/guide" class="back-link">&larr; Back to all articles</a>
		<a href="/" class="back-link">&larr; Back to game</a>
	</footer>
</div>

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		background: var(--bg);
		color: var(--text-primary);
		font-family: var(--font-body);
		font-size: 17px;
		line-height: 1.7;
	}

	.article {
		max-width: 680px;
		margin: 0 auto;
		padding: 48px 24px 96px;
	}

	header {
		margin-bottom: 40px;
	}

	.back-link {
		font-family: var(--font-mono);
		font-size: 16px;
		color: var(--text-dim);
		text-decoration: none;
		display: inline-block;
		margin-bottom: 16px;
	}
	.back-link:hover { color: var(--text-primary); }

	.category-tag {
		font-family: var(--font-mono);
		font-size: 17px;
		color: var(--text-dim);
		text-transform: uppercase;
		letter-spacing: 0.5px;
		display: block;
		margin-bottom: 8px;
	}

	h1 {
		font-family: var(--font-heading);
		font-size: 28px;
		font-weight: 400;
		margin: 0 0 12px;
		line-height: 1.3;
	}

	.section {
		margin-bottom: 36px;
	}

	h2 {
		font-family: var(--font-heading);
		font-size: 18px;
		font-weight: 400;
		margin: 0 0 12px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--border);
	}

	.body p {
		margin: 0 0 12px;
		color: var(--text-primary);
	}

	.body ul, .body ol {
		margin: 0 0 12px;
		padding-left: 20px;
	}

	.body li {
		margin-bottom: 4px;
	}

	.body :global(strong) {
		font-weight: 600;
	}

	footer {
		margin-top: 48px;
		padding-top: 24px;
		border-top: 1px solid var(--border);
		display: flex;
		gap: 24px;
	}
</style>
