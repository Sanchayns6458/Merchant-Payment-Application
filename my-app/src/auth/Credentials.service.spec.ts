import { PasswordHasher } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { UserStatus } from '../users/entities/User.entity.js';
import { type AuthUser, UsersRepository } from '../users/Users.repository.js';
import { CredentialsService } from './Credentials.service.js';

const sam: AuthUser = {
  id: '6f1c2c1e-7d2a-4a59-9a3e-0b8f4b1c2d3e',
  firstName: 'Sam',
  lastName: 'Sales',
  email: 'sam.sales@merchant-demo.test',
  contactNumber: null,
  role: 'SALES',
  status: UserStatus.Active,
  permissions: new Set(['applications.request']),
};

describe('CredentialsService', () => {
  const hasher = new PasswordHasher({ logN: 11 });
  const usersRepository = {
    findCredentials: vi.fn(),
    updatePassword: vi.fn(),
  };
  let service: CredentialsService;
  let samHash: string;

  beforeAll(async () => {
    samHash = await hasher.hash('correct horse');
  });

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CredentialsService,
        { provide: UsersRepository, useValue: usersRepository },
        { provide: PasswordHasher, useValue: hasher },
      ],
    }).compile();
    service = moduleRef.get(CredentialsService);
  });

  it('returns the user for the right password', async () => {
    usersRepository.findCredentials.mockResolvedValue({
      user: sam,
      passwordHash: samHash,
    });

    await expect(service.verify(sam.email, 'correct horse')).resolves.toBe(sam);
  });

  it('returns null for a wrong password', async () => {
    usersRepository.findCredentials.mockResolvedValue({
      user: sam,
      passwordHash: samHash,
    });

    await expect(service.verify(sam.email, 'wrong')).resolves.toBeNull();
  });

  it('still checks a hash when the email is unknown, so timing gives nothing away', async () => {
    usersRepository.findCredentials.mockResolvedValue(null);
    const verify = vi.spyOn(hasher, 'verify');

    await expect(
      service.verify('ghost@merchant-demo.test', 'x'),
    ).resolves.toBeNull();
    expect(verify).toHaveBeenCalledWith('x', undefined);
    verify.mockRestore();
  });

  it('returns null for an inactive user even with the right password', async () => {
    usersRepository.findCredentials.mockResolvedValue({
      user: { ...sam, status: UserStatus.Inactive },
      passwordHash: samHash,
    });

    await expect(
      service.verify(sam.email, 'correct horse'),
    ).resolves.toBeNull();
  });

  it('rehashes a password stored with an older, cheaper cost', async () => {
    const oldHash = await new PasswordHasher({ logN: 10 }).hash(
      'correct horse',
    );
    usersRepository.findCredentials.mockResolvedValue({
      user: sam,
      passwordHash: oldHash,
    });

    await service.verify(sam.email, 'correct horse');

    expect(usersRepository.updatePassword).toHaveBeenCalledWith(
      sam.id,
      expect.stringMatching(/^\$scrypt\$ln=11/),
    );
  });
});
