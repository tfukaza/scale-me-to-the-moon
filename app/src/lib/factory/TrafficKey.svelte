<span class="key" aria-label="Cable traffic legend"><span><i></i>Request</span><span><i class="reply"></i>Reply</span></span>

<style>
	.key, .key span { display: inline-flex; align-items: center; gap: 5px; }
	.key { flex-wrap: wrap; column-gap: 10px; padding: 3px 6px; color: var(--lunar-light); font: 11px var(--mono); }
	i {
		--unit: var(--art-unit, 1px);
		width: calc(14 * var(--unit));
		height: calc(3 * var(--unit));
		background: #ffffdc;
		border-block: var(--unit) solid #58f9a6;
		box-sizing: border-box;
	}
	i.reply { border-color: #46beff; }
</style>
