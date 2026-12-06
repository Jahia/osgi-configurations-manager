import '@testing-library/jest-dom/vitest';

// osgiService reads the context path from the global Jahia sets on the page.
(globalThis as Record<string, unknown>).contextJsParameters = {
    contextPath: ''
};

// SUPPORT-646: jsdom lacks ResizeObserver, which MonacoEditor instantiates on mount.
if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
}
