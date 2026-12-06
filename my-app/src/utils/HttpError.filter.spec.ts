import { type ArgumentsHost, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { HttpErrorFilter } from './HttpError.filter.js';

const hostFor = (res: object) =>
  ({
    switchToHttp: () => ({ getResponse: () => res }),
  }) as unknown as ArgumentsHost;

describe('HttpErrorFilter', () => {
  it('logs a failed query without its parameters or row values', () => {
    const logged = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const driverError = Object.assign(new Error('deadlock detected'), {
      detail: 'Failing row contains (owner@example.test, +1 555 0114).',
    });
    const error = new QueryFailedError(
      'INSERT INTO "merchant_applications" ...',
      ['Blue Fern Cafe', 'owner@example.test', '+1 555 0114'],
      driverError,
    );

    new HttpErrorFilter().catch(error, hostFor(res));

    expect(res.status).toHaveBeenCalledWith(500);
    const written = JSON.stringify(logged.mock.calls);
    expect(written).toContain('deadlock detected');
    expect(written).not.toContain('owner@example.test');
    expect(written).not.toContain('555 0114');
    logged.mockRestore();
  });
});
