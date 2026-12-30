// The lint rules of the project (stack §3): typed public boundaries, no `any`, no `console` (the logger is injected), Prettier owns the layout.
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import nextPlugin from '@next/eslint-plugin-next'
import reactHooks from 'eslint-plugin-react-hooks'
import { insensitiveEqualsRule } from './eslint/insensitive-equals-rule.mjs'
import { outsideSdkRule } from './eslint/outside-sdk-rule.mjs'
import { readsThroughTheDoorRule } from './eslint/outside-door-rule.mjs'

export default tseslint.config(
  // The vendored framework is linted where it comes from; the build and coverage output are generated
  // .claude/ holds the agent runtime's settings and its session worktrees (full copies of the repository), never code of the project
  {
    ignores: [
      'harness/**',
      '.claude/**',
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/.next/**',
      '**/next-env.d.ts',
      '**/*.gen.d.ts',
      '**/src/generated/**'
    ]
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }
    },
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true }],
      '@typescript-eslint/no-explicit-any': 'error'
    }
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node }
  },
  {
    // Nest's modules are classes whose whole content is their decorator
    files: ['{apps,packages}/**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] }
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin, 'react-hooks': reactHooks },
    settings: { next: { rootDir: 'apps/web' } },
    rules: { ...nextPlugin.configs['core-web-vitals'].rules, ...reactHooks.configs.recommended.rules }
  },
  {
    // Every outside SDK stays in its port's adapter (record 0002); packages/bot is the frozen first version
    files: ['apps/*/src/**/*.{ts,tsx}', 'packages/{kernel,contracts,modules}/src/**/*.ts'],
    // and no whole value is compared as a pattern (I-231)
    plugins: {
      local: {
        rules: {
          'outside-sdk-only-in-its-adapter': outsideSdkRule,
          'no-insensitive-equals': insensitiveEqualsRule
        }
      }
    },
    rules: { 'local/outside-sdk-only-in-its-adapter': 'error', 'local/no-insensitive-equals': 'error' }
  },
  {
    // No request that reads from outside goes around the door of the search module (record 0015, 28.3); the web calls the service's own API, which no door holds
    files: ['apps/{api,runner}/src/**/*.ts', 'packages/{kernel,contracts,modules}/src/**/*.ts'],
    plugins: { door: { rules: { 'reads-from-outside-through-the-door': readsThroughTheDoorRule } } },
    rules: { 'door/reads-from-outside-through-the-door': 'error' }
  },
  { rules: { 'no-console': 'error' } },
  prettier
)
