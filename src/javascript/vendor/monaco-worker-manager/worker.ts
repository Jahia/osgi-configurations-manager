/**
 * @license MIT
 * Based on monaco-worker-manager 2.0.1, Copyright © 2022 Remco Haszing.
 * Distributed under the MIT License; see LICENSE.md in this folder.
 */

// Worker half of the monaco-worker-manager replacement (see index.ts); imported by monaco-yaml's
// yaml.worker.js. 2.0.1 imported 'monaco-editor/esm/vs/editor/editor.worker.js', a path the exports
// map of Monaco 0.53+ no longer resolves; 'monaco-editor/editor/editor.worker' is the same file
// through that map.
import {initialize as initializeWorker} from 'monaco-editor/editor/editor.worker';

/**
 * Create a web worker proxy.
 *
 * @param fn - The function that creates the web worker.
 */
export function initialize(fn: (ctx: unknown, createData: unknown) => object) {
    // The first message only starts the handshake; initializeWorker reads the create data from
    // the second one (see createWorker in index.ts).
    self.onmessage = () => {
        initializeWorker((ctx: unknown, createData: unknown) => Object.create(fn(ctx, createData)));
    };
}
