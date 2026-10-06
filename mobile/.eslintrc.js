// https://docs.expo.dev/guides/using-eslint/
module.exports = {
  extends: 'expo',
  ignorePatterns: ['/dist/*'],
  overrides: [
    {
      files: ['**/*.test.js', '**/*.test.jsx'],
      env: { jest: true }
    }
  ]
};
