import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { ErrorResponse } from '../interfaces/error-response.interface.js';
import type { RequestIdContext } from '../middleware/request-id.middleware.js';

const errorMapping: Readonly<
  Partial<Record<number, Pick<ErrorResponse, 'code' | 'message'>>>
> = {
  400: { code: 'BAD_REQUEST', message: 'Dữ liệu yêu cầu không hợp lệ.' },
  401: { code: 'UNAUTHORIZED', message: 'Yêu cầu xác thực.' },
  403: { code: 'FORBIDDEN', message: 'Bạn không có quyền truy cập.' },
  404: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên.' },
  409: { code: 'CONFLICT', message: 'Xung đột dữ liệu.' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu yêu cầu quá lớn.' },
  422: { code: 'UNPROCESSABLE_ENTITY', message: 'Không thể xử lý yêu cầu.' },
  429: { code: 'TOO_MANY_REQUESTS', message: 'Quá nhiều yêu cầu.' },
  500: { code: 'INTERNAL_SERVER_ERROR', message: 'Đã xảy ra lỗi hệ thống.' },
  503: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'Dịch vụ tạm thời không khả dụng.',
  },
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
      message: 'Yêu cầu thất bại.',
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
