<script lang="ts">
	let { directional = false }: { directional?: boolean } = $props();
</script>

<span class="key" class:directional aria-label="Cable traffic legend"><span><i></i>Request</span><span><i class="reply"></i>Reply</span></span>

<style>
	.key, .key span { display: inline-flex; align-items: center; gap: 5px; }
	.key { flex-wrap: wrap; column-gap: 10px; padding: 3px 6px; color: var(--lunar-light); font: 11px var(--mono); }
	i { width: 6px; height: 6px; background: #b1d5a5; }
	i.reply { width: 7px; height: 7px; background: #82ccf4; clip-path: polygon(29% 0,71% 0,71% 14%,86% 14%,86% 29%,100% 29%,100% 71%,86% 71%,86% 86%,71% 86%,71% 100%,29% 100%,29% 86%,14% 86%,14% 71%,0 71%,0 29%,14% 29%,14% 14%,29% 14%); }
	.directional i { width:9px; height:9px; border:1px solid var(--lunar-panel); border-radius:50%; background:#a2ff73; }
	.directional i.reply { background:#69d6ff; clip-path:none; outline:2px solid #275773; outline-offset:-4px; }
</style>
