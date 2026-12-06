import React from 'react';
import {Build, Chip, Edit, Module, Tooltip} from '@jahia/moonstone';
import {useTranslation} from 'react-i18next';
import type {OsgiConfigState} from '../api/osgiService';
import {chromeStyles} from './AppChrome';
import styles from './ConfigStateBadge.module.css';

interface StateStyle {
    color: React.ComponentProps<typeof Chip>['color'];
    icon: typeof Build;
    labelKey: string;
    tooltipKey: string;
}

const STATE_STYLES: Record<OsgiConfigState, StateStyle> = {
    MODULE: {
        color: 'warning',
        icon: Build,
        labelKey: 'configState.badge.module',
        tooltipKey: 'configState.tooltip.module'
    },
    MODULE_DEFAULT: {
        color: 'accent',
        icon: Module,
        labelKey: 'configState.badge.moduleDefault',
        tooltipKey: 'configState.tooltip.moduleDefault'
    },
    USER: {
        color: 'default',
        icon: Edit,
        labelKey: 'configState.badge.user',
        tooltipKey: 'configState.tooltip.user'
    }
};

const renderChip = (state: string, config: StateStyle, label: string) => (
    <Chip
        data-cy={`config-state-badge-${state.toLowerCase()}`}
        color={config.color}
        // Decorative: the label, or the hidden text of the compact chip, names the state.
        icon={<config.icon aria-hidden="true" focusable="false"/>}
        label={label}
        className={styles.chip}
    />
);

interface ConfigStateBadgeProps {
    state: string;
    compact?: boolean;
    showTooltip?: boolean;
}

export const ConfigStateBadge = ({state, compact = false, showTooltip = true}: ConfigStateBadgeProps) => {
    const {t} = useTranslation('osgi-configurations-manager');
    // The server may send a state this version does not know: show it as USER.
    const effectiveState: OsgiConfigState = Object.hasOwn(STATE_STYLES, state) ? state as OsgiConfigState : 'USER';
    const config = STATE_STYLES[effectiveState];
    const label = compact ? '' : t(config.labelKey);
    // The compact chip is an icon only, and its tooltip opens on hover: keep the state in text.
    const chip = compact ? (
        <>
            <span aria-hidden="true" className={styles.compactChip}>{renderChip(effectiveState, config, label)}</span>
            <span className={chromeStyles.visuallyHidden}>, {t(config.labelKey)}</span>
        </>
    ) : renderChip(effectiveState, config, label);

    if (!showTooltip) {
        return chip;
    }

    return (
        <Tooltip label={t(config.tooltipKey)}>
            {chip}
        </Tooltip>
    );
};
