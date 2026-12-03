import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { RequestIdMiddleware } from './request-id.middleware.js';
import type { RequestIdContext } from './request-id.middleware.js';

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createRequest(headers: Request['headers'] = {}): RequestIdContext {
  return { headers };
}

function createResponse() {
  return { setHeader: vi.fn<Response['setHeader']>() };
}

describe('RequestIdMiddleware', () => {
  const middleware = new RequestIdMiddleware();

  it('should assign a UUID v4 when no incoming request ID exists', () => {
    const request = createRequest();
    const response = createResponse();

    expectTypeOf<Request>().toExtend<RequestIdContext>();
    expectTypeOf<RequestIdMiddleware['use']>().toExtend<RequestHandler>();

    middleware.use(request, response, vi.fn<() => void>());

    expect(request.requestId).toMatch(uuidV4Pattern);
    expect(response.setHeader).toHaveBeenCalledWith(
      'x-request-id',
      request.requestId,
    );
  });

  it('should generate a server ID even when the incoming ID is a valid UUID v4', () => {
    const incomingId = randomUUID();
    const request = createRequest({ 'x-request-id': incomingId });
    const response = createResponse();

    middleware.use(request, response, vi.fn<() => void>());

    expect(request.requestId).toMatch(uuidV4Pattern);
    expect(request.requestId).not.toBe(incomingId);
    expect(response.setHeader).toHaveBeenCalledExactlyOnceWith(
      'x-request-id',
      request.requestId,
    );
  });

  it.each([
    { label: 'client-controlled text', value: 'client-controlled-id' },
    { label: 'empty ID', value: '' },
    { label: 'header injection', value: 'spoofed\r\nx-injected: true' },
    { label: 'oversized ID', value: 'x'.repeat(1024) },
  ])('should not reflect an incoming $label in the response', ({ value }) => {
    const request = createRequest({ 'x-request-id': value });
    const response = createResponse();

    middleware.use(request, response, vi.fn<() => void>());

    expect(request.requestId).toMatch(uuidV4Pattern);
    expect(request.requestId).not.toBe(value);
    expect(response.setHeader).toHaveBeenCalledExactlyOnceWith(
      'x-request-id',
      request.requestId,
    );
  });

  it('should put the same UUID in the request context and response header', () => {
    const request = createRequest();
    const response = createResponse();

    middleware.use(request, response, vi.fn<() => void>());

    expect(response.setHeader).toHaveBeenCalledExactlyOnceWith(
      'x-request-id',
      expect.stringMatching(uuidV4Pattern),
    );
    expect(response.setHeader.mock.calls[0]?.[1]).toBe(request.requestId);
  });

  it('should assign different UUIDs to two requests', () => {
    const firstRequest = createRequest();
    const secondRequest = createRequest();
    const firstResponse = createResponse();
    const secondResponse = createResponse();

    middleware.use(firstRequest, firstResponse, vi.fn<() => void>());
    middleware.use(secondRequest, secondResponse, vi.fn<() => void>());

    expect(firstRequest.requestId).toMatch(uuidV4Pattern);
    expect(secondRequest.requestId).toMatch(uuidV4Pattern);
    expect(firstRequest.requestId).not.toBe(secondRequest.requestId);
    expect(firstResponse.setHeader).toHaveBeenCalledExactlyOnceWith(
      'x-request-id',
      firstRequest.requestId,
    );
    expect(secondResponse.setHeader).toHaveBeenCalledExactlyOnceWith(
      'x-request-id',
      secondRequest.requestId,
    );
  });

  it('should call next exactly once after setting the context and header', () => {
    const request = createRequest();
    const response = createResponse();
    const next = vi.fn<() => void>(() => {
      expect(request.requestId).toMatch(uuidV4Pattern);
      expect(response.setHeader).toHaveBeenCalledExactlyOnceWith(
        'x-request-id',
        request.requestId,
      );
    });

    middleware.use(request, response, next);

    expect(next).toHaveBeenCalledExactlyOnceWith();
  });

  it('should preserve incoming headers and their original reference', () => {
    const headers = Object.freeze({
      'x-request-id': 'synthetic-client-id',
      authorization: 'Bearer synthetic-token',
      accept: 'application/json',
      'x-custom-header': 'synthetic-value',
    });
    const originalHeaders = { ...headers };
    const request = createRequest(headers);

    middleware.use(request, createResponse(), vi.fn<() => void>());

    expect(request.headers).toBe(headers);
    expect(request.headers).toEqual(originalHeaders);
  });
});
