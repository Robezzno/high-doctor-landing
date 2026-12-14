/**
 * Test wrapper para scripts Python del repo.
 * Ejecuta los tests Python y verifica que el exit code sea 0.
 */

import { execSync } from 'node:child_process';
import { describe, it, expect } from 'vitest';

describe('Python scripts', () => {
  it('test_insert_affiliate_block.py debe pasar', () => {
    try {
      const output = execSync('python3 scripts/test_insert_affiliate_block.py', {
        encoding: 'utf-8',
        cwd: process.cwd(),
      });
      expect(output).toContain('✅ TEST PASADO');
    } catch (error: any) {
      throw new Error(`Test Python fallido:\n${error.stdout || error.message}`);
    }
  });
});
