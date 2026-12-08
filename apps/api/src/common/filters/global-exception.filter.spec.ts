import { HttpException, Logger } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { ExpressAdapter } from '@nestjs/platform-express';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ErrorResponse } from '../interfaces/error-response.interface.js';
import type { RequestIdContext } from '../middleware/request-id.middleware.js';
import { GlobalExceptionFilter } from './global-exception.filter.js';

type ResponseState = Pick<
  Response<ErrorResponse>,
  'headersSent' | 'writableEnded' | 'destroyed'
>;

function createFixture(
  request: RequestIdContext & { method?: unknown } = { headers: {} },
  state: Partial<ResponseState> = {},
) {
  const response = {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    ...state,
    setHeader: vi.fn<Response<ErrorResponse>['setHeader']>(),
    status: vi.fn<Response<ErrorResponse>['status']>(),
    json: vi.fn<Response<ErrorResponse>['json']>(),
    end: vi.fn<Response<ErrorResponse>['end']>(),
  };
  const host = new ExecutionContextHost([request, response]);

  return { request, response, host };
}

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const syntheticSecret = 'synthetic-sensitive-value';

function expectErrorResponse(
  fixture: ReturnType<typeof createFixture>,
  statusCode = 500,
  code = 'INTERNAL_SERVER_ERROR',
  message = 'Đã xảy ra lỗi hệ thống.',
): ErrorResponse {
  const { request, response } = fixture;
  const body = response.json.mock.calls[0]?.[0];
  if (body === undefined) {
    throw new Error('Expected an error response body');
  }

  expect(response.json).toHaveBeenCalledTimes(1);
  expect(Object.keys(body).sort()).toEqual(
    ['statusCode', 'code', 'message', 'timestamp', 'requestId'].sort(),
  );
  const timestampMatcher: unknown = expect.any(String);
  const requestIdMatcher: unknown = expect.stringMatching(uuidV4Pattern);
  expect(body).toEqual({
    statusCode,
    code,
    message,
    timestamp: timestampMatcher,
    requestId: requestIdMatcher,
  });
  expect(body.timestamp).toMatch(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  );
  expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  expect(response.status).toHaveBeenCalledExactlyOnceWith(body.statusCode);
  expect(response.setHeader).toHaveBeenCalledExactlyOnceWith(
    'x-request-id',
    body.requestId,
  );
  expect(request.requestId).toBe(body.requestId);
  expect(response.end).not.toHaveBeenCalled();
  expect(JSON.stringify(body)).not.toContain(syntheticSecret);
  return body;
}

describe('GlobalExceptionFilter', () => {
  const filter = new GlobalExceptionFilter();
  let loggerSpies: ReturnType<typeof createLoggerSpies>;

  function createLoggerSpies() {
    return {
      log: vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {}),
      warn: vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
      error: vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {}),
      debug: vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {}),
      verbose: vi
        .spyOn(Logger.prototype, 'verbose')
        .mockImplementation(() => {}),
      fatal: vi.spyOn(Logger.prototype, 'fatal').mockImplementation(() => {}),
    };
  }

  beforeEach(() => {
    loggerSpies = createLoggerSpies();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  function expectSingleLog(
    level: 'warn' | 'error',
    statusCode: number,
    code: string,
    requestId: string | undefined,
    method = 'UNKNOWN',
  ) {
    expect(requestId).toMatch(uuidV4Pattern);
    expect(loggerSpies[level]).toHaveBeenCalledExactlyOnceWith({
      event: 'http_exception',
      statusCode,
      code,
      method,
      requestId,
    });
    const receiver: unknown = loggerSpies[level].mock.contexts[0];
    expect(receiver).toHaveProperty('context', 'GlobalExceptionFilter');
    for (const [name, spy] of Object.entries(loggerSpies)) {
      if (name !== level) {
        expect(spy).not.toHaveBeenCalled();
      }
    }
  }

  it.each([
    [400, 'BAD_REQUEST', 'Dữ liệu yêu cầu không hợp lệ.'],
    [401, 'UNAUTHORIZED', 'Yêu cầu xác thực.'],
    [403, 'FORBIDDEN', 'Bạn không có quyền truy cập.'],
    [404, 'NOT_FOUND', 'Không tìm thấy tài nguyên.'],
    [409, 'CONFLICT', 'Xung đột dữ liệu.'],
    [413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu yêu cầu quá lớn.'],
    [422, 'UNPROCESSABLE_ENTITY', 'Không thể xử lý yêu cầu.'],
    [429, 'TOO_MANY_REQUESTS', 'Quá nhiều yêu cầu.'],
    [500, 'INTERNAL_SERVER_ERROR', 'Đã xảy ra lỗi hệ thống.'],
    [503, 'SERVICE_UNAVAILABLE', 'Dịch vụ tạm thời không khả dụng.'],
  ] satisfies [number, string, string][])(
    'should map HTTP %i to %s with the exact response contract',
    (status, code, message) => {
      const fixture = createFixture();

      filter.catch(new HttpException(syntheticSecret, status), fixture.host);

      expectErrorResponse(fixture, status, code, message);
    },
  );

  it.each([418, 499, 599])(
    'should preserve unmapped HTTP %i with a safe fallback message',
    (status) => {
      const fixture = createFixture();

      filter.catch(new HttpException(syntheticSecret, status), fixture.host);

      expectErrorResponse(fixture, status, 'HTTP_ERROR', 'Yêu cầu thất bại.');
    },
  );

  it.each([200, 399, 600, -1, 400.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'should replace invalid HttpException status %s with HTTP 500',
    (status) => {
      const fixture = createFixture();

      filter.catch(new HttpException(syntheticSecret, status), fixture.host);

      expectErrorResponse(fixture);
    },
  );

  it.each([
    { label: 'string', body: syntheticSecret },
    {
      label: 'object message',
      body: { message: { password: syntheticSecret } },
    },
    { label: 'array message', body: { message: [syntheticSecret] } },
  ])('should never forward a raw $label or read getResponse()', ({ body }) => {
    const fixture = createFixture();
    const exception = new HttpException(body, 400, {
      cause: new Error(syntheticSecret),
    });
    const getResponse = vi.spyOn(exception, 'getResponse');

    filter.catch(exception, fixture.host);

    expectErrorResponse(
      fixture,
      400,
      'BAD_REQUEST',
      'Dữ liệu yêu cầu không hợp lệ.',
    );
    expect(getResponse).not.toHaveBeenCalled();
  });

  it('should prioritize HttpException status over unrelated status properties', () => {
    const fixture = createFixture();
    const exception = Object.assign(new HttpException(syntheticSecret, 403), {
      statusCode: 404,
      expose: true,
    });

    filter.catch(exception, fixture.host);

    expectErrorResponse(
      fixture,
      403,
      'FORBIDDEN',
      'Bạn không có quyền truy cập.',
    );
  });

  it.each([
    { label: 'Error', value: new Error(syntheticSecret) },
    { label: 'string', value: syntheticSecret },
    { label: 'plain object', value: { message: syntheticSecret } },
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'unmapped SyntaxError', value: new SyntaxError(syntheticSecret) },
    {
      label: 'Error with only a statusCode',
      value: Object.assign(new Error(syntheticSecret), { statusCode: 400 }),
    },
  ])('should return generic HTTP 500 for unknown $label', ({ value }) => {
    const fixture = createFixture();

    filter.catch(value, fixture.host);

    expectErrorResponse(fixture);
  });

  it.each([
    { status: 400, message: syntheticSecret },
    { statusCode: 413, message: syntheticSecret },
    {
      status: 413,
      statusCode: 413,
      expose: true,
      type: 'entity.too.large',
      message: syntheticSecret,
    },
  ])('should reject a forged HTTP error object: %j', (exception) => {
    const fixture = createFixture();
    const adapter = new ExpressAdapter();
    const mapped = adapter.mapException(exception);

    expect(mapped).toBe(exception);
    filter.catch(mapped, fixture.host);

    expectErrorResponse(fixture);
  });

  it.each([
    {
      label: 'malformed JSON',
      error: Object.assign(new SyntaxError(syntheticSecret), {
        status: 400,
        statusCode: 400,
        expose: true,
        type: 'entity.parse.failed',
        body: syntheticSecret,
      }),
      status: 400,
      code: 'BAD_REQUEST',
      message: 'Dữ liệu yêu cầu không hợp lệ.',
    },
    {
      label: 'oversized body',
      error: Object.assign(new Error(syntheticSecret), {
        status: 413,
        statusCode: 413,
        expose: true,
        type: 'entity.too.large',
        limit: 102400,
        length: 102401,
      }),
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Dữ liệu yêu cầu quá lớn.',
    },
  ])(
    'should preserve $status for $label normalized by the installed adapter',
    ({ error, status, code, message }) => {
      const fixture = createFixture();
      const adapter = new ExpressAdapter();
      const mapped = adapter.mapException(error);

      expect(mapped).toBeInstanceOf(HttpException);
      filter.catch(mapped, fixture.host);

      expectErrorResponse(fixture, status, code, message);
    },
  );

  it('should use the current time as an ISO 8601 UTC timestamp', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-03T08:09:10.123Z'));
      const fixture = createFixture();

      filter.catch(new Error(syntheticSecret), fixture.host);

      expect(expectErrorResponse(fixture).timestamp).toBe(
        '2026-12-03T08:09:10.123Z',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['lowercase', 'uppercase'])(
    'should preserve a valid %s server UUID from the context',
    (casing) => {
      const generatedId = randomUUID();
      const serverId =
        casing === 'uppercase' ? generatedId.toUpperCase() : generatedId;
      const fixture = createFixture({ headers: {}, requestId: serverId });

      filter.catch(new Error(syntheticSecret), fixture.host);

      expect(expectErrorResponse(fixture).requestId).toBe(serverId);
    },
  );

  const contextUuid = randomUUID();

  it.each([
    { label: 'missing', requestId: undefined },
    { label: 'empty', requestId: '' },
    { label: 'non-UUID', requestId: 'invalid-id' },
    { label: 'trailing newline', requestId: `${contextUuid}\n` },
    {
      label: 'wrong version',
      requestId: `${contextUuid.slice(0, 14)}1${contextUuid.slice(15)}`,
    },
    {
      label: 'wrong variant',
      requestId: `${contextUuid.slice(0, 19)}0${contextUuid.slice(20)}`,
    },
  ])(
    'should create and save a UUID v4 for a $label context ID',
    ({ requestId }) => {
      const fixture = createFixture({ headers: {}, requestId });

      filter.catch(new Error(syntheticSecret), fixture.host);

      expect(expectErrorResponse(fixture).requestId).not.toBe(requestId);
    },
  );

  it('should ignore a valid incoming UUID when generating a fallback ID', () => {
    const incomingId = randomUUID();
    const fixture = createFixture({ headers: { 'x-request-id': incomingId } });

    filter.catch(new Error(syntheticSecret), fixture.host);

    expect(expectErrorResponse(fixture).requestId).not.toBe(incomingId);
    expect(fixture.request.headers['x-request-id']).toBe(incomingId);
  });

  it('should generate independent fallback UUIDs for different requests', () => {
    const first = createFixture();
    const second = createFixture();

    filter.catch(null, first.host);
    filter.catch(undefined, second.host);

    expect(expectErrorResponse(first).requestId).not.toBe(
      expectErrorResponse(second).requestId,
    );
  });

  it('should exclude sensitive request data, exception properties and stack traces', () => {
    const secrets = [
      'synthetic-password',
      'synthetic-token',
      'Bearer synthetic-authorization',
      'session=synthetic-cookie',
      'postgresql://synthetic-user:synthetic-password@synthetic-host/test',
    ];
    const request = {
      headers: {
        authorization: secrets[2],
        cookie: secrets[3],
        'x-request-id': syntheticSecret,
      },
      body: { password: secrets[0], token: secrets[1] },
      url: `/synthetic-path?token=${secrets[1]}`,
    };
    const fixture = createFixture(request);
    const exception = Object.assign(new Error(secrets.join(' ')), {
      stack: 'synthetic-stack-trace',
      connectionString: secrets[4],
    });

    filter.catch(exception, fixture.host);

    const body = expectErrorResponse(fixture);
    const output = JSON.stringify([
      body,
      fixture.response.setHeader.mock.calls,
    ]);
    for (const secret of [
      ...secrets,
      'synthetic-stack-trace',
      'synthetic-path',
    ]) {
      expect(output).not.toContain(secret);
    }
  });

  it('should end an open response with sent headers without writing headers or JSON', () => {
    const fixture = createFixture({ headers: {} }, { headersSent: true });

    filter.catch(new Error(syntheticSecret), fixture.host);

    expect(fixture.response.end).toHaveBeenCalledExactlyOnceWith();
    expect(fixture.response.setHeader).not.toHaveBeenCalled();
    expect(fixture.response.status).not.toHaveBeenCalled();
    expect(fixture.response.json).not.toHaveBeenCalled();

    fixture.response.writableEnded = true;
    filter.catch(new Error(syntheticSecret), fixture.host);
    expect(fixture.response.end).toHaveBeenCalledTimes(1);
  });

  it.each([
    { headersSent: true, writableEnded: true, destroyed: false },
    { headersSent: true, writableEnded: false, destroyed: true },
    { headersSent: false, writableEnded: true, destroyed: false },
    { headersSent: false, writableEnded: false, destroyed: true },
  ])('should leave an already closed response untouched: %j', (state) => {
    const fixture = createFixture({ headers: {} }, state);

    filter.catch(new Error(syntheticSecret), fixture.host);

    expect(fixture.response.end).not.toHaveBeenCalled();
    expect(fixture.response.setHeader).not.toHaveBeenCalled();
    expect(fixture.response.status).not.toHaveBeenCalled();
    expect(fixture.response.json).not.toHaveBeenCalled();
  });

  it.each(['ws', 'rpc', 'background'])(
    'should rethrow the original exception without HTTP handling in %s context',
    (context) => {
      const fixture = createFixture();
      fixture.host.setType(context);
      const switchToHttp = vi.spyOn(fixture.host, 'switchToHttp');

      for (const exception of [new Error(syntheticSecret), null, undefined]) {
        let rethrown = false;
        try {
          filter.catch(exception, fixture.host);
        } catch (caught: unknown) {
          rethrown = true;
          expect(caught).toBe(exception);
        }
        expect(rethrown).toBe(true);
      }

      expect(switchToHttp).not.toHaveBeenCalled();
      expect(fixture.response.end).not.toHaveBeenCalled();
      expect(fixture.response.setHeader).not.toHaveBeenCalled();
      expect(fixture.response.status).not.toHaveBeenCalled();
      expect(fixture.response.json).not.toHaveBeenCalled();
    },
  );

  describe('structured logging', () => {
    it.each([
      [403, 'FORBIDDEN', 'Bạn không có quyền truy cập.'],
      [429, 'TOO_MANY_REQUESTS', 'Quá nhiều yêu cầu.'],
    ] satisfies [number, string, string][])(
      'should warn exactly once for HTTP %i with only approved metadata',
      (status, code, message) => {
        const fixture = createFixture({ headers: {}, method: 'POST' });

        filter.catch(new HttpException(syntheticSecret, status), fixture.host);

        const body = expectErrorResponse(fixture, status, code, message);
        expectSingleLog('warn', status, code, body.requestId, 'POST');
      },
    );

    it.each([
      [500, 'INTERNAL_SERVER_ERROR', 'Đã xảy ra lỗi hệ thống.'],
      [503, 'SERVICE_UNAVAILABLE', 'Dịch vụ tạm thời không khả dụng.'],
      [599, 'HTTP_ERROR', 'Yêu cầu thất bại.'],
    ] satisfies [number, string, string][])(
      'should log error exactly once for HTTP %i',
      (status, code, message) => {
        const fixture = createFixture();

        filter.catch(new HttpException(syntheticSecret, status), fixture.host);

        const body = expectErrorResponse(fixture, status, code, message);
        expectSingleLog('error', status, code, body.requestId);
      },
    );

    it.each([400, 401, 404, 409, 413, 418, 422])(
      'should not log ordinary HTTP %i at any level',
      (status) => {
        const fixture = createFixture();

        filter.catch(new HttpException(syntheticSecret, status), fixture.host);

        expect(fixture.response.status).toHaveBeenCalledExactlyOnceWith(status);
        for (const spy of Object.values(loggerSpies)) {
          expect(spy).not.toHaveBeenCalled();
        }
      },
    );

    it.each([
      { label: 'unknown Error', exception: new Error(syntheticSecret) },
      { label: 'unknown string', exception: syntheticSecret },
      { label: 'null', exception: null },
      {
        label: 'invalid status',
        exception: new HttpException(syntheticSecret, 200),
      },
      {
        label: 'forged status',
        exception: { statusCode: 403, message: syntheticSecret },
      },
    ])('should log generic HTTP 500 for $label', ({ exception }) => {
      const fixture = createFixture();

      filter.catch(exception, fixture.host);

      const body = expectErrorResponse(fixture);
      expectSingleLog('error', 500, 'INTERNAL_SERVER_ERROR', body.requestId);
    });

    it.each([
      'GET',
      'HEAD',
      'POST',
      'PUT',
      'DELETE',
      'CONNECT',
      'OPTIONS',
      'TRACE',
      'PATCH',
    ])('should allow the standard HTTP method %s', (method) => {
      const fixture = createFixture({ headers: {}, method });

      filter.catch(new Error(syntheticSecret), fixture.host);

      expectSingleLog(
        'error',
        500,
        'INTERNAL_SERVER_ERROR',
        fixture.request.requestId,
        method,
      );
    });

    it.each([
      { label: 'missing', method: undefined },
      { label: 'null', method: null },
      { label: 'number', method: 42 },
      { label: 'object', method: { token: syntheticSecret } },
      { label: 'array', method: ['GET'] },
      { label: 'lowercase', method: 'get' },
      { label: 'header injection', method: `GET\r\n${syntheticSecret}` },
      { label: 'secret', method: syntheticSecret },
    ])('should replace a $label method with UNKNOWN', ({ method }) => {
      const fixture = createFixture({ headers: {}, method });

      filter.catch(new Error(syntheticSecret), fixture.host);

      expectSingleLog(
        'error',
        500,
        'INTERNAL_SERVER_ERROR',
        fixture.request.requestId,
      );
    });

    it.each(['existing', 'fallback'])(
      'should correlate the %s server ID across log, context, header and body',
      (strategy) => {
        const incomingId = randomUUID();
        const serverId = strategy === 'existing' ? randomUUID() : undefined;
        const fixture = createFixture({
          headers: Object.freeze({ 'x-request-id': incomingId }),
          requestId: serverId,
          method: 'GET',
        });

        filter.catch(new Error(syntheticSecret), fixture.host);

        const body = expectErrorResponse(fixture);
        expectSingleLog(
          'error',
          500,
          'INTERNAL_SERVER_ERROR',
          body.requestId,
          'GET',
        );
        expect(body.requestId).not.toBe(incomingId);
        if (serverId !== undefined) {
          expect(body.requestId).toBe(serverId);
        }
        const calls: unknown = loggerSpies.error.mock.calls;
        expect(JSON.stringify(calls)).not.toContain(incomingId);
      },
    );

    it.each(['development', 'production'])(
      'should exclude synthetic sensitive data from all logger arguments in %s',
      (environment) => {
        vi.stubEnv('NODE_ENV', environment);
        const secrets = {
          password: 'synthetic-password',
          token: 'synthetic-token',
          authorization: 'Bearer synthetic-authorization',
          cookie: 'session=synthetic-cookie',
          connection:
            'postgresql://synthetic-user:synthetic-password@synthetic-host/test',
          url: '/synthetic-path?token=synthetic-query',
          message: 'synthetic-exception-message',
          stack: 'synthetic-stack-trace',
          cause: 'synthetic-cause',
          clientId: 'synthetic-client-request-id',
        };
        const request = {
          headers: {
            authorization: secrets.authorization,
            cookie: secrets.cookie,
            'x-request-id': secrets.clientId,
          },
          method: secrets.token,
          body: { password: secrets.password, token: secrets.token },
          url: secrets.url,
          query: { token: secrets.token },
        };
        const fixture = createFixture(request);
        const exception = Object.assign(
          new HttpException(
            {
              message: secrets.message,
              password: secrets.password,
              connectionString: secrets.connection,
            },
            500,
            { cause: new Error(secrets.cause) },
          ),
          { stack: secrets.stack },
        );

        filter.catch(exception, fixture.host);

        expectSingleLog(
          'error',
          500,
          'INTERNAL_SERVER_ERROR',
          fixture.request.requestId,
        );
        const calls: unknown = Object.values(loggerSpies).map(
          (spy) => spy.mock.calls,
        );
        const serialized = JSON.stringify(calls);
        for (const secret of Object.values(secrets)) {
          expect(serialized).not.toContain(secret);
        }
      },
    );

    const responseStates = [
      {
        label: 'headers sent and still open',
        headersSent: true,
        writableEnded: false,
        destroyed: false,
      },
      {
        label: 'already ended',
        headersSent: true,
        writableEnded: true,
        destroyed: false,
      },
      {
        label: 'destroyed',
        headersSent: true,
        writableEnded: false,
        destroyed: true,
      },
    ];

    describe.each(responseStates)('$label response', (state) => {
      it.each([
        [403, 'warn', 'FORBIDDEN'],
        [500, 'error', 'INTERNAL_SERVER_ERROR'],
      ] satisfies [number, 'warn' | 'error', string][])(
        'should log HTTP %i before handling the response state',
        (status, level, code) => {
          const serverId = randomUUID();
          const fixture = createFixture(
            { headers: {}, requestId: serverId, method: 'PUT' },
            state,
          );
          filter.catch(
            new HttpException(syntheticSecret, status),
            fixture.host,
          );

          expectSingleLog(level, status, code, serverId, 'PUT');
          expect(fixture.response.setHeader).not.toHaveBeenCalled();
          expect(fixture.response.status).not.toHaveBeenCalled();
          expect(fixture.response.json).not.toHaveBeenCalled();
          if (state.writableEnded || state.destroyed) {
            expect(fixture.response.end).not.toHaveBeenCalled();
          } else {
            expect(fixture.response.end).toHaveBeenCalledExactlyOnceWith();
            expect(loggerSpies[level].mock.invocationCallOrder[0]).toBeLessThan(
              fixture.response.end.mock.invocationCallOrder[0],
            );
          }
        },
      );
    });

    it('should log a fallback UUID for a closed response without writing it to headers', () => {
      const incomingId = randomUUID();
      const fixture = createFixture(
        { headers: { 'x-request-id': incomingId } },
        { writableEnded: true },
      );

      filter.catch(new Error(syntheticSecret), fixture.host);

      expectSingleLog(
        'error',
        500,
        'INTERNAL_SERVER_ERROR',
        fixture.request.requestId,
      );
      expect(fixture.request.requestId).not.toBe(incomingId);
      expect(fixture.response.setHeader).not.toHaveBeenCalled();
      expect(fixture.response.status).not.toHaveBeenCalled();
      expect(fixture.response.json).not.toHaveBeenCalled();
      expect(fixture.response.end).not.toHaveBeenCalled();
    });

    it.each(['ws', 'rpc', 'background'])(
      'should not log HTTP metadata when rethrowing in %s context',
      (context) => {
        const fixture = createFixture();
        fixture.host.setType(context);
        const exception = new Error(syntheticSecret);

        expect(() => filter.catch(exception, fixture.host)).toThrow(exception);

        for (const spy of Object.values(loggerSpies)) {
          expect(spy).not.toHaveBeenCalled();
        }
      },
    );
  });
});
