/**
 * A deep copy of a configuration tree, as JSON: the trees come from a parser and are written back
 * as text, and unsaved changes are found by comparing them as JSON.
 *
 * Not structuredClone: Jest's jsdom environment does not have it, and it keeps the undefined
 * members, Dates and other non-JSON values that this copy drops or turns into strings.
 */
export const jsonClone = <T>(value: T): T => JSON.parse(JSON.stringify(value)); // NOSONAR: see above
