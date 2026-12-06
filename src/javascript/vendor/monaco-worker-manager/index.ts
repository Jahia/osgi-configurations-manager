/**
 * @license MIT
 * Based on monaco-worker-manager 2.0.1, Copyright © 2022 Remco Haszing.
 * Distributed under the MIT License; see LICENSE.md in this folder.
 */

// Replaces monaco-worker-manager 2.0.1 (unmaintained since 2022), which monaco-yaml uses to run
// its language service in a web worker. vite.config.ts aliases the package to this folder.
//
// Monaco 0.55 changed monaco.editor.createWebWorker: it now takes the Worker itself
// ({worker, host, keepIdleModels}) instead of {label, moduleId, createData}. Called the old way it
// does not fail: Monaco logs a warning and falls back to a worker on the main thread that has no
// YAML service, so validation, hover and completion silently stop
// (remcohaszing/monaco-worker-manager#3). This copy keeps the 2.0.1 API and lifecycle, and builds
// the worker the way Monaco does for its own languages (vs/internal/common/workers.js): ask
// MonacoEnvironment for it, then post a throwaway message and the create data, which worker.ts
// expects in that order.
//
// Unlike 2.0.1, the worker can come from a factory the host module registers with
// setWorkerFactory instead of from MonacoEnvironment. window.MonacoEnvironment is one slot for the
// whole page: every Jahia module that bundles Monaco reads it, and the first one to set it wins.
// When another module got there first, its getWorker handed this module a yaml.worker.js built
// against another Monaco, which answered without the YAML service ("Missing requestHandler or
// method: doValidation") and live validation stopped. Workers this module starts for itself must
// not depend on who claimed the global.

// The parts of Monaco this manager uses.
interface MonacoEnvironment {
    getWorker?: (workerId: string, label: string) => Worker | Promise<Worker>;
    getWorkerUrl?: (workerId: string, label: string) => string;
}

interface MonacoWebWorker {
    dispose(): void;
    withSyncedResources(resources: unknown[]): Promise<unknown>;
}

interface MonacoApi {
    editor: {createWebWorker(options: {worker: Promise<Worker>}): MonacoWebWorker};
}

type WorkerFactory = (label: string) => Worker | Promise<Worker>;

let workerFactory: WorkerFactory | undefined;

/**
 * Register the function that starts the worker for a label, used instead of MonacoEnvironment.
 *
 * @param factory - (label) => Worker | Promise<Worker>, or undefined to fall back to MonacoEnvironment.
 */
export function setWorkerFactory(factory: WorkerFactory | undefined) {
    workerFactory = factory;
}

const startWorker = (label: string): Worker | Promise<Worker> => {
    if (typeof workerFactory === 'function') {
        return workerFactory(label);
    }
    const environment = (globalThis as {MonacoEnvironment?: MonacoEnvironment}).MonacoEnvironment;
    if (typeof environment?.getWorker === 'function') {
        return environment.getWorker('workerMain.js', label);
    }
    if (typeof environment?.getWorkerUrl === 'function') {
        return new Worker(environment.getWorkerUrl('workerMain.js', label), {name: label, type: 'module'});
    }
    throw new Error('MonacoEnvironment.getWorker or MonacoEnvironment.getWorkerUrl must be defined');
};

const createWorker = (label: string, createData: unknown) => Promise.resolve(startWorker(label)).then(w => {
    w.postMessage('ignore');
    w.postMessage(createData);
    return w;
});

interface WorkerManagerOptions {
    createData?: unknown;
    interval?: number;
    label: string;
    moduleId?: string;
    stopWhenIdleFor?: number;
}

/**
 * Create a worker manager: starts the worker on first use and stops it after an idle period.
 *
 * @param monaco - The Monaco editor module.
 * @param options - {label, createData, interval, stopWhenIdleFor}; moduleId is accepted and ignored.
 * @returns The worker manager.
 */
export function createWorkerManager(monaco: MonacoApi, options: WorkerManagerOptions) {
    const {interval = 30_000, label, stopWhenIdleFor = 120_000} = options;
    let {createData} = options;
    let worker: MonacoWebWorker | undefined;
    let lastUsedTime = 0;
    let disposed = false;

    const stopWorker = () => {
        if (worker) {
            worker.dispose();
            worker = undefined;
        }
    };

    const intervalId = setInterval(() => {
        if (!worker) {
            return;
        }
        if (Date.now() - lastUsedTime > stopWhenIdleFor) {
            stopWorker();
        }
    }, interval);

    return {
        dispose() {
            disposed = true;
            clearInterval(intervalId);
            stopWorker();
        },

        getWorker(...resources: unknown[]) {
            if (disposed) {
                throw new Error('Worker manager has been disposed');
            }
            lastUsedTime = Date.now();
            if (!worker) {
                worker = monaco.editor.createWebWorker({worker: createWorker(label, createData)});
            }
            return worker.withSyncedResources(resources);
        },

        updateCreateData(newCreateData: unknown) {
            createData = newCreateData;
            stopWorker();
        }
    };
}
