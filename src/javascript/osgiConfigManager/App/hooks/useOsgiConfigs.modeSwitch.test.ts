import { renderHook, act } from '@testing-library/react-hooks';
import { useOsgiConfigs } from './useOsgiConfigs';
import { osgiService } from '../api/osgiService';

// Switching to raw mode regenerates the text from the visual properties. Before the file has
// loaded those properties are empty, so a quick switch showed an empty editor, and saving it
// then wiped the file. The switch is therefore refused until the load has finished.

vi.mock('../api/osgiService');
vi.mock('./useToast', () => ({
    useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() })
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key })
}));

const deferred = () => {
    let resolve;
    const promise = new Promise(r => {
        resolve = r;
    });
    return { promise, resolve };
};

describe('useOsgiConfigs — editor mode switch while a file loads', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(osgiService.getPreference).mockImplementation(key =>
            Promise.resolve(key === 'osgiEditorMode' ? { value: 'visual' } : {}));
        vi.mocked(osgiService.setPreference).mockResolvedValue({});
        vi.mocked(osgiService.getAll).mockResolvedValue({ files: [{ name: 'a.cfg' }] });
    });

    it('ignores a switch to raw mode until the file has loaded, then builds it from the file', async () => {
        const read = deferred();
        vi.mocked(osgiService.read).mockReturnValue(read.promise);

        const { result, waitFor } = renderHook(() => useOsgiConfigs());
        await waitFor(() => expect(result.current.isRawMode).toBe(false));
        act(() => {
            result.current.selectFile({ name: 'a.cfg' });
        });
        expect(result.current.loadingFile).toBe(true);

        await act(async () => {
            await result.current.handleSetEditorMode('raw');
        });
        expect(result.current.isRawMode).toBe(false);
        expect(osgiService.setPreference).not.toHaveBeenCalledWith('osgiEditorMode', expect.anything());

        await act(async () => {
            read.resolve({ data: { rawContent: 'password = kept\n', properties: [] } });
            await read.promise;
        });
        expect(result.current.loadingFile).toBe(false);

        await act(async () => {
            await result.current.handleSetEditorMode('raw');
        });
        expect(result.current.isRawMode).toBe(true);
        expect(result.current.rawContent).toContain('password = kept');
        expect(osgiService.setPreference).toHaveBeenCalledWith('osgiEditorMode', 'raw');
    });

    it('abandons a switch when another file starts loading before it completes', async () => {
        vi.mocked(osgiService.read).mockResolvedValueOnce({ data: { rawContent: 'password = first\n', properties: [] } });
        const { result, waitFor } = renderHook(() => useOsgiConfigs());
        await waitFor(() => expect(result.current.isRawMode).toBe(false));
        await act(async () => {
            result.current.selectFile({ name: 'a.cfg' });
        });
        expect(result.current.loadingFile).toBe(false);

        const secondRead = deferred();
        vi.mocked(osgiService.read).mockReturnValueOnce(secondRead.promise);
        await act(async () => {
            const switching = result.current.handleSetEditorMode('raw');
            result.current.selectFile({ name: 'b.cfg' });
            await switching;
        });
        expect(result.current.isRawMode).toBe(false);

        await act(async () => {
            secondRead.resolve({ data: { rawContent: 'token = second\n', properties: [] } });
            await secondRead.promise;
        });
        expect(result.current.rawContent).toBe('token = second\n');
    });

    it('refuses the switch from the save until the file has been read again', async () => {
        vi.mocked(osgiService.save).mockResolvedValue({});
        vi.mocked(osgiService.read).mockResolvedValue({ data: { rawContent: 'alpha = 1\n', properties: [] } });
        const { result } = renderHook(() => useOsgiConfigs());
        await act(async () => {
            result.current.selectFile({ name: 'a.cfg' });
        });
        await act(async () => {
            await result.current.handleSetEditorMode('raw');
        });
        expect(result.current.isRawMode).toBe(true);

        act(() => {
            result.current.handleRawUpdate('alpha = 2\n');
        });
        await act(async () => {
            await result.current.handleSave();
        });

        // The refresh after the save lists the files first: hold it there.
        const listing = deferred();
        vi.mocked(osgiService.getAll).mockReturnValueOnce(listing.promise);
        vi.mocked(osgiService.read).mockResolvedValue({ data: { rawContent: 'alpha = 2\n', properties: [] } });
        await act(async () => {
            result.current.diffConfig.onConfirm();
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(osgiService.save).toHaveBeenCalled();
        expect(result.current.loadingFile).toBe(true);

        await act(async () => {
            await result.current.handleSetEditorMode('visual');
        });
        expect(result.current.isRawMode).toBe(true);

        await act(async () => {
            listing.resolve({ files: [{ name: 'a.cfg' }] });
            await listing.promise;
        });
        await act(async () => {
            await Promise.resolve();
        });
        expect(result.current.loadingFile).toBe(false);

        await act(async () => {
            await result.current.handleSetEditorMode('visual');
        });
        expect(result.current.isRawMode).toBe(false);
    });
});
