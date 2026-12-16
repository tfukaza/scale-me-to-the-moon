<script lang="ts">
	import type { FieldSession } from './field-db/session';
	let { auction, running, inspect }: {
		auction: NonNullable<ReturnType<FieldSession['snapshot']>['auction']>;
		running: boolean;
		inspect: (id: string) => void;
	} = $props();
	const boundary = $derived(auction.bids.filter(bid => bid.markers.length));
	const last = $derived(auction.bids.at(-1));
</script>

<section aria-label="Auction clock">
	<header class:ring={running && auction.closed}>
		<strong>{auction.closed ? 'Bidding closed' : 'Bidding open'}</strong>
		<span>Closing bell · {auction.bell} ms · {auction.storageChecks} storage checks</span>
	</header>
	{#if boundary.length}
		{#each boundary as bid (bid.id)}
			<article>
				<strong>{bid.lot} · {bid.bidder} · {bid.amount}</strong>
				<div class="track" aria-hidden="true">
					<i class="bell"></i>
					{#each bid.markers as marker, index}
						<i class="marker" class:offscale={marker.position > 100}
							style:left={Math.min(100, marker.position) + '%'}><span>{index + 1}</span></i>
					{/each}
				</div>
				<small>{bid.markers.map(marker => marker.label + ' ' + marker.at + ' ms').join(' · ')}</small>
				<small class:missed={bid.correct === false || (bid.delivery ?? 0) > 200}>{bid.status}{bid.correct === false ? ' · expected ' + bid.expected : ''}
					{#if bid.delivery !== undefined} · {bid.delivery} ms{bid.delivery > 200 ? ' · late' : ''}{/if}
					{#if bid.winner} · {bid.winner} leads at {bid.highBid}{/if}</small>
				{#if bid.correct !== undefined}<button onclick={() => inspect(bid.id)}>Trace {bid.incident.toLowerCase()}</button>{/if}
			</article>
		{/each}
	{:else if last}
		<small>{last.bidder} · {last.lot} · {last.status}{#if last.delivery !== undefined} · {last.delivery} ms{last.delivery > 200 ? ' · late' : ''}{/if}</small>
	{:else}
		<small>Only a bid committed before the bell can win.</small>
	{/if}
</section>

<style>
	section { display:grid; gap:5px; background:var(--lunar-raised); border:1px solid var(--lunar-rim); color:var(--ink); padding:7px; }
	header { display:grid; gap:4px; }
	header span, small { color:var(--lunar-text); font:11px/1.35 var(--mono); }
	article { display:grid; gap:4px; border-top:1px solid var(--lunar-rim); padding:5px 0; }
	.track { height:19px; position:relative; background:var(--lunar-inset); margin:0 7px; }
	.bell { position:absolute; width:2px; left:50%; top:0; bottom:0; background:var(--orange,#ddaf72); }
	.marker { position:absolute; height:12px; top:3px; background:var(--lunar-accent,#8d9fae); color:var(--lunar-inset); display:grid; place-items:center; width:12px; transform:translateX(-50%); font:10px var(--mono); }
	.marker.offscale { outline:1px dashed var(--lunar-text); outline-offset:2px; }
	.missed { color:var(--orange,#ddaf72); }
	button { justify-self:start; color:inherit; background:var(--lunar-track); border:1px solid var(--lunar-rim); padding:4px 6px; }
	.ring { animation:bell calc(12 * var(--frame-duration)) steps(4); }
	@keyframes bell { from { color:var(--orange,#ddaf72); transform:translateY(-2px); } }
	@media(prefers-reduced-motion:reduce) { .ring { animation:none; } }
</style>
