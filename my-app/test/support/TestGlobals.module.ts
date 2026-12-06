import { Global, Module } from '@nestjs/common';
import { ConstantMessageService } from '../../src/utils/ConstantMessage.service.js';

// Stands in for what the global AppModule exports to every feature module
@Global()
@Module({
  providers: [ConstantMessageService],
  exports: [ConstantMessageService],
})
export class TestGlobalsModule {}
