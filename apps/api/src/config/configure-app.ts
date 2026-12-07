import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { GlobalExceptionFilter } from '../common/filters/global-exception.filter.js';
import { RequestIdMiddleware } from '../common/middleware/request-id.middleware.js';
import type { NodeEnvironment } from './env.validation.js';
import { configureSwagger } from './swagger.config.js';

export function configureApp(
  app: INestApplication<unknown>,
  nodeEnvironment?: NodeEnvironment,
): void {
  const requestIdMiddleware = new RequestIdMiddleware();
  app.use(requestIdMiddleware.use.bind(requestIdMiddleware));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      validationError: { target: false, value: false },
    }),
  );

  app.useGlobalFilters(new GlobalExceptionFilter());

  if (nodeEnvironment === 'development' || nodeEnvironment === 'test') {
    configureSwagger(app);
  }
}
