import { Test } from '@nestjs/testing';
import { ConstantMessageService } from './ConstantMessage.service.js';

describe('ConstantMessageService', () => {
  it('serves the same texts through injection and the static copy', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [ConstantMessageService],
    }).compile();

    expect(moduleRef.get(ConstantMessageService).messages).toBe(
      ConstantMessageService.messages,
    );
  });
});
