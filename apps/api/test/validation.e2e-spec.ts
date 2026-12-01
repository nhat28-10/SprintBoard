import { Body, Controller, Post } from '@nestjs/common';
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
  const validPayload = { label: 'validation-fixture', count: 7, enabled: true };

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      controllers: [ValidationTestController],
    }).compile();

    controller = moduleFixture.get(ValidationTestController);
    app = moduleFixture.createNestApplication<INestApplication<App>>();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('VT-01: accepts a valid payload with HTTP 201 and preserves its data', async () => {
    await request(app.getHttpServer())
      .post('/validation-fixture')
      .send(validPayload)
      .expect(201, validPayload);

    expect(controller.received).toEqual([validPayload]);
  });

  it.each([
    { field: 'label', payload: { count: 7, enabled: true } },
    { field: 'count', payload: { label: 'validation-fixture', enabled: true } },
    { field: 'enabled', payload: { label: 'validation-fixture', count: 7 } },
  ])(
    'VT-02: rejects a missing required $field with HTTP 400',
    async ({ field, payload }) => {
      const response = await request(app.getHttpServer())
        .post('/validation-fixture')
        .send(payload)
        .expect(400);
      const body: unknown = response.body;

      expect(body).toMatchObject({
        statusCode: 400,
        message: expect.arrayContaining([
          `${field} should not be null or undefined`,
        ]),
      });
      expect(controller.received).toHaveLength(0);
    },
  );

  it.each([
    { field: 'label', value: {}, message: 'label must be a string' },
    { field: 'count', value: null, message: 'count must be an integer number' },
    { field: 'enabled', value: [], message: 'enabled must be a boolean value' },
  ])(
    'VT-03: rejects an invalid $field type with HTTP 400',
    async ({ field, value, message }) => {
      const response = await request(app.getHttpServer())
        .post('/validation-fixture')
        .send({ ...validPayload, [field]: value })
        .expect(400);
      const body: unknown = response.body;

      expect(body).toMatchObject({
        statusCode: 400,
        message: expect.arrayContaining([message]),
      });
      expect(controller.received).toHaveLength(0);
    },
  );

  it('VT-04: rejects an extra property before calling the handler', async () => {
    const response = await request(app.getHttpServer())
      .post('/validation-fixture')
      .send({ ...validPayload, extra: 'unexpected' })
      .expect(400);
    const body: unknown = response.body;

    expect(body).toMatchObject({
      statusCode: 400,
      message: ['property extra should not exist'],
    });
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
      await request(app.getHttpServer())
        .post('/validation-fixture')
        .send({ ...validPayload, [field]: value })
        .expect(400);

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
    const body: unknown = response.body;

    expect(body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: expect.arrayContaining([
        'label must be a string',
        'property extra should not exist',
      ]),
    });
    for (const sensitiveValue of [password, token, rawMarker]) {
      expect(response.text).not.toContain(sensitiveValue);
    }
    expect(response.text).not.toContain(JSON.stringify(payload));
    expect(controller.received).toHaveLength(0);
  });
});
