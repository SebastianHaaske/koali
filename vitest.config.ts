import { defineConfig } from 'vitest/config';

// Unit-Tests laufen in Node (ohne Browser); deshalb dürfen getestete Module Phaser nur als Typ importieren.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    passWithNoTests: true,
  },
});
