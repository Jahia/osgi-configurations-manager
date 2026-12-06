import React from 'react';
import {createPortal} from 'react-dom';
import {Information, Report, Typography, Warning} from '@jahia/moonstone';
import {useTranslation} from 'react-i18next';
import chromeStyles from './AppChrome.module.css';

// The values that a component still computes inline, beside the CSS modules.
export const CHROME_TOKENS = {
    strongTextColor: 'var(--color-dark)',
    selectionColor: 'var(--color-accent_light_plain20)'
};

// The static styles of the chrome, shared by the panels and the dialogs.
export {default as chromeStyles} from './AppChrome.module.css';

// A filled dot for an enabled file, a hollow ring for a disabled one, so that the two differ by
// shape and not by colour only (WCAG 1.4.1). Both are drawn with a border, not a background, so
// that they stay in forced colours. The green halfway between success and success_dark is 3.5:1
// on white, where the former light green bar was 2.35:1 (WCAG 1.4.11); on the selected row, whose
// background is dark, the dot is white.
export const getFileStatusIndicatorStyle = (enabled: boolean, onDark = false): React.CSSProperties => {
    const color = onDark ? 'var(--color-white)' : (enabled ? 'color-mix(in srgb, var(--color-success) 50%, var(--color-success_dark))' : 'var(--color-gray)');
    return {
        boxSizing: 'border-box',
        width: '10px',
        height: '10px',
        borderRadius: '50%',
        border: enabled ? `5px solid ${color}` : `2px solid ${color}`,
        flexShrink: 0
    };
};

// One shape per severity, for the banners and the notifications alike: error and warning shared an
// icon and differed by colour only (WCAG 1.4.1). The dark tones are at least 4.5:1 on white and on
// the banners' tinted backgrounds (WCAG 1.4.11).
type Tone = 'success' | 'error' | 'warning' | 'info';

export const SEVERITY_STYLES: Record<Tone, {icon: React.ComponentType<Record<string, unknown>> | null; color: string}> = {
    success: {icon: null, color: 'var(--color-success_dark)'},
    error: {icon: Report, color: 'var(--color-danger_dark)'},
    warning: {icon: Warning, color: 'var(--color-warning_dark)'},
    info: {icon: Information, color: 'var(--color-accent_dark)'}
};

// Prefers-reduced-motion, for what CSS cannot reach (scrollIntoView's behaviour).
export const scrollBehavior = () => (
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
);

const BANNER_VARIANTS: Record<string, {background: string; border: string}> = {
    error: {
        background: 'var(--color-danger_plain20)',
        border: 'var(--color-danger40)'
    },
    warning: {
        background: 'var(--color-warning_plain20)',
        border: 'var(--color-warning40)'
    },
    info: {
        background: 'var(--color-accent_light_plain20)',
        border: 'var(--color-accent_light_plain60)'
    }
};

// Not a live region: the editor pane's status region announces loads that last (index.tsx). The
// spinner is decorative, the label says it; it stops turning under prefers-reduced-motion.
export const InlineLoader = ({label, dataCy}: {label?: string; dataCy?: string}) => (
    <div data-cy={dataCy} className={chromeStyles.inlineLoader}>
        <div aria-hidden="true" className={`osgi-spinner ${chromeStyles.spinner}`}/>
        {label && <Typography variant="body">{label}</Typography>}
    </div>
);

// No role of its own: a banner mounted together with its text is not announced reliably, so the
// caller puts it in a live region that is already there (index.tsx).
export const StatusBanner = ({tone = 'info', message, dataCy}: {tone?: Exclude<Tone, 'success'>; message: React.ReactNode; dataCy?: string}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    const variant = BANNER_VARIANTS[tone] || BANNER_VARIANTS.info;
    const severity = SEVERITY_STYLES[tone] || SEVERITY_STYLES.info;
    const Icon = severity.icon;

    return (
        <div
            data-cy={dataCy}
            className={chromeStyles.banner}
            style={{background: variant.background, border: `1px solid ${variant.border}`}}
        >
            <Icon size="small" aria-hidden="true" focusable="false" className={chromeStyles.bannerIcon} style={{color: severity.color}}/>
            {/* The icon's meaning, for screen readers. */}
            <Typography>
                <span className={chromeStyles.visuallyHidden}>{t(`banner.prefix.${tone}`)} </span>
                {message}
            </Typography>
        </div>
    );
};

const PREVIEW_HIDE_DELAY_MS = 150;

/**
 * A text cut with an ellipsis, whose full text a mouse user sees in a preview on hover.
 *
 * The preview meets WCAG 1.4.13: it can be hovered (the pointer may move onto it without it
 * closing), and Escape dismisses it wherever the focus is, until the pointer leaves. A click on it
 * is a click on the text it covers. It is aria-hidden: the text itself holds the full string.
 * With `wrap`, the text wraps instead of being cut, and there is no preview: the file list does it
 * for the row the keyboard is on, which a hover preview cannot serve.
 */
export const OverflowPreviewText = ({
    text,
    dataCy,
    showPreview = true,
    wrap = false,
    typographyProps = {},
    textStyle,
    wrapperClassName
}: {
    text: string;
    dataCy?: string;
    showPreview?: boolean;
    wrap?: boolean;
    typographyProps?: Record<string, unknown>;
    textStyle?: React.CSSProperties;
    wrapperClassName?: string;
}) => {
    const textRef = React.useRef<HTMLElement | null>(null);
    const wrapperRef = React.useRef<HTMLDivElement | null>(null);
    const hideTimerRef = React.useRef<number | undefined>(undefined);
    const dismissedRef = React.useRef(false);
    const [previewPosition, setPreviewPosition] = React.useState<{top: number; left: number} | null>(null);

    const cancelHide = React.useCallback(() => {
        window.clearTimeout(hideTimerRef.current);
    }, []);
    const hidePreview = React.useCallback(() => {
        cancelHide();
        setPreviewPosition(null);
    }, [cancelHide]);
    // The pointer crosses from the text onto the preview: leaving one must not close it at once.
    const hidePreviewSoon = React.useCallback(() => {
        cancelHide();
        hideTimerRef.current = window.setTimeout(() => {
            dismissedRef.current = false;
            setPreviewPosition(null);
        }, PREVIEW_HIDE_DELAY_MS);
    }, [cancelHide]);

    const showPreviewIfNeeded = React.useCallback((event: React.SyntheticEvent<HTMLElement>) => {
        cancelHide();
        if (!showPreview || wrap || dismissedRef.current) {
            return;
        }

        const element = textRef.current || event.currentTarget;
        if (!element) {
            return;
        }

        const isOverflowing = element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
        if (!isOverflowing) {
            hidePreview();
            return;
        }

        const rect = element.getBoundingClientRect();
        // Over the text it completes, its own padding aside.
        setPreviewPosition({
            top: rect.top - 4,
            left: rect.left - 8
        });
    }, [cancelHide, hidePreview, showPreview, wrap]);

    React.useEffect(() => {
        if (!previewPosition) {
            return undefined;
        }

        const onKeyDown = event => {
            // Not stopped: the editor and the dialogs still get their Escape.
            if (event.key === 'Escape') {
                dismissedRef.current = true;
                hidePreview();
            }
        };
        window.addEventListener('scroll', hidePreview, true);
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
            window.removeEventListener('scroll', hidePreview, true);
            document.removeEventListener('keydown', onKeyDown, true);
        };
    }, [hidePreview, previewPosition]);

    React.useEffect(() => () => window.clearTimeout(hideTimerRef.current), []);

    return (
        <div
            ref={wrapperRef}
            data-cy={dataCy}
            onMouseEnter={showPreviewIfNeeded}
            onMouseLeave={() => {
                if (!previewPosition) {
                    dismissedRef.current = false;
                }
                hidePreviewSoon();
            }}
            className={wrapperClassName ? `${chromeStyles.overflowWrapper} ${wrapperClassName}` : chromeStyles.overflowWrapper}
        >
            <Typography
                {...typographyProps}
                isNowrap={!wrap}
                ref={textRef}
                className={wrap ? chromeStyles.textWrap : chromeStyles.textEllipsis}
                style={textStyle}
            >
                {text}
            </Typography>
            {previewPosition && createPortal(
                <div
                    data-cy="floating-text-preview"
                    aria-hidden="true"
                    className={`${chromeStyles.floatingTooltip} ${chromeStyles.floatingPreview}`}
                    style={{top: previewPosition.top, left: previewPosition.left}}
                    onMouseEnter={cancelHide}
                    onMouseLeave={hidePreviewSoon}
                    // The preview lives under body: a press on it took the focus out of the list, and
                    // the arrow keys then did nothing. It keeps the focus, and the click gives it to the
                    // list as a click on the row itself would.
                    onMouseDown={event => event.preventDefault()}
                    onClick={event => {
                        // React passes a portal's events up to the row too: it would open the file twice.
                        event.stopPropagation();
                        hidePreview();
                        wrapperRef.current?.click();
                        wrapperRef.current?.closest('[tabindex]')?.focus({preventScroll: true});
                    }}
                >
                    {text}
                </div>,
                document.body
            )}
        </div>
    );
};
