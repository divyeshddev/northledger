// Screen tests only (the pure logic is tested with vitest). jest-expo supplies the React Native environment.
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/__tests__/**/*.screen.test.tsx'],
};
