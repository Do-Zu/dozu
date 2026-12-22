const globals = require('globals');
const pluginJs = require('@eslint/js');
const tseslint = require('typescript-eslint');
const eslintConfigPrettier = require('eslint-config-prettier');

/** @type {import('eslint').Linter.Config[]} */
module.exports = [
  { ignores: ['dist/**','coverage/**', 'node_modules/**'] },
  {
    // Only include files in the src directory
    files: ['src/**/*.{js,mjs,cjs,ts}'],
    ignores: [
      // Specific folders to ignore within src
      'src/models/**',
      'src/middleware/handler/**',
    ],
    languageOptions: {
      globals: globals.node,
      parser: tseslint.parser,
      parserOptions: {
        project: './tsconfig.json',
      },
    },
    // Apply rules to files that aren't ignored
    rules: {
      // Add any custom rules here
      'no-console': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  // Apply standard configurations to the files we're linting
  {
    files: ['src/**/*.{js,mjs,cjs,ts}'],
    ignores: ['src/models/**', 'src/middleware/handler/**'],
    ...pluginJs.configs.recommended,
  },
  {
    files: ['src/**/*.{js,mjs,cjs,ts}'],
    ignores: ['src/models/**', 'src/middleware/handler/**'],
    ...tseslint.configs.recommended[0],
  },
  {
    files: ['src/**/*.{js,mjs,cjs,ts}'],
    ignores: ['src/models/**', 'src/middleware/handler/**'],
    ...eslintConfigPrettier,
  },
  {
    // Last, so that it wins over eslint:recommended above. TypeScript already reports undefined names (and knows the
    // Node and Jest globals), and the TypeScript no-unused-vars rule configured at the top replaces the base one.
    files: ['src/**/*.{js,mjs,cjs,ts}'],
    ignores: ['src/models/**', 'src/middleware/handler/**'],
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
    },
  },
  {
    // CommonJS helpers and fixtures are not part of tsconfig.json, so they cannot be linted with type information.
    files: ['src/**/*.cjs'],
    languageOptions: { parserOptions: { project: null } },
  },
];
