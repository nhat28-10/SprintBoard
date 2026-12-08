import {
  Body,
  ConsoleLogger,
  Controller,
  Get,
  HttpException,
  Logger,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { INestApplication, LoggerService } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter.js';
import type { ErrorResponse } from '../src/common/interfaces/error-response.interface.js';
import { RequestIdMiddleware } from '../src/common/middleware/request-id.middleware.js';
import type { RequestIdContext } from '../src/common/middleware/request-id.middleware.js';
import { configureApp } from '../src/config/configure-app.js';

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const secrets = {
  password: 'synthetic-password-ET04',
  token: 'synthetic-token-ET04',
  authorization: 'Bearer synthetic-authorization-ET04',
  cookie: 'session=synthetic-cookie-ET04',
  connection:
    'postgresql://synthetic-user:synthetic-password@synthetic-host/test',
  rawBody: 'synthetic-raw-body-ET04',
  url: 'synthetic-url-query-ET04',
  message: 'synthetic-exception-message-ET04',
  stack: 'synthetic-stack-ET04',
  cause: 'synthetic-cause-ET04',
  clientId: 'synthetic-client-request-id-ET04',
};

@Controller('exception-fixture')
class ExceptionTestController {
  bodyCalls = 0;

  @Get('success')
  success() {
    return { ok: true };
  }

  @Get('status/:status')
  status(@Param('status') status: string): never {
    throw new HttpException(
      { message: secrets.message, password: secrets.password },
      Number(status),
    );
  }

  @Get('unknown')
  unknown(): never {
    const exception = Object.assign(
      new Error(secrets.message, { cause: new Error(secrets.cause) }),
      { connectionString: secrets.connection },
    );
    exception.stack = secrets.stack;
    throw exception;
  }

  @Post('body')
  body(@Body() body: unknown): unknown {
    this.bodyCalls += 1;
    return body;
  }

  @Get('sent')
  sent(@Res() response: Response<unknown>): never {
    response.status(200);
    response.setHeader('content-type', 'text/plain');
    response.write('partial-response');
    response.flushHeaders();
    throw new Error(secrets.message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('Expected a string');
  }
  return value;
}

function expectContract(
  response: request.Response,
  statusCode: number,
  code: string,
  message: string,
): ErrorResponse {
  const body: unknown = response.body;
  if (!isRecord(body)) {
    throw new Error('Expected an error response object');
  }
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
  const timestamp = requireString(body.timestamp);
  const requestId = requireString(body.requestId);
  expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  expect(new Date(timestamp).toISOString()).toBe(timestamp);
  expect(response.status).toBe(statusCode);
  expect(response.headers['x-request-id']).toBe(requestId);
  return { statusCode, code, message, timestamp, requestId };
}

type WriteCallback = (error?: Error | null) => void;

function captureWrites(chunks: string[]): typeof process.stdout.write {
  return (
    chunk: string | Uint8Array,
    encodingOrCallback?: BufferEncoding | WriteCallback,
    callback?: WriteCallback,
  ): boolean => {
    chunks.push(
      typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'),
    );
    const done =
      typeof encodingOrCallback === 'function' ? encodingOrCallback : callback;
    done?.();
    return true;
  };
}

describe('Exception handling and JSON logs (e2e)', () => {
  let app: INestApplication<App>;
  let controller: ExceptionTestController;
  let previousLogger: LoggerService;
  let jsonLogger: ConsoleLogger;
  let stdout: string[];
  let stderr: string[];
  let middlewareIds: string[];
  let middlewareSpy: MockInstance<RequestIdMiddleware['use']>;
  let filterSpy: MockInstance<GlobalExceptionFilter['catch']>;

  function logs(): Record<string, unknown>[] {
    return [...stdout, ...stderr]
      .join('')
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '')
      .map((line) => {
        expect(line).not.toContain('\u001b');
        const entry: unknown = JSON.parse(line);
        if (!isRecord(entry)) {
          throw new Error('Expected a JSON log record');
        }
        return entry;
      });
  }

  function httpLogs(): Record<string, unknown>[] {
    return logs().filter(
      (entry) =>
        isRecord(entry.message) && entry.message.event === 'http_exception',
    );
  }

  function expectLog(
    level: 'warn' | 'error',
    statusCode: number,
    code: string,
    requestId: string,
    method = 'GET',
  ): void {
    const entries = httpLogs();
    expect(entries).toHaveLength(1);
    const entry = entries[0];
    if (!entry) {
      throw new Error('Expected one HTTP exception log');
    }
    const timestampMatcher: unknown = expect.any(Number);
    expect(entry).toMatchObject({
      level,
      context: 'GlobalExceptionFilter',
      timestamp: timestampMatcher,
    });
    expect(entry.message).toEqual({
      event: 'http_exception',
      statusCode,
      code,
      method,
      requestId,
    });
    expect(entry).not.toHaveProperty('stack');
    expect(entry).not.toHaveProperty('error');
    expect(entry).not.toHaveProperty('params');
  }

  function expectMiddlewareBeforeFilter(requestId: string): void {
    expect(middlewareSpy).toHaveBeenCalledTimes(1);
    expect(filterSpy).toHaveBeenCalledTimes(1);
    expect(middlewareIds).toEqual([requestId]);
    expect(middlewareSpy.mock.invocationCallOrder[0]).toBeLessThan(
      filterSpy.mock.invocationCallOrder[0],
    );
    expect(controller.bodyCalls).toBe(0);
  }

  beforeEach(async () => {
    previousLogger = new Logger().localInstance;
    stdout = [];
    stderr = [];
    middlewareIds = [];
    vi.spyOn(process.stdout, 'write').mockImplementation(captureWrites(stdout));
    vi.spyOn(process.stderr, 'write').mockImplementation(captureWrites(stderr));
    middlewareSpy = vi.spyOn(RequestIdMiddleware.prototype, 'use');
    filterSpy = vi.spyOn(GlobalExceptionFilter.prototype, 'catch');
    const moduleFixture = await Test.createTestingModule({
      controllers: [ExceptionTestController],
    }).compile();
    controller = moduleFixture.get(ExceptionTestController);
    jsonLogger = new ConsoleLogger({
      json: true,
      colors: false,
      logLevels: ['log', 'warn', 'error', 'fatal'],
    });
    app = moduleFixture.createNestApplication<INestApplication<App>>({
      logger: jsonLogger,
    });
    configureApp(app);
    app.use(
      (req: RequestIdContext, _res: Response<unknown>, next: NextFunction) => {
        middlewareIds.push(requireString(req.requestId));
        next();
      },
    );
    await app.init();
  });

  afterEach(async () => {
    try {
      await app?.close();
    } finally {
      Logger.overrideLogger(previousLogger ?? false);
      vi.restoreAllMocks();
    }
  });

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
    [418, 'HTTP_ERROR', 'Yêu cầu thất bại.'],
  ] satisfies [number, string, string][])(
    'EX-01/03/07: preserves HTTP %i with its safe contract and log policy',
    async (status, code, message) => {
      const response = await request(app.getHttpServer())
        .get(`/exception-fixture/status/${status}`)
        .expect(status);
      const body = expectContract(response, status, code, message);
      if (status === 403 || status === 429) {
        expectLog('warn', status, code, body.requestId);
      } else if (status >= 500) {
        expectLog('error', status, code, body.requestId);
      } else {
        expect(httpLogs()).toHaveLength(0);
      }
      expect([...stdout, ...stderr, response.text].join('')).not.toContain(
        secrets.message,
      );
    },
  );

  it('EX-02/06: returns generic 500 and excludes sensitive input from response and JSON logs', async () => {
    const response = await request(app.getHttpServer())
      .get('/exception-fixture/unknown')
      .query({ token: secrets.token, marker: secrets.url })
      .set('authorization', secrets.authorization)
      .set('cookie', secrets.cookie)
      .set('x-request-id', secrets.clientId)
      .send({
        password: secrets.password,
        token: secrets.token,
        rawBody: secrets.rawBody,
      })
      .expect(500);
    const body = expectContract(
      response,
      500,
      'INTERNAL_SERVER_ERROR',
      'Đã xảy ra lỗi hệ thống.',
    );
    expectLog('error', 500, 'INTERNAL_SERVER_ERROR', body.requestId);
    const output = [...stdout, ...stderr, response.text].join('');
    for (const secret of Object.values(secrets)) {
      expect(output).not.toContain(secret);
    }
  });

  it('EX-05: successful requests receive independent server UUIDs and ignore an incoming UUID', async () => {
    const incoming = randomUUID();
    const first = await request(app.getHttpServer())
      .get('/exception-fixture/success')
      .set('x-request-id', incoming)
      .expect(200, { ok: true });
    const second = await request(app.getHttpServer())
      .get('/exception-fixture/success')
      .expect(200, { ok: true });
    const firstId = requireString(first.headers['x-request-id']);
    const secondId = requireString(second.headers['x-request-id']);
    expect(firstId).toMatch(uuidV4Pattern);
    expect(secondId).toMatch(uuidV4Pattern);
    expect(firstId).not.toBe(secondId);
    expect(firstId).not.toBe(incoming);
    expect(middlewareIds).toEqual([firstId, secondId]);
    expect(filterSpy).not.toHaveBeenCalled();
    expect(httpLogs()).toHaveLength(0);
  });

  it('EX-05/08: middleware runs before malformed JSON is rejected and its UUID reaches the response', async () => {
    const response = await request(app.getHttpServer())
      .post('/exception-fixture/body')
      .type('json')
      .set('x-request-id', secrets.clientId)
      .send(`{"password":"${secrets.password}",broken`)
      .expect(400);
    const body = expectContract(
      response,
      400,
      'BAD_REQUEST',
      'Dữ liệu yêu cầu không hợp lệ.',
    );
    expectMiddlewareBeforeFilter(body.requestId);
    expect(httpLogs()).toHaveLength(0);
    expect([...stdout, ...stderr, response.text].join('')).not.toContain(
      secrets.password,
    );
  });

  it('EX-05/08: middleware runs before the unchanged parser limit rejects an oversized body', async () => {
    const response = await request(app.getHttpServer())
      .post('/exception-fixture/body')
      .send({ marker: secrets.rawBody, data: 'x'.repeat(128 * 1024) })
      .expect(413);
    const body = expectContract(
      response,
      413,
      'PAYLOAD_TOO_LARGE',
      'Dữ liệu yêu cầu quá lớn.',
    );
    expectMiddlewareBeforeFilter(body.requestId);
    expect(httpLogs()).toHaveLength(0);
    expect([...stdout, ...stderr, response.text].join('')).not.toContain(
      secrets.rawBody,
    );
  });

  it('EX-08: unknown routes return a safe 404 without logging the raw URL', async () => {
    const response = await request(app.getHttpServer())
      .get(`/unknown-${secrets.url}`)
      .query({ token: secrets.token })
      .expect(404);
    expectContract(response, 404, 'NOT_FOUND', 'Không tìm thấy tài nguyên.');
    expect(httpLogs()).toHaveLength(0);
    const output = [...stdout, ...stderr, response.text].join('');
    expect(output).not.toContain(secrets.url);
    expect(output).not.toContain(secrets.token);
  });

  it('EX-07/08: an exception after headers ends the original response and logs the classified 500 once', async () => {
    const response = await request(app.getHttpServer())
      .get('/exception-fixture/sent')
      .expect(200, 'partial-response');
    const requestId = requireString(response.headers['x-request-id']);
    expect(requestId).toMatch(uuidV4Pattern);
    expect(middlewareIds).toEqual([requestId]);
    expect(filterSpy).toHaveBeenCalledTimes(1);
    expectLog('error', 500, 'INTERNAL_SERVER_ERROR', requestId);
    expect(response.text).not.toContain('statusCode');
    expect([...stdout, ...stderr, response.text].join('')).not.toContain(
      secrets.message,
    );
  });

  it('EX-07: startup logs are parseable JSON without ANSI codes and are separate from HTTP error logs', () => {
    const entries = logs();
    expect(
      entries.some(
        (entry) => entry.context === 'NestApplication' && entry.level === 'log',
      ),
    ).toBe(true);
    expect(httpLogs()).toHaveLength(0);
  });

  it('EX-09: production AppModule preserves GET / and excludes every test-only route', async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const productionApp = moduleFixture.createNestApplication<
      INestApplication<App>
    >({ logger: jsonLogger });
    try {
      configureApp(productionApp);
      await productionApp.init();
      await request(productionApp.getHttpServer())
        .get('/')
        .expect(200, 'Hello World!');
      for (const path of [
        '/exception-fixture/success',
        '/exception-fixture/status/400',
        '/exception-fixture/unknown',
        '/exception-fixture/sent',
      ]) {
        const response = await request(productionApp.getHttpServer())
          .get(path)
          .expect(404);
        expectContract(
          response,
          404,
          'NOT_FOUND',
          'Không tìm thấy tài nguyên.',
        );
      }
      for (const path of ['/exception-fixture/body', '/validation-fixture']) {
        const response = await request(productionApp.getHttpServer())
          .post(path)
          .send({})
          .expect(404);
        expectContract(
          response,
          404,
          'NOT_FOUND',
          'Không tìm thấy tài nguyên.',
        );
      }
      expect(httpLogs()).toHaveLength(0);
    } finally {
      await productionApp.close();
    }
  });
});
