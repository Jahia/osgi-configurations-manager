import React from 'react';
import PropTypes from 'prop-types';
import {Button, Close, Modal, ModalBody, ModalFooter, ModalHeader} from '@jahia/moonstone';
import {useTranslation} from 'react-i18next';

/*
 * Every dialog of the module goes through the Moonstone Modal, with what it lacks for WCAG 2.2 AA
 * added here once. The Modal is the Moonstone version Jahia serves (shared through module
 * federation), so nothing below relies on a prop it would only pass to Floating UI.
 */

// Live regions stay out of inert: a message announced while a dialog is open (an error toast)
// would otherwise be silent. Only the regions themselves: the toast cards and their buttons, which
// Floating UI hides from screen readers, become inert too, so they cannot take the focus behind
// the dialog. Floating UI keeps only [aria-live] audible, so a page alert needs aria-live too.
const LIVE_REGION_SELECTOR = '[role="status"], [role="alert"], [aria-live]';
const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE']);
// Floating UI's own focus guards wrap Tab inside the dialog: inert, they would stop doing it.
const FOCUS_GUARD_ATTRIBUTE = 'data-floating-ui-focus-guard';

const keepsOutOfInert = element => SKIPPED_TAGS.has(element.tagName)
    || element.hasAttribute(FOCUS_GUARD_ATTRIBUTE)
    || element.hasAttribute('inert');

/**
 * Makes an element inert unless it is or holds a live region: then only its other children are.
 * Returns the elements it changed, so only those are restored.
 */
const inertAround = (element, changed) => {
    if (keepsOutOfInert(element)) {
        return;
    }
    if (element.matches(LIVE_REGION_SELECTOR)) {
        return;
    }
    if (element.querySelector(LIVE_REGION_SELECTOR)) {
        Array.from(element.children).forEach(child => inertAround(child, changed));
        return;
    }
    element.setAttribute('inert', '');
    changed.push(element);
};

/**
 * Makes the page behind the dialog inert while it is open. Floating UI only hides it from screen
 * readers (aria-hidden): Tab from the address bar, or F6, still reached the controls behind the
 * overlay. Walking up from the dialog, every sibling of each ancestor, live regions excepted.
 */
const useInertOutside = (dialog, isOpen) => {
    React.useEffect(() => {
        if (!isOpen || !dialog) {
            return undefined;
        }
        const changed = [];
        let node = dialog;
        while (node && node !== document.body && node.parentElement) {
            const current = node;
            Array.from(node.parentElement.children)
                .filter(sibling => sibling !== current)
                .forEach(sibling => inertAround(sibling, changed));
            node = node.parentElement;
        }
        return () => changed.forEach(element => element.removeAttribute('inert'));
    }, [dialog, isOpen]);
};

/**
 * The focus goes back to what opened the dialog when it closes (WCAG 2.4.3): a field focused on
 * opening is recorded by Floating UI as the element to return to, and the focus then fell to
 * <body>. The opener is read while rendering, before the Modal moves the focus in, and restored on
 * the next frame, so the Enter that closed the dialog does not activate the opener again.
 *
 * - resolveTarget, set by the action that closed the dialog, wins over the opener: a row deletion
 *   sends the focus to the row that remains. It also wins when Floating UI already put the focus
 *   back on the opener.
 * - skipReturn() leaves the focus where the closing action put it (a new row's value).
 */
export const useReturnFocus = isOpen => {
    const openerRef = React.useRef(null);
    const resolveTargetRef = React.useRef(null);
    const skipRef = React.useRef(false);
    if (isOpen && !openerRef.current && typeof document !== 'undefined') {
        openerRef.current = document.activeElement;
    }
    React.useEffect(() => {
        if (isOpen) {
            return;
        }
        const opener = openerRef.current;
        openerRef.current = null;
        const resolveTarget = resolveTargetRef.current;
        resolveTargetRef.current = null;
        const skip = skipRef.current;
        skipRef.current = false;
        if (!opener || skip) {
            return;
        }
        globalThis.requestAnimationFrame(() => {
            const active = document.activeElement;
            const focusIsLost = !active || active === document.body;
            const target = resolveTarget?.();
            if (target && (focusIsLost || active === opener)) {
                target.focus();
                return;
            }
            // Only if nothing else took the focus meanwhile (the file list, after a deletion).
            if (focusIsLost && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') {
                opener.focus();
            }
        });
    }, [isOpen]);
    return React.useMemo(() => ({
        setResolveTarget: resolveTarget => {
            resolveTargetRef.current = resolveTarget;
        },
        skipReturn: () => {
            skipRef.current = true;
        }
    }), []);
};

const COUNT_DELAY_MS = 400;

/**
 * A count said a moment after the last change, not at every key press (WCAG 4.1.3), and only once
 * the user changed something: said at opening, it cut off the dialog's own name.
 */
export const useSettledText = (text, isActive) => {
    const [settled, setSettled] = React.useState('');
    React.useEffect(() => {
        if (!isActive) {
            setSettled('');
            return undefined;
        }
        const timer = globalThis.setTimeout(() => setSettled(text), COUNT_DELAY_MS);
        return () => globalThis.clearTimeout(timer);
    }, [text, isActive]);
    return settled;
};

/**
 * The dialog's box. The Moonstone box has a fixed width (450 or 600px) and 80vh of height: at 320
 * CSS px its right edge was cut off, and at 400% zoom its header and footer left no room to the
 * body (WCAG 1.4.10, 2.4.11). It now fits the window and grows with its content, and the overlay
 * scrolls; centred while there is room, held at the top when there is not, so its top stays
 * reachable.
 */
const modalStyle = width => ({
    width: `min(${width}px, calc(100vw - 32px))`,
    maxWidth: 'calc(100vw - 32px)',
    maxHeight: 'none',
    position: 'relative',
    top: 'auto',
    alignSelf: 'start',
    margin: 'auto'
});

// The X is last in the DOM, so the dialog opens on its content, and drawn top right: the header
// keeps room for it, or a long title ran under it.
const HEADER_STYLE = {paddingRight: '56px'};
const CLOSE_BUTTON_STYLE = {
    position: 'absolute',
    top: 'var(--spacing-medium)',
    right: 'var(--spacing-medium)',
    zIndex: 1
};
// Older Moonstone footers are row-reverse, where Tab went right to left, against the order the
// buttons are read in (WCAG 2.4.3). The footer's children come in the order they are seen.
export const FOOTER_STYLE = {flexDirection: 'row', justifyContent: 'flex-end'};

/**
 * One dialog of the module, on the Moonstone Modal:
 * - named by its title only, and described by its description when it has one: Moonstone points
 *   aria-labelledby at the dialog itself, which named it with its whole content (WCAG 4.1.2);
 * - role dialog, or alertdialog for a destructive confirmation; a role left undefined removed
 *   Floating UI's own, as Moonstone spreads its props last;
 * - opens on its first control: put the control to start on first in `children`;
 * - the page behind is inert, and the focus goes back to the opener on close (see useReturnFocus,
 *   which the caller owns, as it may need to send the focus elsewhere).
 *
 * @param {{
 *   dataCy?: string, closeDataCy?: string, title: any, titleId: string, description?: any,
 *   descriptionId?: string, describedBy?: string, role?: string, width?: number, isOpen?: boolean,
 *   onClose: () => void, footer?: any, children?: any
 * }} props
 */
export const ModuleModal = ({
    dataCy,
    closeDataCy,
    title,
    titleId,
    description,
    descriptionId,
    describedBy,
    role = 'dialog',
    width = 600,
    isOpen = true,
    onClose,
    footer,
    children
}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    // A state, not a ref: the Modal renders in a portal that mounts a render later, so the
    // element is not there yet when the dialog's first effects run.
    const [dialog, setDialog] = React.useState(null);
    useInertOutside(dialog, isOpen);
    if (!isOpen) {
        return null;
    }
    return (
        <Modal
            ref={setDialog}
            data-cy={dataCy}
            aria-labelledby={titleId}
            // describedBy names text in the body (an introduction), when there is no description.
            aria-describedby={describedBy || (description ? descriptionId : undefined)}
            role={role}
            isOpen
            size="large"
            style={modalStyle(width)}
            onOpenChange={open => {
                if (!open) {
                    onClose();
                }
            }}
        >
            <>
                <div style={{position: 'relative'}}>
                    <ModalHeader role="none" style={HEADER_STYLE} title={<span id={titleId}>{title}</span>}>
                        {description ? <span id={descriptionId}>{description}</span> : null}
                    </ModalHeader>
                </div>
                <ModalBody>{children}</ModalBody>
                {footer ? <ModalFooter role="none" style={FOOTER_STYLE}>{footer}</ModalFooter> : null}
                <div style={CLOSE_BUTTON_STYLE} data-cy={closeDataCy || `${dataCy}-close`}>
                    <Button aria-label={t('modal.close')} icon={<Close/>} variant="ghost" onClick={onClose}/>
                </div>
            </>
        </Modal>
    );
};

ModuleModal.propTypes = {
    dataCy: PropTypes.string,
    closeDataCy: PropTypes.string,
    title: PropTypes.node.isRequired,
    titleId: PropTypes.string.isRequired,
    description: PropTypes.node,
    descriptionId: PropTypes.string,
    describedBy: PropTypes.string,
    role: PropTypes.oneOf(['dialog', 'alertdialog']),
    width: PropTypes.number,
    isOpen: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    footer: PropTypes.node,
    children: PropTypes.node
};
