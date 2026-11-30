import { validateEnvironment } from './env.validation.js';

describe('validateEnvironment', () => {
  it('should use defaults when environment variables are missing', () => {
    expect(validateEnvironment({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
    });
  });

  it('should treat undefined environment variables as missing', () => {
    expect(
      validateEnvironment({ NODE_ENV: undefined, PORT: undefined }),
    ).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
    });
  });

  describe('NODE_ENV', () => {
    it.each(['development', 'test', 'production'])(
      'should accept %s and default the missing PORT',
      (nodeEnvironment) => {
        const config = validateEnvironment({ NODE_ENV: nodeEnvironment });

        expect(config.NODE_ENV).toBe(nodeEnvironment);
        expect(config.PORT).toBe(3000);
      },
    );

    it.each([
      { label: 'empty string', value: '' },
      { label: 'whitespace', value: ' \t\n' },
      { label: 'unsupported environment', value: 'staging' },
      { label: 'uppercase environment', value: 'PRODUCTION' },
      { label: 'padded environment', value: ' development ' },
      { label: 'null', value: null },
      { label: 'number', value: 3000 },
      { label: 'boolean', value: true },
      { label: 'array', value: ['test'] },
      { label: 'object', value: {} },
    ])('should reject $label', ({ value }) => {
      expect(() => validateEnvironment({ NODE_ENV: value })).toThrow(
        'NODE_ENV must be development, test, or production.',
      );
    });
  });

  describe('PORT', () => {
    it.each([
      { value: '3000', expected: 3000 },
      { value: '8080', expected: 8080 },
      { value: '03000', expected: 3000 },
      { value: 8080, expected: 8080 },
      { value: '1', expected: 1 },
      { value: 1, expected: 1 },
      { value: '65535', expected: 65535 },
      { value: 65535, expected: 65535 },
    ])(
      'should validate $value as the number $expected',
      ({ value, expected }) => {
        const config = validateEnvironment({ PORT: value });

        expect(config.PORT).toBe(expected);
        expect(typeof config.PORT).toBe('number');
        expect(config.NODE_ENV).toBe('development');
      },
    );

    it.each([
      { label: 'empty string', value: '' },
      { label: 'spaces', value: '   ' },
      { label: 'tabs and newlines', value: '\t\n' },
      { label: 'leading whitespace', value: ' 3000' },
      { label: 'trailing whitespace', value: '3000 ' },
      { label: 'trailing newline', value: '3000\n' },
      { label: 'non-numeric string', value: 'invalid' },
      { label: 'numeric prefix with suffix', value: '3000abc' },
      { label: 'decimal string', value: '3000.5' },
      { label: 'integer with decimal point', value: '3000.0' },
      { label: 'exponential string', value: '3e3' },
      { label: 'hexadecimal string', value: '0xBB8' },
      { label: 'binary string', value: '0b1010' },
      { label: 'explicit positive sign', value: '+3000' },
      { label: 'numeric separator', value: '3_000' },
      { label: 'null', value: null },
      { label: 'true', value: true },
      { label: 'false', value: false },
      { label: 'array', value: ['3000'] },
      { label: 'object', value: {} },
      { label: 'bigint', value: 3000n },
      { label: 'symbol', value: Symbol('port') },
      { label: 'function', value: () => 3000 },
      { label: 'fractional number', value: 3000.5 },
      { label: 'NaN', value: Number.NaN },
      { label: 'positive infinity', value: Number.POSITIVE_INFINITY },
      { label: 'negative infinity', value: Number.NEGATIVE_INFINITY },
      { label: 'zero string', value: '0' },
      { label: 'zero number', value: 0 },
      { label: 'negative string', value: '-1' },
      { label: 'negative number', value: -1 },
      { label: 'string above maximum', value: '65536' },
      { label: 'number above maximum', value: 65536 },
      { label: 'extremely large integer string', value: '9'.repeat(400) },
    ])('should reject $label', ({ value }) => {
      expect(() => validateEnvironment({ PORT: value })).toThrow(
        'PORT must be an integer between 1 and 65535.',
      );
    });
  });

  it('should preserve unrelated environment keys without mutating the input', () => {
    const metadata = { enabled: true };
    const input = Object.freeze({
      NODE_ENV: 'test',
      PORT: '8080',
      API_TOKEN: 'synthetic-token',
      METADATA: metadata,
      OPTIONAL: undefined,
    });

    const config = validateEnvironment(input);

    expect(config).toEqual({ ...input, PORT: 8080 });
    expect(config).not.toBe(input);
    expect(config.METADATA).toBe(metadata);
    expect(config).toHaveProperty('OPTIONAL', undefined);
    expect(input.PORT).toBe('8080');
  });

  it.each([
    {
      field: 'NODE_ENV',
      message: 'NODE_ENV must be development, test, or production.',
    },
    { field: 'PORT', message: 'PORT must be an integer between 1 and 65535.' },
  ])(
    'should not expose sensitive values when $field is invalid',
    ({ field, message }) => {
      const secret = 'synthetic-sensitive-value';
      const logSpies = [
        vi.spyOn(console, 'log'),
        vi.spyOn(console, 'info'),
        vi.spyOn(console, 'warn'),
        vi.spyOn(console, 'error'),
        vi.spyOn(console, 'debug'),
      ];

      try {
        expect(() =>
          validateEnvironment({ [field]: secret, API_TOKEN: secret }),
        ).toThrow(new Error(message));

        for (const logSpy of logSpies) {
          expect(logSpy).not.toHaveBeenCalled();
        }
      } finally {
        for (const logSpy of logSpies) {
          logSpy.mockRestore();
        }
      }
    },
  );
});
