// The app runs on old TV browsers: ES5 only, so any newer syntax fails here before it reaches a TV.
const globals = require('globals');
module.exports = [
  {
    files: ['*.js'],
    languageOptions: {
      ecmaVersion: 5,
      sourceType: 'script',
      globals: Object.assign({}, globals.es2021, globals.browser, { Hls: 'readonly', YT: 'readonly', module: 'readonly', require: 'readonly', LumaIntro: 'readonly' }),
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }],
      'no-redeclare': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-func-assign': 'error',
      'no-self-assign': 'error',
    },
  },
];
