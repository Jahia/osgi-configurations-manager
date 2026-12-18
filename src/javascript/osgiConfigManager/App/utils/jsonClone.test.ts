import { jsonClone } from './jsonClone';

describe('jsonClone', () => {
    it('copies a tree deeply, keeping the order of arrays and keys', () => {
        const tree = { b: { value: 'x', _order: ['b', 'a'] }, a: [{ key: { value: 'k' } }, { type: 'comment' }] };
        const copy = jsonClone(tree);

        expect(copy).toEqual(tree);
        expect(copy).not.toBe(tree);
        expect(copy.b).not.toBe(tree.b);
        expect(copy.a[0]).not.toBe(tree.a[0]);
        expect(Object.keys(copy)).toEqual(['b', 'a']);
    });

    // The copies are compared as JSON with the edited tree: they hold what JSON holds.
    it('drops what JSON drops', () => {
        expect(jsonClone({ kept: 1, dropped: undefined })).toEqual({ kept: 1 });
        expect(Object.keys(jsonClone({ kept: 1, dropped: undefined }))).toEqual(['kept']);
    });
});
