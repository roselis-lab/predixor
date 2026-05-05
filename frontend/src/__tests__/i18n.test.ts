// predixor/src/__tests__/i18n.test.ts
/**
 * Tests for i18n configuration.
 */
import { describe, it, expect } from 'vitest';
import i18n from '../lib/i18n';

describe('i18n configuration', () => {
  it('has English translations', () => {
    expect(i18n.getResource('en', 'translation', 'common.loading')).toBe('Loading...');
  });

  it('has Russian translations', () => {
    expect(i18n.getResource('ru', 'translation', 'common.loading')).toBe('Загрузка...');
  });

  it('fallbacks to English for missing key', () => {
    expect(i18n.t('nonexistent.key')).toBe('nonexistent.key');
  });

  it('can change language', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.language).toBe('en');

    await i18n.changeLanguage('ru');
    expect(i18n.language).toBe('ru');
  });

  it('has dashboard translations in both languages', () => {
    expect(i18n.getResource('en', 'translation', 'dashboard.title')).toBe('Predixor');
    expect(i18n.getResource('ru', 'translation', 'dashboard.title')).toBe('Predixor');
  });
});
