import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier/flat';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import tseslint from 'typescript-eslint';

export default defineConfig([
    globalIgnores(['apps/**', 'packages/**', '.next/**', 'out/**', 'build/**', 'coverage/**', 'next-env.d.ts']),

    // Brings next, react, react-hooks, import and jsx-a11y (a subset of its rules) in already.
    ...nextVitals,

    {
        files: ['**/*.{ts,tsx}'],
        extends: [tseslint.configs.strictTypeChecked],
        languageOptions: {
            parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
        },
        rules: {
            '@typescript-eslint/consistent-type-imports': 'error',
            '@typescript-eslint/explicit-module-boundary-types': 'error',
            '@typescript-eslint/no-explicit-any': 'error',
            '@typescript-eslint/no-floating-promises': 'error',
            '@typescript-eslint/no-non-null-assertion': 'error',
            // Numbers in template strings are safe and common in UI text.
            '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
            // `onClick={() => doSomething()}` is idiomatic in React.
            '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
        },
    },

    // Config files are plain JavaScript and are not part of the TypeScript project.
    {
        files: ['**/*.{js,mjs}'],
        extends: [tseslint.configs.disableTypeChecked],
    },

    // Full jsx-a11y recommended rule set; the plugin itself is registered by eslint-config-next.
    {
        files: ['**/*.{jsx,tsx}'],
        rules: jsxA11y.flatConfigs.recommended.rules,
    },

    // Only the server layer may touch the database, plus the command-line scripts that work on it directly: the
    // migration command, the account command and its test.
    {
        files: ['**/*.{ts,tsx}'],
        ignores: ['src/server/**', 'scripts/db-migrate.ts', 'scripts/account-set.ts', 'scripts/account-set.test.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['**/server/db', '**/server/db/**'],
                            message: 'The database is only accessible from src/server. Call a domain function instead.',
                        },
                    ],
                },
            ],
        },
    },

    prettier,
]);
