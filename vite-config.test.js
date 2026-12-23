// @vitest-environment node
/**
 * Guards the JSX runtime trap that babel-config.test.js guarded under webpack.
 *
 * JSX compiled with the automatic runtime imports react/jsx-runtime and react/jsx-dev-runtime. Under
 * webpack the app-shell did not share those subpaths, so a bundle built that way died in the browser on
 * first render ("TypeError: (0 , I.jsxDEV) is not a function") and babel.config.js pinned the classic
 * runtime. The Vite build compiles JSX with the automatic runtime, which is safe only because
 * @jahia/vite-federation-plugin shares both subpaths from the host, as singletons, whenever react is a
 * peer dependency. These tests assert both halves without running a build.
 */
import {readFileSync} from 'node:fs';
import jahiaFederationPlugin from '@jahia/vite-federation-plugin';
import viteConfig from './vite.config';

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

const pluginNames = config => config.plugins.flat().map(plugin => plugin?.name);

describe('Vite configuration', () => {
    test('builds with the Jahia federation plugin, and tests without it', () => {
        expect(pluginNames(viteConfig({mode: 'production', command: 'build'}))).toContain('jahia-federation-plugin');
        expect(pluginNames(viteConfig({mode: 'test', command: 'serve'}))).not.toContain('jahia-federation-plugin');
    });

    test('compiles JSX with the automatic runtime, so it imports react/jsx-runtime', () => {
        const [jahiaPlugin] = jahiaFederationPlugin({exposes: {'./init': './src/javascript/init.js'}});

        expect(jahiaPlugin.config({build: {}}).esbuild).toMatchObject({jsx: 'automatic'});
    });

    test('declares react as a peer, so the host shares react/jsx-runtime and react/jsx-dev-runtime', () => {
        expect(packageJson.peerDependencies).toHaveProperty('react');
        expect(packageJson.dependencies).not.toHaveProperty('react');
    });
});
