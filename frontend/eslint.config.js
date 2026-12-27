import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import prettierConfig from 'eslint-config-prettier'

// Shown text takes the print forms ’ “ ”, never ' or ". Text holding `="` is code (a selector).
const straightQuote =
  'Shown text uses print quotes and apostrophes: ’ “ ” (CLAUDE.md, "Print quotes").'
const inString = String.raw`/^(?![^]*=")[^]*([A-Za-z]'[a-z\s]|(^|[\s(])"[A-Za-z0-9(]|[A-Za-z0-9.,?!…)]"([\s?.,;:!)]|$))/`
const inTemplate = String.raw`/^(?![^]*=")[^]*([A-Za-z]'[a-z\s]|^'s\b|(^|[\s(])"([A-Za-z0-9(]|$)|(^|[A-Za-z0-9.,?!…)])"([\s?.,;:!)’]|$))/`

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended, prettierConfig],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    // Tests aren't shown; textCase matches both forms; the citation page shows code.
    ignores: ['**/*.test.ts', 'src/lib/textCase.ts', 'src/routes/CitationLogicMockup.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: String.raw`JSXText[value=/^(?![^]*=")[^]*['"]/]`, message: straightQuote },
        { selector: `Literal[value=${inString}]`, message: straightQuote },
        { selector: `TemplateElement[value.raw=${inTemplate}]`, message: straightQuote },
      ],
    },
  },
)
