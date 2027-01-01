import adapterVercel from '@sveltejs/adapter-vercel';
import adapterBun from '@sveltejs/adapter-bun';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import Icons from 'unplugin-icons/vite';

export default defineConfig({
	plugins: [
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: process.env.VERCEL
				? adapterVercel({ runtime: 'bun1.x' })
				: adapterBun({ buildOptions: { compile: { aot: true } } })
		}),
		tailwindcss(),
		Icons({
			compiler: 'svelte',
			autoInstall: true,
			iconCustomizer(collection, icon, props) {
				props.mode = 'url';
			}
		})
	],
	server: {
		allowedHosts: true,
		port: 3021
	},
	build: {
		// Ship the latest ECMAScript; the app targets evergreen browsers.
		target: 'esnext'
	}
});
