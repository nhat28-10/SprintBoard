import { Controller, Get, Header } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { AppService } from './app.service.js';

@ApiTags('Ứng dụng')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @Header('Content-Type', 'text/plain')
  @ApiOperation({
    summary: 'Lấy lời chào mặc định',
    description: 'API công khai trả về lời chào mặc định của SprintBoard.',
  })
  @ApiProduces('text/plain')
  @ApiOkResponse({
    description: 'Trả về lời chào mặc định thành công.',
    schema: { type: 'string', example: 'Hello World!' },
    headers: {
      'x-request-id': {
        description: 'UUID do máy chủ sinh để định danh yêu cầu.',
        schema: { type: 'string', format: 'uuid' },
      },
    },
  })
  getHello(): string {
    return this.appService.getHello();
  }
}
