<script lang="ts">
	import MachineBadge from './MachineBadge.svelte';
	import PixelIcon from './PixelIcon.svelte';
</script>

<div class="gestures">
	<figure><div class="diagram" aria-hidden="true">
		<span class="source"><MachineBadge kind="app" /></span><svg class="rim" viewBox="0 0 28 16" shape-rendering="crispEdges">
			<path fill="#ffcc83" fill-rule="evenodd" d="M12 0h4v1h2v1h2v1h2v1h2v1h2v1h2v4h-2v1h-2v1h-2v1h-2v1h-2v1h-2v1h-4v-1h-2v-1H8v-1H6v-1H4v-1H2v-1H0V6h2V5h2V4h2V3h2V2h2V1h2z M12 3h4v1h2v1h2v1h2v1h2v2h-2v1h-2v1h-2v1h-2v1h-4v-1h-2v-1H8v-1H6V9H4V7h2V6h2V5h2V4h2z"/>
		</svg>
		<span class="wire"><PixelIcon name="ChevronRight" size={9}/></span><span class="target"><MachineBadge kind="primary" /></span>
	</div><figcaption><strong>Connect</strong>Drag from a machine’s highlighted rim to another machine. The modem has one jack, so drag from the modem itself. On touch, tap the rim and then the destination. With the keyboard, focus the rim and press Enter, then do the same on the destination.</figcaption></figure>
	<figure><div class="diagram reroute" aria-hidden="true">
		<span class="source"><MachineBadge kind="app" /></span><span class="old"></span><i class="endpoint"></i>
		<span class="wire"><PixelIcon name="ChevronRight" size={9}/></span><span class="target"><MachineBadge kind="cache" /></span>
	</div><figcaption><strong>Reroute</strong>Drag a cable end to a new machine. Drop on empty floor to disconnect.</figcaption></figure>
</div>
<dl>
	<div><dt>Disconnect</dt><dd>Hover over or tap a cable, then select ×. With the keyboard, focus a cable end and press Delete.</dd></div>
	<div><dt>Move equipment</dt><dd>Drag the machine body</dd></div>
	<div><dt>Inspect</dt><dd>Click the machine inside the rim</dd></div>
	<div><dt>Place equipment</dt><dd>Build → machine → tile</dd></div>
	<div><dt>Join a cable</dt><dd>Place or drop a machine on it</dd></div>
	<div><dt>Pan / zoom</dt><dd>Drag floor / scroll</dd></div>
	<div><dt>Close tool or panel</dt><dd><kbd>Esc</kbd></dd></div>
</dl>

<style>
	.gestures { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
	figure { margin:0; min-width:0; }
	.diagram { position:relative; height:72px; background:var(--lunar-panel); border:1px solid var(--lunar-edge); overflow:hidden; }
	.source, .target { position:absolute; width:64px; top:15px; display:grid; justify-content:center; }
	.source { left:0; } .target { right:0; }
	.rim { position:absolute; left:4px; top:31px; width:56px; height:32px; }
	.endpoint { position:absolute; z-index:1; top:32px; left:28%; width:15px; height:15px; display:grid; place-items:center; background:var(--lunar-raised); border:2px solid #c6ab83; color:#efcf9e; }
	.wire { position:absolute; left:58px; right:23%; top:46px; border-top:2px dashed #e9be87; }
	.wire :global(svg) { position:absolute; right:-2px; top:-5px; color:#e9be87; }
	.reroute .old { position:absolute; width:36%; left:0; top:42px; border-top:3px solid var(--lunar-stone); }
	.endpoint { top:38px; left:33%; width:9px; height:9px; background:var(--lunar-muted); border-color:var(--lunar-raised); }
	.reroute .wire { top:42px; left:calc(33% + 9px); }
	figcaption { font:13px/1.4 var(--body); color:var(--lunar-muted); padding:7px 0; }
	strong { display:block; color:var(--ink); margin-bottom:2px; }
	dl { margin:8px 0; border-top:1px solid var(--lunar-edge); font-size:13px; }
	dl div { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 0; border-bottom:1px solid var(--lunar-track); }
	dd { margin:0; color:var(--lunar-muted); } kbd { font:12px var(--mono); }
	@media(max-width:420px) {
		.gestures { grid-template-columns:1fr; }
		figure { display:grid; grid-template-columns:112px 1fr; gap:10px; align-items:center; }
		.source, .target { width:49px; } .diagram { height:65px; }
		.rim { left:0; width:49px; height:28px; }
		.diagram:not(.reroute) .wire { left:48px; top:44px; }
	}
</style>
