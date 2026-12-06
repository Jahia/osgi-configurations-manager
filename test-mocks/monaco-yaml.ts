// jsdom-safe stand-in for `monaco-yaml` (see monaco-editor.ts). MonacoEditor.tsx calls
// configureMonacoYaml(monaco, options) at module load; the stub is a no-op.
export const configureMonacoYaml = () => ({ dispose: () => {} });
