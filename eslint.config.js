// @ts-check
// v13.5 (ARCH-PROJECT-002, design §24.5): one lint setup for the Angular client. `npm run lint`.
const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

module.exports = tseslint.config(
  { ignores: ['dist/**', '.angular/**', 'public/**', 'node_modules/**'] },
  {
    files: ['src/**/*.ts'],
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended, ...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      // NgModule-based by design (CLAUDE.md: `ng g … --standalone=false`).
      '@angular-eslint/prefer-standalone': 'off',
      // Selectors already follow the `app-` prefix; components are kebab-case elements, directives camelCase attributes.
      '@angular-eslint/component-selector': ['error', { type: 'element', prefix: 'app', style: 'kebab-case' }],
      '@angular-eslint/directive-selector': ['error', { type: 'attribute', prefix: 'app', style: 'camelCase' }],
      // `_` marks an intentionally unused argument (e.g. Material callbacks).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    // CLAUDE.md: features import ONLY SharedModule for UI — never a Material / CDK *module* directly. Services and
    // tokens (MatDialog, MatBottomSheet, MAT_DIALOG_DATA, BreakpointObserver…) are fine: they are not UI modules.
    files: ['src/app/features/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@angular/material/*', '@angular/cdk/*'],
              importNamePattern: 'Module$',
              message: 'Features use SharedModule for UI (CLAUDE.md) — add the module to SharedModule instead.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {},
  },
);
