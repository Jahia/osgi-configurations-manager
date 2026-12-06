// Starts the Monaco workers this module ships (built by vite.config.ts as yaml.worker.js and editor.worker.js).
// They are built against this module's own Monaco, so they must never be swapped for the workers
// of another module that also bundles Monaco: the worker protocol changes between Monaco versions.
export const MODULE_APPS_PATH = '/modules/osgi-configurations-manager/javascript/apps/';

export const ownMonacoWorkerUrl = (label: string) => {
    const basePath = (window.contextJsParameters?.contextPath || '') + MODULE_APPS_PATH;
    return basePath + (label === 'yaml' ? 'yaml.worker.js' : 'editor.worker.js');
};

export const createOwnMonacoWorker = (label: string) => new Worker(ownMonacoWorkerUrl(label));
