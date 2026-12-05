import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const migrationSql = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'migration.sql'),
  'utf8',
);

describe('password_reset_and_oauth migration', () => {
  it('adds a cascading FK from oauth_link_challenges.user_id to users.id', () => {
    expect(migrationSql).toContain(
      'ALTER TABLE "oauth_link_challenges" ADD CONSTRAINT "oauth_link_challenges_user_id_fkey"',
    );
    expect(migrationSql).toContain(
      'FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE',
    );
    expect(migrationSql).toContain(
      'CREATE INDEX "oauth_link_challenges_user_id_idx"',
    );
  });

  it('does not drop or rewrite existing users or refresh_sessions tables', () => {
    expect(migrationSql).not.toMatch(/DROP TABLE\s+"users"/i);
    expect(migrationSql).not.toMatch(/DROP TABLE\s+"refresh_sessions"/i);
    expect(migrationSql).not.toMatch(/TRUNCATE/i);
  });
});
