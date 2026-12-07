import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';

export function configureSwagger(app: INestApplication<unknown>): void {
  const config = new DocumentBuilder()
    .setTitle('SprintBoard API')
    .setDescription('Tài liệu REST API của SprintBoard.')
    .setVersion('0.1.0')
    .setOpenAPIVersion('3.0.0')
    .addServer('/')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Xác thực bằng JWT cho các API yêu cầu đăng nhập.',
      },
      'bearer',
    )
    .build();

  const documentFactory = () =>
    SwaggerModule.createDocument(app, config, {
      extraModels: [ErrorResponseDto],
    });

  SwaggerModule.setup('api/docs', app, documentFactory, {
    jsonDocumentUrl: '/api/docs-json',
    raw: ['json'],
    explorer: false,
    swaggerOptions: { persistAuthorization: false },
  });
}
