import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closePool, db, isDatabaseConfigured, pool } from './index.ts';

export async function runMigrations(): Promise<void> {
  if (!isDatabaseConfigured()) {
    throw new Error(
      'Cannot run PostgreSQL migrations: set DATABASE_URL or SQL_HOST/SQL_USER/SQL_PASSWORD/SQL_DB_NAME.',
    );
  }
  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
  if (fs.existsSync(migrationsFolder)) {
    const entries = fs.readdirSync(migrationsFolder).filter((f) => f.endsWith('.sql'));
    if (entries.length > 0) {
      console.log(`Applying ${entries.length} SQL migration(s) from ./drizzle...`);
      await migrate(db, { migrationsFolder });
    }
  }

  // Idempotent data backfill: ensure any legacy user rows have matching profile & settings rows
  await pool.query(`
    INSERT INTO profiles (user_id, full_name, preferred_language, preferred_dialect)
    SELECT u.id, COALESCE(u.display_name, ''), u.language_code, u.dialect_code
    FROM users u
    LEFT JOIN profiles p ON p.user_id = u.id
    WHERE p.id IS NULL
    ON CONFLICT (user_id) DO NOTHING;
  `);

  await pool.query(`
    INSERT INTO settings (
      user_id, save_conversations, voice_preset, speech_rate, speech_pitch,
      speech_tone, language_code, dialect_code, eco_mode, robot_appearance
    )
    SELECT
      u.id, u.save_conversations, u.voice_preset, u.speech_rate, u.speech_pitch,
      u.speech_tone, u.language_code, u.dialect_code,
      COALESCE((u.robot_appearance->>'ecoMode')::boolean, false),
      u.robot_appearance
    FROM users u
    LEFT JOIN settings s ON s.user_id = u.id
    WHERE s.id IS NULL
    ON CONFLICT (user_id) DO NOTHING;
  `);

  console.log('PostgreSQL migrations & profile/settings backfill verified.');
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isDirectExecution) {
  runMigrations()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await closePool();
      process.exit(1);
    });
}
