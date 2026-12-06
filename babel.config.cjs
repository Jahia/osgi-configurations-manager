// Babel compiles the .js and .jsx files for Jest only. Vite builds the bundle with its own JSX
// transform, which vite.config.ts pins to the classic runtime and checks in the build output.

module.exports = {
    presets: [
        ['@babel/preset-env', { targets: { node: 'current' } }],

        // Babel 8 changed preset-react's default runtime from "classic" to "automatic", which
        // compiles JSX into imports of react/jsx-runtime. Jahia's app-shell shares React as a
        // module-federation singleton and does NOT share that subpath, so a bundle built that way
        // dies on first render. Jest compiles JSX the way the bundle does: React.createElement,
        // which matches tsconfig's "jsx": "react".
        ['@babel/preset-react', { runtime: 'classic' }]
    ]
};
