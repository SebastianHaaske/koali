import { describe, expect, test } from 'vitest';
import { dropTarget } from '../../src/core/drag-logic';

const a = { id: 'a', x: 100, y: 100, radius: 50 };
const b = { id: 'b', x: 180, y: 100, radius: 50 };

describe('dropTarget', () => {
  test('Punkt im Radius liefert die Kennung des Ziels', () => {
    expect(dropTarget({ x: 110, y: 120 }, [a])).toBe('a');
  });
  test('genau auf dem Rand zählt noch als getroffen', () => {
    expect(dropTarget({ x: 150, y: 100 }, [a])).toBe('a');
  });
  test('zwischen zwei Zielen gewinnt das nähere', () => {
    expect(dropTarget({ x: 135, y: 100 }, [a, b])).toBe('a');
    expect(dropTarget({ x: 145, y: 100 }, [a, b])).toBe('b');
    // Die Reihenfolge in der Liste spielt keine Rolle.
    expect(dropTarget({ x: 145, y: 100 }, [b, a])).toBe('b');
  });
  test('ein näheres Ziel, dessen Radius nicht reicht, zählt nicht', () => {
    const klein = { id: 'klein', x: 140, y: 100, radius: 5 };
    expect(dropTarget({ x: 128, y: 100 }, [klein, a])).toBe('a');
  });
  test('außerhalb aller Ziele kommt null', () => {
    expect(dropTarget({ x: 400, y: 400 }, [a, b])).toBeNull();
    expect(dropTarget({ x: 100, y: 151 }, [a])).toBeNull();
  });
  test('ohne Ziele kommt null', () => {
    expect(dropTarget({ x: 0, y: 0 }, [])).toBeNull();
  });
});
