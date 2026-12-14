<script lang="ts">
	import LessonText from '../ui/LessonText.svelte';
	import { tick } from 'svelte';
	import type { TutorialAction, TutorialMessage } from './tutorial-prompts';
	let { message, act, scope, inline = false, reveal = false, anchored = false }: {
		message: TutorialMessage; act: (action: TutorialAction) => void; scope?: string; inline?: boolean; reveal?: boolean;
		anchored?: boolean;
	} = $props();
	const promptId = $props.id();
	let bubble: HTMLDivElement;
	let floating = $state(false);
	let destinationAway = $state(false);

	$effect(() => {
		const query = message.selector;
		const anchorQuery = message.anchor;
		const destinationQuery = message.destination;
		const scopeQuery = scope;
		const inFlow = inline;
		const requireAnchor = anchored;
		const revealTarget = reveal;
		let target: HTMLElement | null = null;
		let destination: HTMLElement | null = null;
		let pending = 0;
		let disposed = false;
		const resize = new ResizeObserver(schedule);
		const root = () => scopeQuery ? document.querySelector(scopeQuery) : document;
		function attach() {
			const candidate = root()?.querySelector<HTMLElement>(query);
			const next = candidate && (inFlow || candidate.closest('dialog') === bubble?.closest('dialog')) ? candidate : null;
			if (next !== target) {
				detach();
				target = next;
				if (target) {
					target.classList.add('lesson-target');
					target.setAttribute('aria-describedby', [target.getAttribute('aria-describedby'), promptId].filter(Boolean).join(' '));
					resize.observe(target);
					if (target.closest('.library') || revealTarget && !inFlow && !target.closest('.viewport'))
						target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				}
			}
			destination = destinationQuery ? root()?.querySelector<HTMLElement>(destinationQuery) ?? null : null;
		}
		function detach() {
			if (!target) return;
			resize.unobserve(target);
			target.classList.remove('lesson-target');
			const ids = target.getAttribute('aria-describedby')?.split(' ').filter(id => id !== promptId).join(' ');
			if (ids) target.setAttribute('aria-describedby', ids);
			else target.removeAttribute('aria-describedby');
		}
		// The bubble keeps clear of the whole thing its target belongs to, such as a machine and all of its rim.
		function frame(target: HTMLElement) {
			const rect = target.getBoundingClientRect();
			if (!anchorQuery) return rect;
			let left = rect.left, top = rect.top, right = rect.right, bottom = rect.bottom;
			for (const part of root()?.querySelectorAll(anchorQuery) ?? []) {
				const bounds = part.getBoundingClientRect();
				if (!bounds.width || !bounds.height) continue;
				left = Math.min(left, bounds.left);
				top = Math.min(top, bounds.top);
				right = Math.max(right, bounds.right);
				bottom = Math.max(bottom, bounds.bottom);
			}
			return new DOMRect(left, top, right - left, bottom - top);
		}
		function position() {
			pending = 0;
			if (!bubble) return;
			if (!target?.isConnected || destinationQuery && !destination?.isConnected) attach();
			bubble.hidden = inFlow && !target;
			if (inFlow) return;
			const ownDialog = bubble.closest('dialog');
			if (ownDialog && target) {
				const bounds = target.getBoundingClientRect();
				const container = (target.closest('.window-body') ?? ownDialog).getBoundingClientRect();
				bubble.hidden = !ownDialog.open || !bounds.width || bounds.bottom <= container.top || bounds.top >= container.bottom;
				if (bubble.hidden) return;
				const center = (bounds.left + bounds.right) / 2;
				const left = Math.max(6, Math.min(center - bubble.offsetWidth / 2, innerWidth - bubble.offsetWidth - 6));
				const below = bounds.top - bubble.offsetHeight < 10;
				bubble.style.left = left + 'px';
				bubble.style.top = (below ? bounds.bottom + 7 : bounds.top - bubble.offsetHeight - 7) + 'px';
				bubble.style.setProperty('--tip', Math.max(8, Math.min(bubble.offsetWidth - 8, center - left)) + 'px');
				bubble.classList.toggle('below', below);
				return;
			}
			const dock = document.querySelector('.standard-dock')?.getBoundingClientRect();
			const overlays = Array.from(document.querySelectorAll('[data-dock-overlays], [data-floor-legend]'),
				element => element.getBoundingClientRect()).filter(rect => rect.width && rect.height);
			const toolbarTarget = !!target?.closest('.standard-dock') || target?.matches('[data-teach="run-forecast"]');
			const limit = toolbarTarget ? innerHeight : Math.min(innerHeight, dock?.top ?? innerHeight);
			const map = target?.closest('.viewport')?.getBoundingClientRect();
			const outside = (rect: DOMRect) => !rect.width || rect.bottom <= (map?.top ?? 0) ||
				rect.top >= Math.min(map?.bottom ?? limit, limit) || rect.right <= 0 || rect.left >= innerWidth;
			const bounds = target ? frame(target) : undefined;
			const visible = bounds && (!outside(bounds) || !!dock && bounds.top >= dock.top && bounds.bottom <= innerHeight && bounds.width > 0);
			if (requireAnchor && !visible) {
				bubble.hidden = true;
				return;
			}
			destinationAway = !!destination && outside(destination.getBoundingClientRect());
			const width = bubble.offsetWidth, height = bubble.offsetHeight;
			const anchor = visible ? bounds : null;
			const center = anchor ? (anchor.left + anchor.right) / 2 : innerWidth / 2;
			const left = Math.max(8, Math.min(center - width / 2, innerWidth - width - 8));
			const above = anchor ? anchor.top - height - 10 : -1;
			const below = anchor ? anchor.bottom + 10 : limit;
			const sharesColumn = (rect: DOMRect) => left < rect.right && left + width > rect.left;
			const overlaps = (top: number) => !toolbarTarget && overlays.some(rect =>
				sharesColumn(rect) && top < rect.bottom && top + height > rect.top);
			const useAbove = above >= 8 && above + height <= limit - 6 && !overlaps(above);
			const useBelow = !useAbove && below + height <= limit - 6 && !overlaps(below);
			const fallback = Math.min(limit, ...overlays.filter(rect => sharesColumn(rect) && rect.top >= limit / 2).map(rect => rect.top)) - height - 8;
			floating = !useAbove && !useBelow;
			bubble.style.left = left + 'px';
			bubble.style.top = Math.max(8, useAbove ? above : useBelow ? below : fallback) + 'px';
			bubble.style.setProperty('--tip', Math.max(10, Math.min(width - 10, center - left)) + 'px');
			bubble.classList.toggle('below', useBelow);
		}
		function schedule() {
			if (!pending && !disposed) pending = requestAnimationFrame(position);
		}
		const events = ['resize', 'scroll', 'pointermove', 'click', 'wheel', 'keydown', 'floor-camera'];
		tick().then(() => {
			if (disposed) return;
			attach();
			if (!inFlow) {
				resize.observe(bubble);
				for (const overlay of document.querySelectorAll('[data-dock-overlays], [data-floor-legend], .standard-dock'))
					resize.observe(overlay);
			}
			position();
		});
		if (!inFlow) for (const event of events) window.addEventListener(event, schedule, { capture: true, passive: true });
		return () => {
			disposed = true;
			cancelAnimationFrame(pending);
			resize.disconnect();
			detach();
			for (const event of events) window.removeEventListener(event, schedule, true);
		};
	});
</script>

<div class="prompt" class:inline class:floating bind:this={bubble} hidden>
	<div id={promptId} role="status" aria-live="polite">
		<strong class="caption">Next step</strong>
		<LessonText text={message.text} />
		{#if destinationAway} Pan the floor to bring the destination into view first.{/if}
	</div>
	{#if message.comparison}
		<table aria-label="Performance comparison">
			<thead><tr><td></td><th scope="col">Before</th><th scope="col">After</th></tr></thead>
			<tbody>
				{#each message.comparison as row (row.label)}
					<tr><th scope="row">{row.label}</th><td>{row.before}</td><td>{row.after}</td></tr>
				{/each}
			</tbody>
		</table>
	{/if}
	{#if message.action || message.extra?.length}
		<div class="actions">
			{#each message.extra ?? [] as action (action.id)}
				<button class="secondary" onclick={() => act(action.id)}>{action.label}</button>
			{/each}
			{#if message.action}
				{@const action = message.action}
				<button class="primary" onclick={() => act(action.id)}>{action.label}</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.prompt {
		position: fixed;
		z-index: 40;
		width: max-content;
		max-width: min(290px, calc(100vw - 20px));
		padding: 9px 12px;
		background: var(--lunar-inset);
		border: 1px solid var(--lunar-sand);
		color: var(--lunar-light);
		font: 14px/1.35 var(--lunar-pixel);
		pointer-events: none;
	}
	table { width: 100%; margin-top: 7px; border-collapse: collapse; font-size: 12px; }
	th, td { padding: 3px 0; border-bottom: 1px solid var(--lunar-track); }
	th { font-weight: 500; }
	th:first-child { text-align: left; }
	th:not(:first-child), td { padding-left: 8px; text-align: right; white-space: nowrap; }
	tbody td { font-family: var(--mono); }
	.actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
	.actions button { pointer-events: auto; font-size: 12px; min-height: 28px; padding: 4px 8px; }
	.prompt::after {
		content: '';
		position: absolute;
		top: 100%;
		left: calc(var(--tip) - 6px);
		width:12px; height:6px; background:var(--lunar-sand);
		clip-path:polygon(0 0,100% 0,100% 2px,10px 2px,10px 4px,8px 4px,8px 100%,4px 100%,4px 4px,2px 4px,2px 2px,0 2px);
	}
	.prompt.inline { position:static; width:auto; max-width:none; margin:8px 0; border-color:var(--lunar-rim); }
	.caption { display:block; margin-bottom: 4px; color: var(--lunar-sand); }
	.prompt.inline::after, .prompt.floating::after { content:none; }
	.prompt:global(.below)::after { top:auto; bottom:100%; transform:scaleY(-1); }
	:global(body:has(dialog[open])) .prompt:not(.inline):not(:global(dialog *)) { display: none; }
	:global(.lesson-target:not(.machine):not(.tile-target)) { outline: 2px solid var(--lunar-sand); outline-offset: 1px; }
</style>
