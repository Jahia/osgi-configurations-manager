/**
 * Guards the classic JSX runtime on both sides of the module.
 *
 * Babel 8 changed @babel/preset-react's default runtime from "classic" to "automatic", compiling
 * JSX into imports of react/jsx-runtime. Jahia's app-shell shares React as a module-federation
 * singleton and does not share that subpath, so a bundle built that way dies in the browser on
 * first render. The build, tsc and Jest all passed while it happened: only the e2e run showed it.
 *
 * Jest compiles JSX through babel.config.cjs, and the bundle through the Vite JSX transform. The
 * build itself fails when a chunk imports react/jsx-runtime (vite.config.ts, noJsxRuntime). These
 * tests read both configurations, so a change to either one fails here before a build.
 */

const fs = require('fs');
const path = require('path');
const babelConfig = require('./babel.config.cjs');

const presetOptions = (config, presetName) => {
    const entry = config.presets.find(p => Array.isArray(p) && p[0] === presetName);
    return entry ? entry[1] : undefined;
};

describe('JSX runtime configuration', () => {
    test('Babel pins the classic JSX runtime for Jest', () => {
        expect(presetOptions(babelConfig, '@babel/preset-react')).toMatchObject({ runtime: 'classic' });
    });

    test('Vite pins the classic JSX runtime and checks the bundle for react/jsx-runtime', () => {
        const viteConfig = fs.readFileSync(path.join(__dirname, 'vite.config.ts'), 'utf8');

        expect(viteConfig).toMatch(/oxc:\s*\{\s*jsx:\s*\{\s*runtime:\s*'classic'\s*\}\s*\}/);
        expect(viteConfig).toMatch(/noJsxRuntime\(\)/);
    });
});
