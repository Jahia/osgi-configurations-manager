import { vi } from 'vitest';
import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react';
import * as monaco from 'monaco-editor'; // resolves to jest-mocks/monaco-editor.js
import { TabFocus } from 'monaco-editor/editor/browser/config/tabFocus.js'; // jest-mocks/monaco-tabFocus.js
import { MonacoEditor } from './MonacoEditor';
import { osgiService } from '../api/osgiService';
import { forgetKnownPlaintexts, lookupKnownPlaintext, rememberPlaintext } from '../utils/cryptoTree';
import { createWorkerManager } from '../../../vendor/monaco-worker-manager';

// S42 (G25): with the Monaco stub in place, the editor mounts in jsdom, receives the raw content,
// and its change listener wires back to onChange. Deep Monaco behaviour (highlighting, markers,
// Visual<->Raw preservation in a real browser) is asserted by Cypress (S50).

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key) => key })
}));

vi.mock('../api/osgiService');

const mockToast = { error: vi.fn(), warning: vi.fn(), success: vi.fn() };
vi.mock('../hooks/useToast', () => ({
    useToast: () => mockToast
}));

// Keep moonstone + AppChrome out of the way: this test is about the editor value contract.
// Tooltip renders only its child, so a button stays the wrapper's direct child.
// Vitest awaits the factory and checks each name with `in`: the stub is no thenable, and has every name.
vi.mock('@jahia/moonstone', () => new Proxy({}, {
    has: (target, name) => name !== 'then',
    get: (target, name) => {
        if (name === 'then' || typeof name === 'symbol') {
            return undefined;
        }
        return name === 'Tooltip' ? ({children}) => children : (props) => <div {...props} />;
    }
}));
vi.mock('./AppChrome', () => ({
    CHROME_TOKENS: {},
    PANEL_ACTIONS_STYLE: {},
    // Undefined, as Jest left a name the factory did not return; Vitest needs it declared
    VISUALLY_HIDDEN_STYLE: undefined
}));

/** Mounts the editor on one line of raw content and returns the toolbar buttons plus edit spy. */
const mountLine = (line) => {
    const utils = render(<MonacoEditor value={line} language="properties" filename="secrets.cfg" onChange={vi.fn()} />);
    const editor = monaco.__getLastEditor();
    editor.getModel().getLineContent = () => line;
    editor.executeEdits = vi.fn();
    // The moonstone Button is stubbed as a div carrying the onClick, inside the data-cy wrapper.
    const button = dataCy => utils.container.querySelector(`[data-cy="${dataCy}"] > div`);
    return { editor, encrypt: button('raw-editor-encrypt'), decrypt: button('raw-editor-decrypt') };
};

describe('MonacoEditor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        forgetKnownPlaintexts();
    });

    it('passes the raw content into the editor on mount', () => {
        render(<MonacoEditor value="alpha.key = alpha value" language="properties" onChange={vi.fn()} />);
        expect(monaco.__getLastEditor().getValue()).toBe('alpha.key = alpha value');
    });

    it('propagates editor changes to onChange', () => {
        const onChange = vi.fn();
        render(<MonacoEditor value="alpha.key = alpha value" language="properties" onChange={onChange} />);

        // simulate the user typing new content in the editor
        monaco.__getLastEditor().__fireChange('beta.key = beta value');

        expect(onChange).toHaveBeenCalledWith('beta.key = beta value');
    });

    // Monaco takes Tab to indent: without a visible way out, a keyboard user was trapped (2.1.2).
    describe('Tab focus mode', () => {
        const toggle = container => container.querySelector('[data-cy="raw-editor-tab-focus"] > div');

        afterEach(() => act(() => TabFocus.setTabFocusMode(false)));

        it('names the editor with the way to make Tab leave it', () => {
            render(<MonacoEditor value="" language="properties" onChange={vi.fn()} />);
            expect(monaco.__getLastEditor().__options.ariaLabel).toBe('editor.rawEditorLabel');
        });

        it('switches Tab to moving the focus from the toolbar, as a pressed toggle', () => {
            const { container } = render(<MonacoEditor value="" language="properties" onChange={vi.fn()} />);
            expect(toggle(container).getAttribute('aria-pressed')).toBe('false');
            expect(toggle(container).getAttribute('variant')).toBe('ghost');

            fireEvent.click(toggle(container));

            expect(TabFocus.getTabFocusMode()).toBe(true);
            expect(toggle(container).getAttribute('aria-pressed')).toBe('true');
            // The state is drawn too, not only exposed: aria-pressed alone left the button unchanged.
            expect(toggle(container).getAttribute('variant')).toBe('default');
        });

        it('follows the mode when Monaco changes it itself (Ctrl+M)', () => {
            const { container } = render(<MonacoEditor value="" language="properties" onChange={vi.fn()} />);

            act(() => TabFocus.setTabFocusMode(true));

            expect(toggle(container).getAttribute('aria-pressed')).toBe('true');
        });
    });

    describe('Encrypt / Decrypt buttons', () => {
        it('remembers the pair when encrypting a line, so the value stays readable before the save', async () => {
            osgiService.encrypt.mockResolvedValue({ encryptedValue: 'ENC(fresh)' });
            const { editor, encrypt } = mountLine('token = clear-value');

            fireEvent.click(encrypt);

            await waitFor(() => expect(editor.executeEdits).toHaveBeenCalledTimes(1));
            expect(osgiService.encrypt).toHaveBeenCalledWith('clear-value', 'secrets.cfg');
            expect(editor.executeEdits.mock.calls[0][1][0].text).toBe('ENC(fresh)');
            expect(lookupKnownPlaintext('ENC(fresh)')).toBe('clear-value');
        });

        it('decrypts a ciphertext this page produced without asking the server', async () => {
            // Not in the saved file yet: the file-bound server decryption would refuse it.
            rememberPlaintext('ENC(fresh)', 'clear-value');
            const { editor, decrypt } = mountLine('token = ENC(fresh)');

            fireEvent.click(decrypt);

            await waitFor(() => expect(editor.executeEdits).toHaveBeenCalledTimes(1));
            expect(osgiService.decrypt).not.toHaveBeenCalled();
            expect(editor.executeEdits.mock.calls[0][1][0].text).toBe('clear-value');
            expect(mockToast.error).not.toHaveBeenCalled();
        });

        it('asks the server for a saved ciphertext, bound to the file, and remembers the answer', async () => {
            osgiService.decrypt.mockResolvedValue({ decryptedValue: 'from-disk' });
            const { editor, decrypt } = mountLine('token = ENC(disk)');

            fireEvent.click(decrypt);

            await waitFor(() => expect(editor.executeEdits).toHaveBeenCalledTimes(1));
            expect(osgiService.decrypt).toHaveBeenCalledWith('ENC(disk)', 'secrets.cfg');
            expect(editor.executeEdits.mock.calls[0][1][0].text).toBe('from-disk');
            expect(lookupKnownPlaintext('ENC(disk)')).toBe('from-disk');
        });

        it('says so when the server refuses the value instead of doing nothing', async () => {
            osgiService.decrypt.mockRejectedValue(new Error('Encrypted value does not belong to secrets.cfg'));
            const { editor, decrypt } = mountLine('token = ENC(elsewhere)');

            fireEvent.click(decrypt);

            await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('notification.decryptRefused'));
            expect(editor.executeEdits).not.toHaveBeenCalled();
        });

        it('says so when the server hands the value back undecrypted', async () => {
            // Encrypted with another instance's secret: returned unchanged rather than failing.
            osgiService.decrypt.mockResolvedValue({ decryptedValue: 'ENC(foreign)' });
            const { editor, decrypt } = mountLine('token = ENC(foreign)');

            fireEvent.click(decrypt);

            await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith('notification.decryptRefused'));
            expect(editor.executeEdits).not.toHaveBeenCalled();
            expect(lookupKnownPlaintext('ENC(foreign)')).toBeUndefined();
        });

        it('warns when the current line holds no ENC(...) value', async () => {
            const { editor, decrypt } = mountLine('token = clear-value');

            fireEvent.click(decrypt);

            await waitFor(() => expect(mockToast.warning).toHaveBeenCalledWith('notification.decryptNoValue'));
            expect(osgiService.decrypt).not.toHaveBeenCalled();
            expect(editor.executeEdits).not.toHaveBeenCalled();
        });
    });

    describe('masking of secrets', () => {
        const toggle = container => container.querySelector('[data-cy="raw-editor-toggle-secrets"]');
        const masked = () => monaco.__getLastEditor().__decorations.map(d => [d.range.startLineNumber, d.range.startColumn, d.range.endColumn]);

        it('masks the value of a secret, a Password attribute and nothing else', () => {
            const text = 'url = https://x\npassword = s3cret\ncredential = abc\nuser = me';
            render(<MonacoEditor value={text} language="properties" filename="db.cfg" onChange={vi.fn()}
                metatypeDefinition={{ properties: [{ id: 'credential', type: 'password' }] }} />);

            expect(masked()).toEqual([[2, 12, 18], [3, 14, 17]]);
            expect(monaco.__getLastEditor().__decorations[0].options.inlineClassName).toBe('ocm-masked-secret');
        });

        it('shows the values with the toolbar button, and masks them again', () => {
            const { container } = render(<MonacoEditor value={'password = s3cret'} language="properties" filename="db.cfg" onChange={vi.fn()} />);
            expect(toggle(container).getAttribute('data-state')).toBe('masked');

            fireEvent.click(toggle(container).firstChild);
            expect(toggle(container).getAttribute('data-state')).toBe('visible');
            expect(masked()).toEqual([]);

            fireEvent.click(toggle(container).firstChild);
            expect(masked()).toEqual([[1, 12, 18]]);
        });

        it('follows the edits: a secret typed in the editor is masked at once', () => {
            render(<MonacoEditor value={'url = https://x'} language="properties" filename="db.cfg" onChange={vi.fn()} />);
            expect(masked()).toEqual([]);

            monaco.__getLastEditor().__fireChange('url = https://x\ntoken = typed');
            expect(masked()).toEqual([[2, 9, 14]]);
        });

        it('masks the secrets of a YAML file too', () => {
            render(<MonacoEditor value={'server:\n  password: s3cret'} language="yaml" filename="db.yml" onChange={vi.fn()} />);
            expect(masked()).toEqual([[2, 13, 19]]);
        });
    });
});

describe('MonacoEditor YAML worker', () => {
    let OriginalWorker;

    beforeEach(() => {
        OriginalWorker = global.Worker;
        global.Worker = vi.fn(function (url) {
            this.url = url;
            this.postMessage = vi.fn();
        });
    });

    afterEach(() => {
        global.Worker = OriginalWorker;
    });

    it('starts its own yaml.worker.js even when another module set MonacoEnvironment first', async () => {
        // Loading MonacoEditor registered the factory; a later MonacoEnvironment must not win.
        const previous = window.MonacoEnvironment;
        const foreignGetWorker = vi.fn();
        window.MonacoEnvironment = { getWorker: foreignGetWorker };
        const createWebWorker = vi.fn(() => ({ dispose: vi.fn(), withSyncedResources: vi.fn() }));
        const manager = createWorkerManager({ editor: { createWebWorker } }, { label: 'yaml', createData: {} });
        try {
            manager.getWorker();
            const worker = await createWebWorker.mock.calls[0][0].worker;

            expect(worker.url).toBe('/modules/osgi-configurations-manager/javascript/apps/yaml.worker.js');
            expect(foreignGetWorker).not.toHaveBeenCalled();
        } finally {
            manager.dispose();
            window.MonacoEnvironment = previous;
        }
    });
});
