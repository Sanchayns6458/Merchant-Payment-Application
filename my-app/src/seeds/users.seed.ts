import type { EntityManager } from 'typeorm';
import type { RoleName } from '../roles/roleNames.js';
import { countUpserts } from './permissions.seed.js';

// Fictional people only: .test is a reserved domain and 555-01xx numbers are set aside for fiction
const SEED_USERS: {
  firstName: string;
  lastName: string;
  email: string;
  contactNumber: string;
  role: RoleName;
}[] = [
  {
    firstName: 'Demo',
    lastName: 'Admin',
    email: 'admin@merchant-demo.test',
    contactNumber: '+1-555-0111',
    role: 'ADMIN',
  },
  {
    firstName: 'Rita',
    lastName: 'Reviewer',
    email: 'rita.reviewer@merchant-demo.test',
    contactNumber: '+1-555-0112',
    role: 'REVIEWER',
  },
  {
    firstName: 'Ravi',
    lastName: 'Reviewer',
    email: 'ravi.reviewer@merchant-demo.test',
    contactNumber: '+1-555-0113',
    role: 'REVIEWER',
  },
  {
    firstName: 'Sam',
    lastName: 'Sales',
    email: 'sam.sales@merchant-demo.test',
    contactNumber: '+1-555-0114',
    role: 'SALES',
  },
  {
    firstName: 'Sita',
    lastName: 'Sales',
    email: 'sita.sales@merchant-demo.test',
    contactNumber: '+1-555-0115',
    role: 'SALES',
  },
];

export async function seedUsers(manager: EntityManager, passwordHash: string) {
  const rows: { inserted: boolean }[] = [];
  for (const user of SEED_USERS) {
    // upsert on the lower(email) index, so running the seeder twice adds no one
    const [row] = await manager.query<{ inserted: boolean }[]>(
      `INSERT INTO "users" ("first_name", "last_name", "email", "contact_number", "password", "role_id")
       SELECT $1, $2, $3, $4, $5, r."id" FROM "roles" r WHERE r."name" = $6
       ON CONFLICT ((lower("email"))) DO UPDATE SET
         "first_name" = EXCLUDED."first_name",
         "last_name" = EXCLUDED."last_name",
         "contact_number" = EXCLUDED."contact_number",
         "password" = EXCLUDED."password",
         "role_id" = EXCLUDED."role_id",
         "status" = 'ACTIVE',
         "updated_at" = now()
       RETURNING (xmax = 0) AS inserted`,
      [
        user.firstName,
        user.lastName,
        user.email,
        user.contactNumber,
        passwordHash,
        user.role,
      ],
    );
    rows.push(row);
  }
  // existing users always count as updated: the password gets a fresh salt every run
  return countUpserts(rows, SEED_USERS.length);
}
