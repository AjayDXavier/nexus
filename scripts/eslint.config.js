import js from '@eslint/js'
import globals from 'globals'
export default [
  { ignores: ['client/writer.bundle.js', 'dist/**', '.test-*/**', '.preview*/**'] },
  js.configs.recommended,
  { files: ['**/*.mjs', 'scripts/*.js'], languageOptions: { globals: globals.node } },
  { files: ['tests/*.mjs', 'client/*.js'], languageOptions: { globals: globals.browser } }
]
