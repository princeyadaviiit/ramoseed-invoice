const expoConfig = require('eslint-config-expo/flat');

module.exports = [
  ...expoConfig,
  {
    settings: {
      react: {
        version: '19.3.0',
      },
    },
  },
  {
    ignores: ['node_modules/**', '.expo/**', 'ramo_invoice_app_blueprint/**', 'dist/**'],
  },
];
