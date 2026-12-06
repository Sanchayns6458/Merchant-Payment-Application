import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { UserStatus } from '../users/entities/User.entity.js';
import { type AuthUser, UsersRepository } from '../users/Users.repository.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  // null for a wrong password, an unknown email and an inactive account alike
  async verify(email: string, password: string): Promise<AuthUser | null> {
    const found = await this.usersRepository.findCredentials(email);
    // Always hash, even with no account: an early return would reveal which emails exist
    const valid = await this.passwordHasher.verify(
      password,
      found?.passwordHash,
    );
    if (!valid || !found || found.user.status !== UserStatus.Active) {
      return null;
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.usersRepository.updatePassword(
        found.user.id,
        await this.passwordHasher.hash(password),
      );
    }
    return found.user;
  }
}
