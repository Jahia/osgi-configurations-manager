import React from 'react';
import { registry } from '@jahia/ui-extender';
import { Tune } from '@jahia/moonstone';
import App from './App';

export default function registerRoutes() {
    registry.add('adminRoute', 'osgi-configurations-manager', {
        targets: ['administration-server-configuration:99'],
        requiredPermission: 'canManageOsgiConfigurations',
        icon: <Tune />,
        label: 'osgi-configurations-manager:label',
        isSelectable: true,
        render: () => <App />
    });
}
