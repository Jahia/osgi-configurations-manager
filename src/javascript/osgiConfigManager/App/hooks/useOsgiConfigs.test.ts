import { renderHook, act } from '@testing-library/react-hooks';
import { useOsgiConfigs } from './useOsgiConfigs';
import { osgiService } from '../api/osgiService';

// Mock the service
vi.mock('../api/osgiService');
vi.mock('./useToast', () => ({
    useToast: () => ({
        success: vi.fn(),
        error: vi.fn(),
        warning: vi.fn()
    })
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

describe('useOsgiConfigs', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(osgiService.getPreference).mockResolvedValue({});
        vi.mocked(osgiService.setPreference).mockResolvedValue({});
        vi.mocked(osgiService.decrypt).mockResolvedValue({});
        vi.mocked(osgiService.encrypt).mockResolvedValue({});
    });

    it('fetched files on mount', async () => {
        vi.useFakeTimers();
        vi.mocked(osgiService.getAll).mockResolvedValue({ files: [{ name: 'test.cfg' }], uiConfig: { visualFormattingControlsEnabled: false } });

        const { result } = renderHook(() => useOsgiConfigs());

        await act(async () => {
            vi.advanceTimersByTime(500);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(result.current.loadingFiles).toBe(false);
        expect(result.current.files).toEqual([{ name: 'test.cfg' }]);
        expect(osgiService.getAll).toHaveBeenCalled();
        vi.useRealTimers();
    });

    it('keeps visual formatting controls disabled and comments hidden by default', async () => {
        vi.useFakeTimers();
        vi.mocked(osgiService.getAll).mockResolvedValue({ files: [{ name: 'test.cfg' }], uiConfig: { visualFormattingControlsEnabled: false } });
        osgiService.getPreference
            .mockResolvedValueOnce({})
            .mockResolvedValueOnce({ value: 'true' })
            .mockResolvedValueOnce({ value: 'true' });

        const { result } = renderHook(() => useOsgiConfigs());

        await act(async () => {
            vi.advanceTimersByTime(500);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(result.current.visualFormattingControlsEnabled).toBe(false);
        expect(result.current.showComments).toBe(false);
        expect(result.current.showEmptyLines).toBe(false);
        vi.useRealTimers();
    });

    it('handleDeleteFile calls service and refreshes', async () => {
        vi.useFakeTimers();
        vi.mocked(osgiService.getAll).mockResolvedValue({ files: [] });
        vi.mocked(osgiService.delete).mockResolvedValue({});

        const { result } = renderHook(() => useOsgiConfigs());

        await act(async () => {
            vi.advanceTimersByTime(500);
            await Promise.resolve();
            await Promise.resolve();
        });

        // Simulate delete
        act(() => {
            result.current.handleDeleteFile({ name: 'test.cfg' });
        });

        expect(result.current.modalConfig).not.toBeNull();
        expect(result.current.modalConfig.type).toBe('confirm');

        // Execute the confirm callback
        await act(async () => {
            await result.current.modalConfig.onConfirm();
            await Promise.resolve();
        });

        expect(osgiService.delete).toHaveBeenCalledWith('test.cfg');

        // Refresh triggers fetch calls? fetchFiles logic:
        // handleDelete calls fetchFiles directly.
        // fetchFiles is NOT debounced directly, but the useEffect calls it with debounce.
        // Wait, handleDeleteFile calls `fetchFiles()` directly, which is `const fetchFiles = useCallback(...)`.
        // So it should be immediate.
        expect(osgiService.getAll).toHaveBeenCalledTimes(2); // Initial load + refresh
        vi.useRealTimers();
    });

    it('handleSave calls service', async () => {
        vi.mocked(osgiService.save).mockResolvedValue({});
        // Mock file content fetch
        vi.mocked(osgiService.read).mockResolvedValue({ data: { rawContent: 'foo = bar', properties: [] } });

        const { result } = renderHook(() => useOsgiConfigs());
        // Select a file to populate state
        act(() => {
            result.current.setSelectedFile({ name: 'test.cfg' });
        });

        // triggers fetchFileContent
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        await act(async () => {
            await result.current.handleSave();
        });

        expect(osgiService.save).toHaveBeenCalledWith(expect.objectContaining({
            action: 'save',
            filename: 'test.cfg'
        }));
    });
});
