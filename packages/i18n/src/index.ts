// =====================================================================
// 📦 @qoe/i18n — Unified Exports
// =====================================================================

export * from './locales';
export { I18nClientProvider, useTranslate, useI18n } from './provider';
export { getStaticTranslations, getTranslate, getLanguage, initI18n } from './server';
export { catalogMessages, compiledText } from './compiled';
export type { Messages } from '@lingui/core';
export type { I18nParams, I18nValue } from './core';
