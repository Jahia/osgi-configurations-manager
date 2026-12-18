import React from 'react';
import PropTypes from 'prop-types';
import {Button} from '@jahia/moonstone';
import {WithTooltip} from './WithTooltip';

export const ActionButton = ({
    dataCy,
    tooltip,
    describeTooltip = false,
    variant = 'ghost',
    size = 'default',
    ...buttonProps
}) => {
    const button = (
        <Button
            size={size}
            variant={variant}
            {...buttonProps}
        />
    );

    return (
        <div data-cy={dataCy}>
            {/* WithTooltip, not Moonstone's Tooltip directly, which replaced the button's own
                description (Save's blocked reason) with its label. describeTooltip makes the
                tooltip the button's description too, for a reason the label does not give. */}
            <WithTooltip label={tooltip} describe={describeTooltip}>
                {button}
            </WithTooltip>
        </div>
    );
};

ActionButton.propTypes = {
    dataCy: PropTypes.string,
    tooltip: PropTypes.node,
    describeTooltip: PropTypes.bool,
    // Passed on to Moonstone's Button: 'default', 'ghost' or 'outlined'.
    variant: PropTypes.string,
    // 'default', 'small' or 'big'.
    size: PropTypes.string
};
