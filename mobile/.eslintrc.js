// https://docs.expo.dev/guides/using-eslint/
module.exports = {
  extends: 'expo',
  ignorePatterns: ['/dist/*'],
  // Temporizadores disponibles en React Native y en la web.
  globals: {
    setTimeout: 'readonly',
    clearTimeout: 'readonly',
    setInterval: 'readonly',
    clearInterval: 'readonly'
  },
  overrides: [
    {
      files: ['**/*.test.js', '**/*.test.jsx', 'jest.setup*.js'],
      env: { jest: true }
    }
  ]
};
