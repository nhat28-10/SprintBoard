import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { ErrorResponse } from '../interfaces/error-response.interface.js';
import type { RequestIdContext } from '../middleware/request-id.middleware.js';

const errorMapping: Readonly<
  Partial<Record<number, Pick<ErrorResponse, 'code' | 'message'>>>
> = {
  400: { code: 'BAD_REQUEST', message: 'Invalid request' },
  401: { code: 'UNAUTHORIZED', message: 'Authentication required' },
  403: { code: 'FORBIDDEN', message: 'Access denied' },
  404: { code: 'NOT_FOUND', message: 'Resource not found' },
  409: { code: 'CONFLICT', message: 'Resource conflict' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload too large' },
  422: { code: 'UNPROCESSABLE_ENTITY', message: 'Unable to process request' },
  429: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' },
  500: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
  503: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' },
};

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type HttpRequestContext = RequestIdContext & { method?: unknown };

const httpMethods: ReadonlySet<string> = new Set([
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'DELETE',
  'CONNECT',
  'OPTIONS',
  'TRACE',
  'PATCH',
]);

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter<unknown> {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      throw exception;
    }

    const http = host.switchToHttp();
    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;

    // ExpressAdapter.mapException() normalizes recognized parser errors first.
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (Number.isInteger(status) && status >= 400 && status <= 599) {
        statusCode = status;
      }
    }

    const request = http.getRequest<HttpRequestContext>();
    const contextId = request.requestId;
    const requestId =
      typeof contextId === 'string' &&
      contextId.length === 36 &&
      uuidV4Pattern.test(contextId)
        ? contextId
        : randomUUID();
    request.requestId = requestId;

    const error = errorMapping[statusCode] ?? {
      code: 'HTTP_ERROR',
      message: 'Request failed',
    };
    const rawMethod = request.method;
    const method =
      typeof rawMethod === 'string' && httpMethods.has(rawMethod)
        ? rawMethod
        : 'UNKNOWN';
    const metadata = {
      event: 'http_exception',
      statusCode,
      code: error.code,
      method,
      requestId,
    };

    if (statusCode === 403 || statusCode === 429) {
      this.logger.warn(metadata);
    } else if (statusCode >= 500) {
      this.logger.error(metadata);
    }

    const response = http.getResponse<Response<ErrorResponse>>();
    if (response.writableEnded || response.destroyed) {
      return;
    }

    if (response.headersSent) {
      response.end();
      return;
    }

    const body: ErrorResponse = {
      statusCode,
      code: error.code,
      message: error.message,
      timestamp: new Date().toISOString(),
      requestId,
    };

    response.setHeader('x-request-id', requestId);
    response.status(statusCode);
    response.json(body);
  }
}
