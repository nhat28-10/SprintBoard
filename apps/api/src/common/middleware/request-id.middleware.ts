import { Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestIdContext extends Pick<Request, 'headers'> {
  // The ID is absent before this middleware runs.
  requestId?: string;
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware<
  RequestIdContext,
  Pick<Response, 'setHeader'>
> {
  use(
    request: RequestIdContext,
    response: Pick<Response, 'setHeader'>,
    next: NextFunction,
  ): void {
    const requestId = randomUUID();

    request.requestId = requestId;
    response.setHeader('x-request-id', requestId);
    next();
  }
}
