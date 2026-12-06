import { fileURLToPath } from "node:url";
import { build, defineConfig, type Alias, type Plugin } from "vite";
import jahiaFederationPlugin from "@jahia/vite-federation-plugin";
import sbom from "rollup-plugin-sbom";

const outDir = "src/main/resources/javascript/apps";
const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// monaco-yaml's monaco-worker-manager 2.0.1 does not work with Monaco 0.55+: its worker
// import fails the build and its createWebWorker call silently loses the YAML service.
// See src/javascript/vendor/monaco-worker-manager/index.ts.
export const alias: Alias[] = [
  {
    find: /^monaco-worker-manager$/,
    replacement: fromRoot("./src/javascript/vendor/monaco-worker-manager/index.ts"),
  },
  {
    find: /^monaco-worker-manager\/worker$/,
    replacement: fromRoot("./src/javascript/vendor/monaco-worker-manager/worker.ts"),
  },
];

// The Monaco workers that utils/monacoWorkers.ts starts by their fixed URL, as classic workers.
const workers = {
  "yaml.worker": fromRoot("./node_modules/monaco-yaml/yaml.worker.js"),
  "editor.worker": fromRoot("./node_modules/monaco-editor/esm/vs/editor/editor.worker.js"),
};

// Builds each worker as one self-contained IIFE file next to the remote, once the remote is built.
const monacoWorkers = (): Plugin => ({
  name: "osgi-config-manager-monaco-workers",
  apply: "build",
  async closeBundle() {
    for (const [name, entry] of Object.entries(workers)) {
      await build({
        configFile: false,
        logLevel: "warn",
        resolve: { alias },
        define: { "process.env.NODE_ENV": JSON.stringify("production") },
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          lib: {
            entry,
            formats: ["iife"],
            name: name.replace(".", "_"),
            fileName: () => `${name}.js`,
          },
        },
      });
    }
  },
});

// The module's own code compiles JSX to React.createElement: a source file that imports
// react/jsx-runtime fails the build. Bundled libraries, such as Moonstone, are not checked: the
// federation plugin shares react/jsx-runtime from the host react, and they import it from there.
const sourceDir = fromRoot("./src/javascript/");
const noJsxRuntime = (): Plugin => ({
  name: "osgi-config-manager-no-jsx-runtime",
  apply: "build",
  enforce: "post",
  transform(code, id) {
    if (id.startsWith(sourceDir) && /react\/jsx-(dev-)?runtime/.test(code)) {
      this.error(`${id} imports react/jsx-runtime: keep the classic JSX runtime`);
    }
  },
});

export default defineConfig({
  resolve: { alias },
  // Classic runtime: JSX compiles to React.createElement, which resolves against the shared React.
  oxc: { jsx: { runtime: "classic" } },
  build: {
    outDir,
    emptyOutDir: true,
  },
  plugins: [
    jahiaFederationPlugin({
      exposes: {
        "./init": "./src/javascript/init.ts",
      },
    }),
    sbom({ specVersion: "1.4", rootComponentType: "library", outDir: "bom" }),
    noJsxRuntime(),
    monacoWorkers(),
  ],
});
