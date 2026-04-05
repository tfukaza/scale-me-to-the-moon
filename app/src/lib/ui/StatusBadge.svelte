<script lang="ts">
	interface Props {
		status: 'healthy' | 'warning' | 'error';
		label?: string;
	}

	let { status, label }: Props = $props();
</script>

<span class="badge {status}">{label ?? status}</span>

<style>
	.badge {
		font-size: 11px;
		font-weight: 500;
		padding: 2px 8px;
		border-radius: 10px;
	}

	.healthy { background: var(--green-bg); color: var(--green); }
	.warning { background: var(--orange-bg); color: var(--orange); }
	.error { background: var(--red-bg); color: var(--red); }
</style>
