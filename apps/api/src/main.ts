import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './config/configure-app.js';
import type { EnvironmentVariables } from './config/env.validation.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new ConsoleLogger({
      json: true,
      colors: false,
      logLevels: ['log', 'warn', 'error', 'fatal'],
    }),
  });
  const configService =
    app.get<ConfigService<EnvironmentVariables>>(ConfigService);

  const nodeEnvironment = configService.getOrThrow('NODE_ENV', { infer: true });
  configureApp(app, nodeEnvironment);

  const port = configService.getOrThrow('PORT', { infer: true });

  await app.listen(port);
}

await bootstrap();
