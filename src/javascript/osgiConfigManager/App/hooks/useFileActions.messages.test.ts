import type { Mocked } from 'vitest';
import { renderHook } from '@testing-library/react-hooks';
import { waitFor } from '@testing-library/react';
import { useFileActions } from './useFileActions';
import { osgiService } from '../api/osgiService';

vi.mock('../api/osgiService');
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('./useToast', () => ({
    useToast: () => ({ success: toastSuccess, error: toastError, warning: vi.fn() })
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, options?: object) => (options ? `${key}:${JSON.stringify(options)}` : key) })
}));

const mockedService = osgiService as Mocked<typeof osgiService>;

const setup = () => {
    const setModalConfig = vi.fn();
    const { result } = renderHook(() => useFileActions({
        selectedFile: null,
        fetchFiles: vi.fn().mockResolvedValue(undefined),
        fetchFileContent: vi.fn().mockResolvedValue(undefined),
        selectFile: vi.fn(),
        setSelectedFile: vi.fn(),
        setModalConfig
    }));
    return { actions: result.current, setModalConfig };
};

describe('useFileActions messages', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    // "Toggled status for x" did not say whether the configuration was now on or off.
    it('says which state the configuration reached', async () => {
        mockedService.toggle.mockResolvedValue({} as any);
        const { actions } = setup();

        await actions.toggleFileStatus({ name: 'org.example.cfg.disabled', enabled: false } as any);
        await actions.toggleFileStatus({ name: 'org.example.cfg', enabled: true } as any);

        expect(toastSuccess.mock.calls.map(([message]) => message)).toEqual([
            'notification.enableSuccess:{"name":"org.example.cfg"}',
            'notification.disableSuccess:{"name":"org.example.cfg"}'
        ]);
    });

    it('reports a failed import as an import, without a doubled full stop', async () => {
        mockedService.getAll.mockRejectedValue(new Error('Access denied.'));
        const { actions } = setup();

        await actions.handleUploadFile(new File(['a = b\n'], 'org.example.cfg'));

        await waitFor(() => expect(toastError).toHaveBeenCalledWith('modal.error.import:{"error":"Access denied"}'));
    });

    // The danger button of the delete dialog read "OK".
    it('names the delete confirmation after the action', () => {
        const { actions, setModalConfig } = setup();

        actions.handleDeleteFile({ name: 'org.example.cfg' } as any);

        expect(setModalConfig.mock.calls[0][0].confirmLabel).toBe('modal.deleteFile.confirm');
    });
});
