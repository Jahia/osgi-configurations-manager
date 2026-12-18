// Object.hasOwn (ES2022). The browsers the bundle runs in all have it: the Monaco editor it ships,
// which is not transpiled, already needs newer ones. Only the libraries of the build's type-check
// do not declare it (tsconfig.json asks for es6, @types/node adds up to es2020); Jest's (es2022)
// does, and the two declarations merge.
interface ObjectConstructor {
    hasOwn(o: object, v: PropertyKey): boolean;
}
