<script lang="ts">
	import { GUIDE_CATEGORIES } from '$lib/guide/types';
	import { ALL_ARTICLES, getArticlesByCategory } from '$lib/guide/articles';
	import { Cloud, Database, GitBranch, ShieldCheck, Zap, Layers } from 'lucide-svelte';
	import '$lib/ui/theme.css';

	const categoryIcons: Record<string, typeof Cloud> = {
		databases: Database,
		networking: Cloud,
		scaling: GitBranch,
		reliability: ShieldCheck,
		caching: Zap,
		async: Layers,
	};
</script>

<svelte:head>
	<title>Guide — Scale Me to the Moon</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
</svelte:head>

<div class="guide">
	<header class="guide-header">
		<a href="/" class="back-link">← Back to game</a>
		<h1>Backend Engineering Guide</h1>
		<p class="subtitle">Learn the concepts behind the game. Each topic explains a real backend engineering principle and how it maps to gameplay.</p>
	</header>

	{#each GUIDE_CATEGORIES as category}
		{@const articles = getArticlesByCategory(category.id)}
		{#if articles.length > 0}
			<section class="category">
				<div class="category-header">
					<svelte:component this={categoryIcons[category.id] ?? Cloud} size={20} />
					<div>
						<h2>{category.title}</h2>
						<p class="category-desc">{category.description}</p>
					</div>
				</div>
				<div class="article-list">
					{#each articles as article}
						<a href="/guide/{article.id}" class="article-card">
							<h3>{article.title}</h3>
							<p class="article-summary">{article.summary}</p>
						</a>
					{/each}
				</div>
			</section>
		{/if}
	{/each}

	{#each GUIDE_CATEGORIES as category}
		{@const articles = getArticlesByCategory(category.id)}
		{#if articles.length === 0}
			<section class="category empty">
				<div class="category-header">
					<svelte:component this={categoryIcons[category.id] ?? Cloud} size={20} />
					<div>
						<h2>{category.title}</h2>
						<p class="category-desc">{category.description}</p>
					</div>
				</div>
				<p class="coming-soon">Coming soon</p>
			</section>
		{/if}
	{/each}
</div>

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		background: var(--bg);
		color: var(--text-primary);
		font-family: var(--font-body);
		font-size: 16px;
		line-height: 1.6;
	}

	.guide {
		max-width: 800px;
		margin: 0 auto;
		padding: 48px 24px 96px;
	}

	.guide-header {
		margin-bottom: 48px;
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

	h1 {
		font-family: var(--font-heading);
		font-size: 32px;
		font-weight: 400;
		margin: 0 0 12px;
	}

	.subtitle {
		color: var(--text-secondary);
		margin: 0;
		max-width: 600px;
	}

	.category {
		margin-bottom: 40px;
	}

	.category-header {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		margin-bottom: 16px;
	}

	.category-header :global(svg) {
		color: var(--text-secondary);
		margin-top: 2px;
		flex-shrink: 0;
	}

	h2 {
		font-family: var(--font-heading);
		font-size: 18px;
		font-weight: 400;
		margin: 0 0 4px;
	}

	.category-desc {
		color: var(--text-secondary);
		font-size: 17px;
		margin: 0;
	}

	.article-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.article-card {
		display: block;
		padding: 16px 20px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		text-decoration: none;
		color: inherit;
		transition: border-color 150ms ease;
	}

	.article-card:hover {
		border-color: var(--primary);
	}

	.article-card h3 {
		font-family: var(--font-heading);
		font-size: 16px;
		font-weight: 400;
		margin: 0 0 6px;
	}

	.article-summary {
		color: var(--text-secondary);
		font-size: 17px;
		margin: 0 0 8px;
	}


	.coming-soon {
		font-family: var(--font-mono);
		font-size: 16px;
		color: var(--text-dim);
		padding: 12px 0;
	}

	.empty {
		opacity: 0.5;
	}
</style>
