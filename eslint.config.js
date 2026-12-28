import js from '@eslint/js'
import globals from 'globals'
export default [
  { ignores: ['writer.bundle.js', 'dist/**', '.test-*/**', '.preview*/**'] },
  js.configs.recommended,
  { files: ['**/*.mjs', 'eslint.config.js'], languageOptions: { globals: globals.node } },
  {
    files: [
      '*.test.mjs',
      'tour.mjs',
      'app.js',
      'calendar.js',
      'lookup.js',
      'account.js',
      'personal.js',
      'documents.js',
      'files.js',
      'icons.js',
      'learn.js',
      'writer.js'
    ],
    languageOptions: { globals: globals.browser }
  }
]
