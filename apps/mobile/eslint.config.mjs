import { typescript } from '@northledger/config/eslint';
export default [
  ...typescript,
  { ignores: ['.expo/**'] },
  // jest.mock factories run before imports, so they load the shared fixtures with require()
  { files: ['__tests__/**'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
];
