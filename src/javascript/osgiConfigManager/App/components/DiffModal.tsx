import React, { useEffect, useMemo, useState } from 'react';
import { Button, Typography, Paper, Close, Visibility, Hidden } from '@jahia/moonstone';
import { diffLines, Change } from 'diff';
import { useTranslation } from 'react-i18next';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { languageOfFile, maskSecrets, secretKeyTester } from '../utils/secretMask';
import { chromeStyles } from './AppChrome';
import styles from './DiffModal.module.css';

interface DiffModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    originalContent: string;
    newContent: string;
    filename: string;
    /** The Metatype of the file, so a Password attribute is masked like in the editors. */
    metatypeDefinition?: { properties?: Array<{ id?: string; type?: string }> } | null;
}

/**
 * The parts of the diff, each with the text to show: the secret values masked (see secretMask).
 * The masked texts keep the length of every line, so the offsets of a part in the original and
 * the new content are also its offsets in their masked versions.
 */
export const maskedDiffParts = (changes: Change[], maskedOriginal: string, maskedNew: string) => {
    let originalOffset = 0;
    let newOffset = 0;
    return changes.map(part => {
        const length = part.value.length;
        let text: string;
        if (part.added) {
            text = maskedNew.slice(newOffset, newOffset + length);
            newOffset += length;
        } else if (part.removed) {
            text = maskedOriginal.slice(originalOffset, originalOffset + length);
            originalOffset += length;
        } else {
            text = maskedNew.slice(newOffset, newOffset + length);
            newOffset += length;
            originalOffset += length;
        }
        return { part, text };
    });
};

export const DiffModal: React.FC<DiffModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    originalContent,
    newContent,
    filename,
    metatypeDefinition
}) => {
    const { t } = useTranslation('osgi-configurations-manager');
    const titleId = React.useId();
    // Masked on every opening: the review shows the whole file, secrets included.
    const [secretsVisible, setSecretsVisible] = useState(false);
    useEffect(() => {
        if (isOpen) {
            setSecretsVisible(false);
        }
    }, [isOpen]);

    // Focus into the dialog, trap Tab, close on Escape, restore focus on unmount.
    const dialogRef = useDialogA11y(isOpen, onClose);

    const changes = useMemo(() => {
        if (!originalContent && !newContent) return [];
        return diffLines(originalContent || '', newContent || '');
    }, [originalContent, newContent]);

    const { parts, hasSecrets } = useMemo(() => {
        const language = languageOfFile(filename);
        const isSecretKey = secretKeyTester(metatypeDefinition);
        const maskedOriginal = maskSecrets(originalContent || '', language, isSecretKey);
        const maskedNew = maskSecrets(newContent || '', language, isSecretKey);
        return {
            parts: maskedDiffParts(changes, maskedOriginal, maskedNew),
            hasSecrets: maskedOriginal !== (originalContent || '') || maskedNew !== (newContent || '')
        };
    }, [changes, originalContent, newContent, filename, metatypeDefinition]);

    if (!isOpen) return null;

    return (
        <div
            data-cy="diff-modal"
            // On the dialog element itself: the Paper of the Moonstone version Jahia serves does not
            // forward its ref, so the hook found no container, and Tab was blocked behind the dialog.
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={styles.overlay} onClick={onClose}>
            <Paper
                className={styles.paper}
                // Moonstone's paper classes set the padding, shadow, radius and background. The
                // animation names the global keyframes of the <style> block, which a CSS module renames.
                style={{
                    padding: 0,
                    boxShadow: '0 25px 70px rgba(0,0,0,0.4)',
                    borderRadius: '10px',
                    background: '#fff',
                    animation: 'modalSlideIn 0.3s ease-out'
                }}
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className={styles.header}>
                    <Typography id={titleId} component="h2" variant="heading" weight="bold" className={styles.title} style={{ fontSize: '18px', color: '#111' }}>
                        {t('modal.diff.title', { name: filename }) || `Changes: ${filename}`}
                    </Typography>
                    {hasSecrets && (
                        <div data-cy="diff-modal-toggle-secrets" data-state={secretsVisible ? 'visible' : 'masked'} className={styles.secretsToggle}>
                            <Button
                                variant="ghost"
                                label={secretsVisible ? t('editor.button.hideSecrets') : t('editor.button.showSecretsInDiff')}
                                icon={secretsVisible ? <Hidden /> : <Visibility />}
                                onClick={() => setSecretsVisible(visible => !visible)}
                                title={secretsVisible ? t('tooltip.hideSecrets') : t('tooltip.showSecrets')}
                            />
                        </div>
                    )}
                    {/* A button: the clickable icon could not be reached by Tab nor named (WCAG 4.1.2). */}
                    <Button
                        data-cy="diff-modal-close"
                        variant="ghost"
                        icon={<Close />}
                        aria-label={t('modal.close')}
                        title={t('modal.close')}
                        onClick={onClose}
                    />
                </div>

                {/* Body */}
                <div className={styles.body}>
                    {/* Focusable and named, so the keyboard can scroll a long diff (WCAG 2.1.1). */}
                    <div
                        data-cy="diff-modal-changes"
                        className={`osgi-scroll-region ${styles.changes}`}
                        role="region"
                        aria-label={t('modal.diff.changes')}
                        tabIndex={0}
                        // The dialog opens on the changes, which are what it is for: with secrets in the
                        // file it opened on "Show secrets", one Enter away from revealing them (WCAG 2.4.3).
                        data-autofocus
                    >
                        {parts.map(({ part, text }, index: number) => {
                            const partClassName = `${styles.part} ${part.added ? styles.partAdded : part.removed ? styles.partRemoved : styles.partSame}`;
                            // diffLines returns parts that end with newline usually
                            const lines = (secretsVisible ? part.value : text).replace(/\n$/, '').split('\n');
                            // Added and removed lines differed only by colour (WCAG 1.4.1, 1.3.1): each
                            // line now starts with a visible + or − and, for screen readers, a word.
                            const marker = part.added ? '+' : part.removed ? '−' : ' ';
                            const spoken = part.added ? t('modal.diff.added') : part.removed ? t('modal.diff.removed') : null;
                            const Tag = part.added ? 'ins' : part.removed ? 'del' : 'span';
                            return (
                                <Tag key={index} data-diff={part.added ? 'added' : part.removed ? 'removed' : 'same'} className={partClassName}>
                                    {lines.map((line, lineIndex) => (
                                        <span key={lineIndex} className={styles.line}>
                                            <span aria-hidden="true" className={styles.marker}>{marker}</span>
                                            {spoken && <span className={chromeStyles.visuallyHidden}>{spoken} </span>}
                                            {line}
                                        </span>
                                    ))}
                                </Tag>
                            );
                        })}
                    </div>
                </div>

                {/* Footer */}
                <div className={styles.footer}>
                    <div data-cy="diff-modal-cancel">
                        <Button label={t('modal.cancel')} variant="ghost" onClick={onClose} />
                    </div>
                    <div data-cy="diff-modal-confirm">
                        <Button
                            label={t('app.save')}
                            color="accent"
                            onClick={onConfirm}
                            // accent_dark: white on Moonstone's accent (#00a0e3) is 2.9:1 (WCAG 1.4.3).
                            style={{ backgroundColor: 'var(--color-accent_dark)', color: '#fff', fontWeight: '600' }}
                        />
                    </div>
                </div>
            </Paper>

            <style>{`
                @keyframes modalSlideIn {
                    from { transform: translateY(-20px); opacity: 0; }
                    to { transform: translateY(0); opacity: 1; }
                }
            `}</style>
        </div>
    );
};
