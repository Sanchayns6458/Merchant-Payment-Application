import { ApiProperty } from '@nestjs/swagger';
import { ConstantMessageService } from '../ConstantMessage.service.js';

const { common } = ConstantMessageService.messages;

// The body every endpoint answers with, on success and on error
export class ApiResponseDto {
  @ApiProperty({ example: true, description: common.statusDescription })
  status!: boolean;

  @ApiProperty({ example: 'success', description: common.messageDescription })
  message!: string;
}
