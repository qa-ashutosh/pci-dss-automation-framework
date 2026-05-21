/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: [
    '<rootDir>/src/tests/**/*.test.ts'
  ],
  moduleNameMapper: {
    '^@helpers/(.*)$': '<rootDir>/src/helpers/$1',
    '^@fixtures/(.*)$': '<rootDir>/src/fixtures/$1',
    '^@types-local/(.*)$': '<rootDir>/src/types/$1'
  },
  testTimeout: 30000,
  verbose: true,
  reporters: [
    'default',
    [
      'jest-html-reporters',
      {
        publicPath: './reports/html',
        filename: 'index.html',
        pageTitle: 'PCI-DSS Automation Test Report',
        expand: true,
        inlineSource: true,
        openReport: false
      }
    ]
  ],
  globals: {
    'ts-jest': {
      tsconfig: {
        strict: false,
        esModuleInterop: true,
        skipLibCheck: true
      }
    }
  }
};
