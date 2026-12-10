<script lang="ts">
	let { id }: { id: string } = $props();
</script>

<img src={'/scenario-thumbnails/' + id + '.png'} alt="" width="96" height="56" loading="lazy" decoding="async" />

<style>
	img { display: block; width: 100%; height: auto; image-rendering: pixelated; }
</style>
