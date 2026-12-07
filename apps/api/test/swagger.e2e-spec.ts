import type { INestApplication } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { MockInstance } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/config/configure-app.js';
import type { NodeEnvironment } from '../src/config/env.validation.js';

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const errorFields = ['statusCode', 'code', 'message', 'timestamp', 'requestId'];
const yamlPaths = ['/api/docs-yaml', '/api/docs.yaml', '/api/docs/yaml'];
const assetPaths = [
  '/api/docs/swagger-ui.css',
  '/api/docs/swagger-ui-bundle.js',
  '/api/docs/swagger-ui-standalone-preset.js',
  '/api/docs/swagger-ui-init.js',
  '/api/docs/favicon-32x32.png',
];
const documentationPaths = [
  '/api/docs',
  '/api/docs/',
  '/api/docs-json',
  ...yamlPaths,
  ...assetPaths,
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error('Expected a JSON object');
  }
  return value;
}

async function createApp(nodeEnvironment?: NodeEnvironment) {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>({
    logger: false,
  });
  try {
    configureApp(app, nodeEnvironment);
    await app.init();
    return app;
  } catch (error: unknown) {
    await app.close();
    throw error;
  }
}

async function expectPublicHello(app: INestApplication<App>) {
  const clientId = randomUUID();
  const response = await request(app.getHttpServer())
    .get('/')
    .set('x-request-id', clientId)
    .expect(200)
    .expect('Content-Type', 'text/plain; charset=utf-8')
    .expect('Hello World!');
  const requestId: unknown = response.headers['x-request-id'];
  expect(requestId).toEqual(expect.stringMatching(uuidV4Pattern));
  expect(requestId).not.toBe(clientId);
  return response;
}

describe.each(['development', 'test'] satisfies NodeEnvironment[])(
  'Swagger enabled in %s (e2e)',
  (nodeEnvironment) => {
    let app: INestApplication<App>;
    let document: Record<string, unknown>;

    beforeAll(async () => {
      app = await createApp(nodeEnvironment);
      const response = await request(app.getHttpServer())
        .get('/api/docs-json')
        .expect(200)
        .expect('Content-Type', /application\/json/);
      const body: unknown = response.body;
      document = record(body);
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    afterAll(async () => {
      await app?.close();
    });

    it('SW-01: serves Swagger UI with local assets and the explorer disabled', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/docs')
        .expect(200)
        .expect('Content-Type', /text\/html/);
      expect(response.text).toContain('id="swagger-ui"');
      expect(response.text).toContain('./docs/swagger-ui-bundle.js');
      expect(response.text).toContain(
        '.swagger-ui .topbar .download-url-wrapper { display: none }',
      );
      expect(response.text).not.toMatch(/(?:src|href)=['"]https?:\/\//i);
    });

    it.each(assetPaths)('SW-01: serves the asset %s', async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(200);
      expect(response.headers['content-type']).toMatch(
        path.endsWith('.css')
          ? /text\/css/
          : path.endsWith('.png')
            ? /image\/png/
            : /(?:application|text)\/javascript/,
      );
      expect(Number(response.headers['content-length'])).toBeGreaterThan(0);
    });

    it('SW-02: documents only the existing API with approved metadata', () => {
      expect(document.openapi).toEqual(expect.stringMatching(/^3\.0\.\d+$/));
      expect(document.info).toMatchObject({
        title: 'SprintBoard API',
        description: 'Tài liệu REST API của SprintBoard.',
        version: '0.1.0',
      });
      expect(Object.keys(record(document.paths))).toEqual(['/']);
      const operation = record(record(record(document.paths)['/']).get);
      expect(operation.summary).toBe('Lấy lời chào mặc định');
      expect(operation.description).toBe(
        'API công khai trả về lời chào mặc định của SprintBoard.',
      );
      expect(operation.tags).toEqual(['Ứng dụng']);
      expect(Object.keys(record(operation.responses))).toEqual(['200']);
    });

    it.each(yamlPaths)('SW-03: does not expose YAML at %s', async (path) => {
      await request(app.getHttpServer()).get(path).expect(404);
    });

    it('SW-04: declares bearer JWT without requiring authentication', async () => {
      const schemes = record(record(document.components).securitySchemes);
      expect(Object.keys(schemes)).toEqual(['bearer']);
      expect(schemes.bearer).toMatchObject({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      });
      expect(document).not.toHaveProperty('security');
      const operation = record(record(record(document.paths)['/']).get);
      expect(operation).not.toHaveProperty('security');
      await expectPublicHello(app);
    });

    it('SW-05: registers exactly five required error fields and approved examples', () => {
      const schemas = record(record(document.components).schemas);
      const schema = record(schemas.ErrorResponseDto);
      expect(schema.type).toBe('object');
      expect(schema.required).toEqual(expect.arrayContaining(errorFields));
      expect(schema.required).toHaveLength(5);
      const properties = record(schema.properties);
      expect(Object.keys(properties).sort()).toEqual([...errorFields].sort());
      expect(properties.statusCode).toMatchObject({
        type: 'integer',
        example: 400,
      });
      expect(properties.code).toMatchObject({
        type: 'string',
        example: 'BAD_REQUEST',
      });
      expect(properties.message).toMatchObject({
        type: 'string',
        example: 'Dữ liệu yêu cầu không hợp lệ.',
      });
      expect(properties.timestamp).toMatchObject({
        type: 'string',
        format: 'date-time',
      });
      expect(properties.requestId).toMatchObject({
        type: 'string',
        format: 'uuid',
      });
      const timestamp = record(properties.timestamp).example;
      if (typeof timestamp !== 'string') {
        throw new Error('Expected a timestamp example');
      }
      expect(new Date(timestamp).toISOString()).toBe(timestamp);
      expect(record(properties.requestId).example).toEqual(
        expect.stringMatching(uuidV4Pattern),
      );
    });

    it('SW-05: preserves safe Vietnamese errors, codes, status and request ID', async () => {
      const response = await request(app.getHttpServer())
        .get('/swagger-unknown-resource')
        .expect(404);
      const body: unknown = response.body;
      const error = record(body);
      expect(Object.keys(error).sort()).toEqual([...errorFields].sort());
      expect(error).toMatchObject({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy tài nguyên.',
        requestId: response.headers['x-request-id'],
      });
      expect(error.requestId).toEqual(expect.stringMatching(uuidV4Pattern));
    });

    it('SW-06: matches the runtime status, body, content type and response header', async () => {
      const response = await expectPublicHello(app);
      const operation = record(record(record(document.paths)['/']).get);
      const success = record(record(operation.responses)['200']);
      const content = record(success.content);
      expect(Object.keys(content)).toEqual(['text/plain']);
      expect(record(content['text/plain']).schema).toMatchObject({
        type: 'string',
        example: response.text,
      });
      expect(record(record(success.headers)['x-request-id']).schema).toEqual({
        type: 'string',
        format: 'uuid',
      });
    });

    it('SW-07: serves same-origin docs without secrets or persisted authorization', async () => {
      const secret = 'synthetic-ET05-secret-not-for-documentation';
      vi.stubEnv('ET05_SYNTHETIC_SECRET', secret);
      expect(document.servers).toEqual([{ url: '/' }]);
      for (const path of [
        '/api/docs',
        '/api/docs-json',
        '/api/docs/swagger-ui-init.js',
      ]) {
        const response = await request(app.getHttpServer())
          .get(path)
          .set('authorization', `Bearer ${secret}`)
          .set('cookie', `session=${secret}`)
          .query({ token: secret })
          .expect(200);
        expect(response.text).not.toContain(secret);
        expect(response.text).not.toMatch(
          /https?:\/\/(?:localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/i,
        );
        expect(response.text).not.toMatch(/(?:postgres(?:ql)?:\/\/|sk-proj-)/i);
        if (path.endsWith('swagger-ui-init.js')) {
          expect(response.text).toMatch(/"persistAuthorization"\s*:\s*false/);
          expect(response.text).not.toMatch(
            /"persistAuthorization"\s*:\s*true/,
          );
          expect(response.text).not.toMatch(/"(?:authAction|initOAuth)"\s*:/);
        }
      }
    });
  },
);

describe.each([
  { label: 'production', environment: 'production' },
  { label: 'omitted environment', environment: undefined },
] satisfies { label: string; environment: NodeEnvironment | undefined }[])(
  'Swagger disabled with $label (e2e)',
  ({ environment }) => {
    let app: INestApplication<App>;
    let setup: MockInstance<typeof SwaggerModule.setup>;
    let originalNodeEnvironment: string | undefined;

    beforeAll(async () => {
      originalNodeEnvironment = process.env.NODE_ENV;
      // Prove that shared configuration does not fall back to process.env.
      vi.stubEnv('NODE_ENV', 'development');
      setup = vi.spyOn(SwaggerModule, 'setup');
      app = await createApp(environment);
    });

    afterAll(async () => {
      try {
        await app?.close();
      } finally {
        setup?.mockRestore();
        vi.unstubAllEnvs();
        expect(process.env.NODE_ENV).toBe(originalNodeEnvironment);
      }
    });

    it('SW-03: never calls SwaggerModule.setup()', () => {
      expect(setup).not.toHaveBeenCalled();
    });

    it.each(documentationPaths)('SW-03: returns 404 for %s', async (path) => {
      const response = await request(app.getHttpServer()).get(path).expect(404);
      const body: unknown = response.body;
      expect(record(body)).toMatchObject({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy tài nguyên.',
      });
    });

    it('SW-04/06: preserves public GET / while documentation is disabled', async () => {
      await expectPublicHello(app);
    });
  },
);
