import { ConfigService } from '@nestjs/config';
import type { Env } from './env.validation.js';

export const redisConfig = (config: ConfigService<Env, true>) => ({
  url: config.get('REDIS_URL', { infer: true }),
});
