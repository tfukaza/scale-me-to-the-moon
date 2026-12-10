<script lang="ts">
	import type { Point } from '$lib/game/polyline';

	let { left, front, right }: { left: Point; front: Point; right: Point } = $props();
	const id = $props.id();
	const faces = $derived([
		{ from: front, to: right, face: '#334347', trim: '#53645f', inset: '#253436' },
		{ from: left, to: front, face: '#404f50', trim: '#65726a', inset: '#303d3e' },
	]);
</script>

{#each faces as { from, to, face, trim, inset }, i}
	{@const width = to.x - from.x}
	{@const slope = (to.y - from.y) / width}
	{@const panel = id + '-' + i}
	<defs>
		<pattern id={panel} width="45" height="24" patternUnits="userSpaceOnUse">
			<rect width="45" height="24" fill={face} />
			<path d="M0 0h45v2H0z M0 5h2v14H0z M3 4h42v1H3z M0 18h45v2H0z" fill={trim} />
			<path d="M0 2h45v2H0z M43 5h2v13h-2z M0 20h45v4H0z" fill="#212e32" />
			<path d="M8 7h25v9H8z" fill={inset} />
			<path d="M11 9h19v1H11z M11 12h19v1H11z M35 7h3v2h-3z M35 14h3v2h-3z" fill={trim} />
			<path d="M4 8h2v2H4z M4 15h2v2H4z" fill="#8a9685" />
			<path d="M38 11h3v2h-3z" fill="#c49a62" />
		</pattern>
	</defs>
	<g transform={'matrix(1 ' + slope + ' 0 1 ' + from.x + ' ' + from.y + ')'} shape-rendering="crispEdges">
		<rect {width} height="24" fill={'url(#' + panel + ')'} />
		<rect x={i === 0 ? 0 : width - 2} y="2" width="2" height="22" fill="#263538" />
	</g>
{/each}
