// ESLint flat config: recommended JS rules + type-aware TypeScript rules.
// eslint-config-prettier goes last so formatting is left entirely to Prettier.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'db/'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Repositories are async by design even where better-sqlite3 is synchronous (spec D4), so an
      // async method without an await is intentional here.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    // Supertest types response bodies as `any`. Tests assert on those bodies directly, and the
    // assertions themselves check the shape, so the no-unsafe-* rules only add noise here.
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
    },
  },
  {
    // Config files are plain JS and are not part of the TypeScript project.
    files: ['**/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
