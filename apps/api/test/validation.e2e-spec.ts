import {
  BadRequestException,
  Body,
  Controller,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsBoolean, IsDefined, IsInt, IsString } from 'class-validator';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { configureApp } from '../src/config/configure-app.js';

class ValidationTestDto {
  @IsDefined()
  @IsString()
  label: string;

  @IsDefined()
  @IsInt()
  count: number;

  @IsDefined()
  @IsBoolean()
  enabled: boolean;
}

@Controller('validation-fixture')
class ValidationTestController {
  readonly received: ValidationTestDto[] = [];

  @Post()
  create(@Body() dto: ValidationTestDto): ValidationTestDto {
    this.received.push(dto);
    return dto;
  }
}

describe('Global ValidationPipe (e2e)', () => {
  let app: INestApplication<App>;
  let controller: ValidationTestController;
  let validationPipe: ValidationPipe;
  const validPayload = { label: 'validation-fixture', count: 7, enabled: true };
  const missingFields = [
    { field: 'label', payload: { count: 7, enabled: true } },
    { field: 'count', payload: { label: 'validation-fixture', enabled: true } },
    { field: 'enabled', payload: { label: 'validation-fixture', count: 7 } },
  ];
  const invalidTypes = [
    { field: 'label', value: {}, message: 'label must be a string' },
    { field: 'count', value: null, message: 'count must be an integer number' },
    { field: 'enabled', value: [], message: 'enabled must be a boolean value' },
  ];

  function expectValidationError(response: request.Response): void {
    const body: unknown = response.body;
    if (typeof body !== 'object' || body === null) {
      throw new Error('Expected a validation error object');
    }
    expect(Object.keys(body).sort()).toEqual(
      ['statusCode', 'code', 'message', 'timestamp', 'requestId'].sort(),
    );
    const timestampMatcher: unknown = expect.stringMatching(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
    const requestIdMatcher: unknown = expect.stringMatching(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(body).toEqual({
      statusCode: 400,
      code: 'BAD_REQUEST',
      message: 'Dữ liệu yêu cầu không hợp lệ.',
      timestamp: timestampMatcher,
      requestId: requestIdMatcher,
    });
    if (!('timestamp' in body) || typeof body.timestamp !== 'string') {
      throw new Error('Expected an ISO timestamp');
    }
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
    expect(body).toHaveProperty('requestId', response.headers['x-request-id']);
    expect(response.status).toBe(400);
  }

  async function pipeError(payload: unknown): Promise<unknown> {
    try {
      await validationPipe.transform(payload, {
        type: 'body',
        metatype: ValidationTestDto,
      });
    } catch (exception: unknown) {
      expect(exception).toBeInstanceOf(BadRequestException);
      if (exception instanceof BadRequestException) {
        return exception.getResponse();
      }
      throw exception;
    }
    throw new Error('Expected the registered ValidationPipe to reject input');
  }

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      controllers: [ValidationTestController],
    }).compile();

    controller = moduleFixture.get(ValidationTestController);
    app = moduleFixture.createNestApplication<INestApplication<App>>();
    const registration = vi.spyOn(app, 'useGlobalPipes');
    try {
      configureApp(app);
      expect(registration).toHaveBeenCalledTimes(1);
      const pipes: readonly unknown[] = registration.mock.calls.flat();
      expect(pipes).toHaveLength(1);
      const pipe = pipes[0];
      if (!(pipe instanceof ValidationPipe)) {
        throw new Error(
          'Expected the actual globally registered ValidationPipe',
        );
      }
      validationPipe = pipe;
    } finally {
      registration.mockRestore();
    }
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it('VT-01: accepts a valid payload with HTTP 201 and preserves its data', async () => {
    await request(app.getHttpServer())
      .post('/validation-fixture')
      .send(validPayload)
      .expect(201, validPayload);

    expect(controller.received).toEqual([validPayload]);
  });

  it.each(missingFields)(
    'VT-02: rejects a missing required $field with HTTP 400',
    async ({ payload }) => {
      const response = await request(app.getHttpServer())
        .post('/validation-fixture')
        .send(payload)
        .expect(400);
      expectValidationError(response);
      expect(controller.received).toHaveLength(0);
    },
  );

  it.each(invalidTypes)(
    'VT-03: rejects an invalid $field type with HTTP 400',
    async ({ field, value }) => {
      const response = await request(app.getHttpServer())
        .post('/validation-fixture')
        .send({ ...validPayload, [field]: value })
        .expect(400);
      expectValidationError(response);
      expect(controller.received).toHaveLength(0);
    },
  );

  it('VT-04: rejects an extra property before calling the handler', async () => {
    const response = await request(app.getHttpServer())
      .post('/validation-fixture')
      .send({ ...validPayload, extra: 'unexpected' })
      .expect(400);
    expectValidationError(response);
    expect(controller.received).toHaveLength(0);
  });

  it('VT-05: uses runtime DTO metadata and passes a class instance to the handler', async () => {
    const parameterTypes: unknown = Reflect.getMetadata(
      'design:paramtypes',
      ValidationTestController.prototype,
      'create',
    );
    expect(parameterTypes).toEqual([ValidationTestDto]);

    await request(app.getHttpServer())
      .post('/validation-fixture')
      .send(validPayload)
      .expect(201, validPayload);

    expect(controller.received).toHaveLength(1);
    expect(controller.received[0]).toBeInstanceOf(ValidationTestDto);
    expect(controller.received[0]).toEqual(validPayload);
  });

  it.each([
    { conversion: 'number to string', field: 'label', value: 42 },
    { conversion: 'numeric string to number', field: 'count', value: '7' },
    { conversion: 'false string to boolean', field: 'enabled', value: 'false' },
    { conversion: 'true string to boolean', field: 'enabled', value: 'true' },
  ])(
    'VT-06: does not implicitly convert $conversion',
    async ({ field, value }) => {
      const response = await request(app.getHttpServer())
        .post('/validation-fixture')
        .send({ ...validPayload, [field]: value })
        .expect(400);

      expectValidationError(response);
      expect(controller.received).toHaveLength(0);
    },
  );

  it('VT-07: excludes synthetic sensitive values and the raw request from errors', async () => {
    const password = 'synthetic-password-ET03';
    const token = 'synthetic-token-ET03';
    const rawMarker = 'synthetic-raw-request-ET03';
    const payload = {
      ...validPayload,
      label: { password, token },
      extra: { rawMarker },
    };

    const response = await request(app.getHttpServer())
      .post('/validation-fixture')
      .send(payload)
      .expect(400);
    expectValidationError(response);
    for (const sensitiveValue of [password, token, rawMarker]) {
      expect(response.text).not.toContain(sensitiveValue);
    }
    expect(response.text).not.toContain(JSON.stringify(payload));
    expect(controller.received).toHaveLength(0);
  });

  describe('IP-02: constraint messages from the registered pipe', () => {
    it.each(missingFields)(
      'preserves the required $field message',
      async ({ field, payload }) => {
        const body = await pipeError(payload);
        const messageMatcher: unknown = expect.arrayContaining([
          `${field} should not be null or undefined`,
        ]);
        expect(body).toMatchObject({
          statusCode: 400,
          message: messageMatcher,
        });
      },
    );

    it.each(invalidTypes)(
      'preserves the invalid $field type message',
      async ({ field, value, message }) => {
        const body = await pipeError({ ...validPayload, [field]: value });
        const messageMatcher: unknown = expect.arrayContaining([message]);
        expect(body).toMatchObject({
          statusCode: 400,
          message: messageMatcher,
        });
      },
    );

    it('preserves the whitelist constraint message', async () => {
      const body = await pipeError({ ...validPayload, extra: 'unexpected' });
      expect(body).toMatchObject({
        statusCode: 400,
        message: ['property extra should not exist'],
      });
    });

    it('preserves constraint evidence without exposing synthetic sensitive input', async () => {
      const password = 'synthetic-password-ET03';
      const token = 'synthetic-token-ET03';
      const rawMarker = 'synthetic-raw-request-ET03';
      const payload = {
        ...validPayload,
        label: { password, token },
        extra: { rawMarker },
      };
      const body = await pipeError(payload);
      const messageMatcher: unknown = expect.arrayContaining([
        'label must be a string',
        'property extra should not exist',
      ]);
      expect(body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: messageMatcher,
      });
      for (const sensitiveValue of [password, token, rawMarker]) {
        expect(JSON.stringify(body)).not.toContain(sensitiveValue);
      }
      expect(JSON.stringify(body)).not.toContain(JSON.stringify(payload));
    });
  });
});
