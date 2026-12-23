// Vitest setup (was jest.setup.js)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom/vitest';

// Mock contextJsParameters which is used in osgiService
global.contextJsParameters = {
    contextPath: ''
};

// SUPPORT-646: jsdom lacks ResizeObserver, which MonacoEditor.jsx instantiates on mount.
if (typeof global.ResizeObserver === 'undefined') {
    global.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
}
