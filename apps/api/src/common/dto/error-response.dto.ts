import { ApiProperty } from '@nestjs/swagger';
import type { ErrorResponse } from '../interfaces/error-response.interface.js';

export class ErrorResponseDto implements ErrorResponse {
  @ApiProperty({
    type: 'integer',
    description: 'Mã trạng thái HTTP của phản hồi lỗi.',
    example: 400,
  })
  statusCode: number;

  @ApiProperty({
    type: String,
    description: 'Mã lỗi ổn định để ứng dụng xử lý logic.',
    example: 'BAD_REQUEST',
  })
  code: string;

  @ApiProperty({
    type: String,
    description: 'Thông báo lỗi an toàn dành cho người dùng.',
    example: 'Dữ liệu yêu cầu không hợp lệ.',
  })
  message: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Thời điểm phát sinh phản hồi lỗi theo UTC.',
    example: '2026-12-07T00:00:00.000Z',
  })
  timestamp: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    description: 'UUID do máy chủ sinh để đối chiếu yêu cầu và nhật ký.',
    example: '00000000-0000-4000-8000-000000000001',
  })
  requestId: string;
}
