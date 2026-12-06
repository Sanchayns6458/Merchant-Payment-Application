import { writeFileSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './Worker.module.js';

// No HTTP server: the worker only takes jobs from Redis
const app = await NestFactory.createApplicationContext(WorkerModule);
// SIGTERM lets BullMQ finish or release the current job, then closes the database and SMTP connections
app.enableShutdownHooks();

// The compose health check reads this file; it stays fresh while the process runs
const beat = () => writeFileSync('/tmp/worker-heartbeat', String(Date.now()));
beat();
setInterval(beat, 10_000);

new Logger('Worker').log('Worker started, waiting for jobs');
