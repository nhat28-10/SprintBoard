import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './config/configure-app.js';
import type { EnvironmentVariables } from './config/env.validation.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const configService =
    app.get<ConfigService<EnvironmentVariables>>(ConfigService);

  const port = configService.getOrThrow('PORT', { infer: true });

  await app.listen(port);
}

await bootstrap();
