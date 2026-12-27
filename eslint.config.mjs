import js from '@eslint/js';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const webFiles = ['apps/web/**/*.{ts,tsx,mjs}'];

export default defineConfig([
  globalIgnores([
    '**/dist/**',
    '**/.next/**',
    '**/.turbo/**',
    '**/next-env.d.ts',
    '**/playwright-report/**',
    '**/test-results/**',
  ]),
  js.configs.recommended,
  ...nextVitals.map((config) => ({
    ...config,
    files: config.files ?? webFiles,
    settings: { ...config.settings, next: { rootDir: 'apps/web' }, react: { version: '19.3' } },
  })),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/consistent-type-definitions': 'off',
    },
  },
  {
    files: ['**/*.mjs', 'apps/api/**', 'apps/mcp/**', 'packages/**'],
    languageOptions: { globals: globals.node },
  },
  {
    // The browser app must never reach server credentials, database access or raw SQL drivers.
    files: ['apps/web/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@platform/database',
                '@platform/database/*',
                '@platform/oauth',
                '@platform/security',
                'pg',
              ],
              message:
                'The web app talks to the API. It must not hold database or credential code.',
            },
          ],
        },
      ],
    },
  },
  prettier,
]);
