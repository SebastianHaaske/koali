import { describe, expect, test } from 'vitest';
import { findByNameDeep } from '../../src/core/find-object';

describe('findByNameDeep', () => {
  test('findet ein Objekt direkt in der Liste', () => {
    const a = { name: 'a' };
    expect(findByNameDeep([{ name: 'x' }, a], 'a')).toBe(a);
  });

  test('findet ein Objekt in verschachtelten Containern', () => {
    const target = { name: 'ziel' };
    const tree = [{ name: 'außen', list: [{ name: 'mitte', list: [{ name: '' }, target] }] }];
    expect(findByNameDeep(tree, 'ziel')).toBe(target);
  });

  test('ein Container selbst wird vor seinen Kindern gefunden', () => {
    const inner = { name: 'koali' };
    const outer = { name: 'koali', list: [inner] };
    expect(findByNameDeep([outer], 'koali')).toBe(outer);
  });

  test('liefert null, wenn es den Namen nicht gibt', () => {
    expect(findByNameDeep([{ name: 'a', list: [{ name: 'b' }] }], 'c')).toBeNull();
    expect(findByNameDeep([], 'c')).toBeNull();
  });
});
