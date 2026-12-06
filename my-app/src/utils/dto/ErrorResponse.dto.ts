import { ApiProperty } from '@nestjs/swagger';
import { ConstantMessageService } from '../ConstantMessage.service.js';

const { common } = ConstantMessageService.messages;

// The body HttpErrorFilter sends for every error
export class ErrorResponseDto {
  @ApiProperty({ example: false, description: 'Always false on an error' })
  status!: boolean;

  @ApiProperty({
    example: 'Something went wrong',
    description: common.messageDescription,
  })
  message!: string;
}
