import { vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CfgMetatypePropertyDialog } from './CfgMetatypePropertyDialog';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key) => key })
}));

describe('CfgMetatypePropertyDialog accessibility', () => {
    const baseProps = {
        properties: [{ id: 'foo.bar', type: 'String' }],
        existingKeys: new Set(),
        onClose: vi.fn(),
        onSelectMetatypeProperty: vi.fn(),
        onCreateCustomProperty: vi.fn()
    };

    it('renders nothing when closed', () => {
        render(<CfgMetatypePropertyDialog open={false} {...baseProps} />);
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('is a labelled dialog with keyboard-operable options and closes on Escape', () => {
        const onClose = vi.fn();
        render(<CfgMetatypePropertyDialog open={true} {...baseProps} onClose={onClose} />);

        const dialog = screen.getByRole('dialog');
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        expect(screen.getByRole('dialog', { name: 'editor.metatype.cfgPicker.title' })).toBe(dialog);
        expect(dialog.getAttribute('aria-describedby')).toBe(screen.getByText('editor.metatype.cfgPicker.description').id);
        // Each option is named by its property id and described by the rest.
        const option = screen.getByRole('button', { name: 'foo.bar' });
        expect(document.getElementById(option.getAttribute('aria-describedby')).textContent).toContain('editor.metatype.type');
        screen.getByRole('button', { name: 'modal.close' });
        // The list is named by the number of matches above it.
        screen.getByRole('list', { name: 'editor.metatype.cfgPicker.countOne' });
        // Nothing to add yet: no section over an empty space.
        expect(screen.queryByText('editor.metatype.cfgPicker.customTitle')).toBeNull();
        // The visible count is not live: a settled copy is, so it is not said at every key.
        expect(document.querySelector('[data-cy="cfg-metatype-property-count"]')?.getAttribute('aria-hidden')).toBe('true');

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalled();
    });

    // autoFocus took the focus before the dialog recorded the opener, so it fell to <body> on close.
    it('focuses the search field, labelled visibly, and gives the focus back to the opener on close', async () => {
        const opener = document.createElement('button');
        document.body.append(opener);
        opener.focus();

        const { rerender } = render(<CfgMetatypePropertyDialog open={true} {...baseProps} />);
        const field = screen.getByRole('textbox', { name: 'editor.metatype.cfgPicker.searchLabel' });
        await waitFor(() => expect(document.activeElement).toBe(field));
        expect(field.getAttribute('aria-describedby')).toBe(screen.getByText('editor.metatype.cfgPicker.customDescription').id);
        expect(field.getAttribute('autocomplete')).toBe('off');

        rerender(<CfgMetatypePropertyDialog open={false} {...baseProps} />);
        await waitFor(() => expect(document.activeElement).toBe(opener));
        opener.remove();
    });

    it('says the number of matches once the typing settles', async () => {
        render(<CfgMetatypePropertyDialog open={true} {...baseProps} />);
        const live = () => Array.from(document.querySelectorAll('[role="status"]')).map(region => region.textContent).join('|');
        expect(live()).not.toContain('editor.metatype.cfgPicker.count');

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'foo' } });
        await waitFor(() => expect(live()).toContain('editor.metatype.cfgPicker.count'));
    });

    // The same Enter activated Add Property again once the focus was back on it.
    it('adds the Metatype property matching the typed id on Enter, and stops the key there', () => {
        const onClose = vi.fn();
        const onSelectMetatypeProperty = vi.fn();
        render(<CfgMetatypePropertyDialog open={true} {...baseProps} onClose={onClose} onSelectMetatypeProperty={onSelectMetatypeProperty} />);

        const field = screen.getByRole('textbox');
        fireEvent.change(field, { target: { value: 'foo.bar' } });
        // The button says which kind of property it adds.
        screen.getByRole('button', { name: 'editor.metatype.cfgPicker.metatypeAction' });
        const notCancelled = fireEvent.keyDown(field, { key: 'Enter' });

        expect(notCancelled).toBe(false);
        expect(onSelectMetatypeProperty).toHaveBeenCalledWith(baseProps.properties[0]);
        expect(onClose).toHaveBeenCalled();
    });

    // The error looked at the typed text, the button at the Metatype id it resolves to: typing an
    // existing property in another case said nothing and offered to add it again.
    it('flags a Metatype property already in the file, whatever case it is typed in', () => {
        const onClose = vi.fn();
        render(<CfgMetatypePropertyDialog open={true} {...baseProps} existingKeys={new Set(['foo.bar'])} onClose={onClose} />);

        const field = screen.getByRole('textbox');
        fireEvent.change(field, { target: { value: 'FOO.BAR' } });
        fireEvent.keyDown(field, { key: 'Enter' });

        expect(onClose).not.toHaveBeenCalled();
        expect(field.getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByRole('button', { name: 'editor.metatype.cfgPicker.metatypeAction' }).disabled).toBe(true);
    });

    // Enter on a name that already exists closed the dialog without adding or saying anything.
    it('stays open and flags the field when the typed property already exists', () => {
        const onClose = vi.fn();
        const onCreateCustomProperty = vi.fn();
        render(<CfgMetatypePropertyDialog open={true} {...baseProps} existingKeys={new Set(['custom.key'])} onClose={onClose} onCreateCustomProperty={onCreateCustomProperty} />);

        const field = screen.getByRole('textbox');
        fireEvent.change(field, { target: { value: 'custom.key' } });
        fireEvent.keyDown(field, { key: 'Enter' });

        expect(onClose).not.toHaveBeenCalled();
        expect(onCreateCustomProperty).not.toHaveBeenCalled();
        expect(field.getAttribute('aria-invalid')).toBe('true');
        expect(field.getAttribute('aria-describedby')).toContain(screen.getByText('editor.metatype.cfgPicker.customAlreadyExists').id);
    });
});
