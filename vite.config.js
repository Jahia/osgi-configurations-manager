import {fileURLToPath} from 'node:url';
import {build, defineConfig} from 'vite';
import jahiaFederationPlugin from '@jahia/vite-federation-plugin';
import sbom from 'rollup-plugin-sbom';

const resolvePath = file => fileURLToPath(new URL(file, import.meta.url));

const OUT_DIR = 'src/main/resources/javascript/apps';

/**
 * monaco-yaml's monaco-worker-manager 2.0.1 does not work with Monaco 0.55+: its worker import fails
 * the build and its createWebWorker call silently loses the YAML service.
 * See src/javascript/vendor/monaco-worker-manager/index.js.
 */
export const monacoWorkerManagerAliases = {
    'monaco-worker-manager': resolvePath('./src/javascript/vendor/monaco-worker-manager/index.js'),
    'monaco-worker-manager/worker': resolvePath('./src/javascript/vendor/monaco-worker-manager/worker.js')
};

const aliases = Object.entries(monacoWorkerManagerAliases).map(([name, replacement]) => ({
    find: new RegExp(`^${name}$`),
    replacement
}));

/**
 * The Monaco workers this module ships, with the fixed names src/javascript/osgiConfigManager/App/utils/monacoWorkers.js
 * loads them from. They are built against this module's own Monaco, as classic (IIFE) scripts.
 */
export const MONACO_WORKERS = {
    'yaml.worker': resolvePath('./node_modules/monaco-yaml/yaml.worker.js'),
    'editor.worker': resolvePath('./node_modules/monaco-editor/esm/vs/editor/editor.worker.js')
};

/** Builds each worker of MONACO_WORKERS into the output directory, once the module itself is built. */
const monacoWorkers = () => ({
    name: 'osgi-configurations-manager-monaco-workers',
    apply: 'build',
    async closeBundle() {
        for (const [name, input] of Object.entries(MONACO_WORKERS)) {
            // Sequential builds: each one writes to the same output directory
            // eslint-disable-next-line no-await-in-loop
            await build({
                configFile: false,
                logLevel: 'warn',
                resolve: {alias: aliases},
                define: {'process.env.NODE_ENV': JSON.stringify('production')},
                build: {
                    outDir: OUT_DIR,
                    emptyOutDir: false,
                    copyPublicDir: false,
                    sourcemap: true,
                    rolldownOptions: {
                        input,
                        output: {format: 'iife', entryFileNames: `${name}.js`, codeSplitting: false}
                    }
                }
            });
        }
    }
});

export default defineConfig(({mode}) => ({
    resolve: {alias: aliases},
    build: {
        outDir: OUT_DIR,
        // Monaco is large: the warning would only repeat it
        chunkSizeWarningLimit: 5000
    },
    // The federation plugin forces a production build of React, so Vitest runs without it
    plugins: mode === 'test' ? [] : [
        jahiaFederationPlugin({
            exposes: {
                './init': './src/javascript/init.js'
            }
        }),
        monacoWorkers(),
        sbom({specVersion: '1.4', rootComponentType: 'library', outDir: 'bom'})
    ],
    test: {
        environment: 'jsdom',
        globals: true,
        include: ['src/javascript/**/*.test.{js,jsx,ts,tsx}', '*.test.js'],
        exclude: ['**/node_modules/**', 'target/**', 'src/main/resources/javascript/apps/**'],
        setupFiles: ['./vitest.setup.js'],
        // Moonstone imports its stylesheet: processed by Vite (and stubbed below), as Jest mapped it
        server: {deps: {inline: ['@jahia/moonstone']}},
        alias: [
            {find: /^.*\.(css|less|scss|sass)$/, replacement: resolvePath('./jest-mocks/styleMock.js')},
            // SUPPORT-646: jsdom-safe stubs for the Monaco editor (S42/G25). The real editor
            // cannot run in jsdom; deep editor behaviour is covered by Cypress (S50).
            {find: /^monaco-editor$/, replacement: resolvePath('./jest-mocks/monaco-editor.js')},
            {find: /^monaco-editor\/editor\/browser\/config\/tabFocus\.js$/, replacement: resolvePath('./jest-mocks/monaco-tabFocus.js')},
            {find: /^monaco-yaml$/, replacement: resolvePath('./jest-mocks/monaco-yaml.js')}
        ],
        coverage: {
            provider: 'v8',
            // `yarn test --coverage` writes coverage/lcov.info, which SonarQube reads (pom.xml).
            include: ['src/javascript/**/*.{js,jsx,ts,tsx}'],
            exclude: ['src/javascript/**/*.test.*', 'src/javascript/vendor/**'],
            reporter: ['lcov', 'text-summary']
        }
    }
}));
