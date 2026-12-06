import { renderHook, act } from '@testing-library/react-hooks';
import { useOsgiConfigs } from './useOsgiConfigs';
import { osgiService } from '../api/osgiService';

// S32 (G18): handleRefreshFiles re-fetches the listing (and the selected file's content),
// honouring the deep-search mode. The dirty-guard confirm modal that precedes a refresh while
// there are unsaved edits is enforced at the App/header component layer (see Cypress
// 01-config-lifecycle "unsaved changes" guard), not inside this hook — noted for Stage 6.

vi.mock('../api/osgiService');
vi.mock('./useToast', () => ({
    useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() })
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key })
}));

describe('useOsgiConfigs — refresh', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(osgiService.getPreference).mockResolvedValue({});
        vi.mocked(osgiService.setPreference).mockResolvedValue({});
    });

    it('handleRefreshFiles re-calls getAll (shallow list mode)', async () => {
        vi.useFakeTimers();
        vi.mocked(osgiService.getAll).mockResolvedValue({ files: [{ name: 'a.cfg' }] });

        const { result } = renderHook(() => useOsgiConfigs());
        await act(async () => {
            vi.advanceTimersByTime(500);
            await Promise.resolve();
            await Promise.resolve();
        });
        const callsAfterMount = osgiService.getAll.mock.calls.length;

        await act(async () => {
            await result.current.handleRefreshFiles();
        });

        expect(osgiService.getAll.mock.calls.length).toBe(callsAfterMount + 1);
        // shallow mode => fetchFiles() defaults => getAll('', false)
        expect(osgiService.getAll).toHaveBeenLastCalledWith('', false);
        vi.useRealTimers();
    });

    it('handleRefreshFiles preserves deep-search mode (getAll(term, true))', async () => {
        vi.useFakeTimers();
        vi.mocked(osgiService.getAll).mockResolvedValue({ files: [] });

        const { result } = renderHook(() => useOsgiConfigs());
        await act(async () => {
            vi.advanceTimersByTime(500);
            await Promise.resolve();
            await Promise.resolve();
        });

        act(() => {
            result.current.setSearchTerm('token');
            result.current.setSearchInContent(true);
        });
        await act(async () => {
            vi.advanceTimersByTime(500);
            await Promise.resolve();
        });

        await act(async () => {
            await result.current.handleRefreshFiles();
        });

        expect(osgiService.getAll).toHaveBeenLastCalledWith('token', true);
        vi.useRealTimers();
    });

    it('handleRefreshFiles also re-reads the selected file content', async () => {
        vi.useFakeTimers();
        vi.mocked(osgiService.getAll).mockResolvedValue({ files: [{ name: 'a.cfg' }] });
        vi.mocked(osgiService.read).mockResolvedValue({ data: { rawContent: 'k=v', properties: [] } });

        const { result } = renderHook(() => useOsgiConfigs());
        await act(async () => {
            vi.advanceTimersByTime(500);
            await Promise.resolve();
            await Promise.resolve();
        });

        act(() => {
            result.current.setSelectedFile({ name: 'a.cfg' });
        });
        await act(async () => {
            await Promise.resolve();
        });
        vi.mocked(osgiService.read).mockClear();

        await act(async () => {
            await result.current.handleRefreshFiles();
        });

        expect(osgiService.read).toHaveBeenCalledWith('a.cfg');
        vi.useRealTimers();
    });
});
