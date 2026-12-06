import { createWorkerManager, setWorkerFactory } from './index';
import { initialize as initializeWorker } from 'monaco-editor/editor/editor.worker';

// The real editor worker expects a worker scope; the test checks only that the vendored worker
// hands its factory to it.
vi.mock('monaco-editor/editor/editor.worker', () => ({ initialize: vi.fn() }));

const fakeMonaco = () => {
    const webWorker = { dispose: vi.fn(), withSyncedResources: vi.fn(() => Promise.resolve('proxy')) };
    return { webWorker, monaco: { editor: { createWebWorker: vi.fn(() => webWorker) } } };
};

describe('monaco-worker-manager replacement', () => {
    let worker;

    beforeEach(() => {
        worker = { postMessage: vi.fn() };
        globalThis.MonacoEnvironment = { getWorker: vi.fn(() => worker) };
    });

    afterEach(() => {
        delete globalThis.MonacoEnvironment;
        setWorkerFactory(undefined);
    });

    it('hands Monaco the worker itself, as the 0.55+ createWebWorker expects', async () => {
        const { monaco } = fakeMonaco();
        const manager = createWorkerManager(monaco, { label: 'yaml', moduleId: 'monaco-yaml/yaml.worker', createData: { a: 1 } });

        await expect(manager.getWorker('inmemory://model/1')).resolves.toBe('proxy');

        expect(globalThis.MonacoEnvironment.getWorker).toHaveBeenCalledWith('workerMain.js', 'yaml');
        const options = monaco.editor.createWebWorker.mock.calls[0][0];
        // Passing {label, moduleId, createData} instead silently falls back to a main-thread
        // worker without the YAML service.
        expect(Object.keys(options)).toEqual(['worker']);
        await expect(options.worker).resolves.toBe(worker);
        expect(worker.postMessage.mock.calls).toEqual([['ignore'], [{ a: 1 }]]);
        manager.dispose();
    });

    it('starts the worker from the registered factory, whoever set MonacoEnvironment', async () => {
        // Another module bundling Monaco may own the global: its workers speak its Monaco version.
        const ownWorker = { postMessage: vi.fn() };
        const factory = vi.fn(() => ownWorker);
        setWorkerFactory(factory);
        const { monaco } = fakeMonaco();
        const manager = createWorkerManager(monaco, { label: 'yaml', createData: { a: 1 } });

        await manager.getWorker();

        expect(factory).toHaveBeenCalledWith('yaml');
        expect(globalThis.MonacoEnvironment.getWorker).not.toHaveBeenCalled();
        await expect(monaco.editor.createWebWorker.mock.calls[0][0].worker).resolves.toBe(ownWorker);
        expect(ownWorker.postMessage.mock.calls).toEqual([['ignore'], [{ a: 1 }]]);
        manager.dispose();
    });

    it('starts the worker once, and again with new create data', async () => {
        const { monaco, webWorker } = fakeMonaco();
        const manager = createWorkerManager(monaco, { label: 'yaml', createData: { a: 1 } });

        await manager.getWorker();
        await manager.getWorker();
        expect(monaco.editor.createWebWorker).toHaveBeenCalledTimes(1);

        manager.updateCreateData({ a: 2 });
        expect(webWorker.dispose).toHaveBeenCalledTimes(1);
        await manager.getWorker();
        expect(monaco.editor.createWebWorker).toHaveBeenCalledTimes(2);
        await monaco.editor.createWebWorker.mock.calls[1][0].worker;
        expect(worker.postMessage).toHaveBeenLastCalledWith({ a: 2 });

        manager.dispose();
        expect(() => manager.getWorker()).toThrow('Worker manager has been disposed');
    });

    it('stops an idle worker', async () => {
        vi.useFakeTimers();
        try {
            const { monaco, webWorker } = fakeMonaco();
            const manager = createWorkerManager(monaco, { label: 'yaml', interval: 10, stopWhenIdleFor: 50 });
            manager.getWorker();

            vi.advanceTimersByTime(100);

            expect(webWorker.dispose).toHaveBeenCalledTimes(1);
            manager.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('is what the unit tests resolve monaco-worker-manager to', async () => {
        expect(await import('monaco-worker-manager')).toBe(await import('./index'));
    });

    it('is what monaco-worker-manager/worker resolves to, and starts the worker on the first message', async () => {
        const worker = await import('monaco-worker-manager/worker');
        expect(worker).toBe(await import('./worker'));

        const create = vi.fn(() => ({}));
        worker.initialize(create);
        self.onmessage?.(new MessageEvent('message'));

        expect(initializeWorker).toHaveBeenCalledTimes(1);
        self.onmessage = null;
    });
});
