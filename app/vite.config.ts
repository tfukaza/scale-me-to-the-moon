import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { version } from './package.json';

export default defineConfig({
	plugins: [sveltekit()],
	define: {
		__RELEASE_VERSION__: JSON.stringify(version)
	}
});
