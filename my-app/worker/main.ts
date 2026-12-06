import { writeFileSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { UserMailProcessor } from './user-mail/UserMail.processor.js';
import { WorkerModule } from './Worker.module.js';

// No HTTP server: the worker only takes jobs from Redis
const app = await NestFactory.createApplicationContext(WorkerModule);
// SIGTERM lets BullMQ finish or release the current job, then closes the database and SMTP connections
app.enableShutdownHooks();

// The compose health check reads this file; it is only refreshed while the queue consumer runs
const processor = app.get(UserMailProcessor);
const beat = () => {
  if (processor.worker.isRunning()) {
    writeFileSync('/tmp/worker-heartbeat', String(Date.now()));
  }
};
beat();
setInterval(beat, 10_000).unref();

new Logger('Worker').log('Worker started, waiting for jobs');
