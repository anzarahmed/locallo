import type { QueryInterface } from 'sequelize';

async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(
    `CREATE TABLE admin_mfa_challenges (
      admin_id               UUID        PRIMARY KEY REFERENCES admins(id) ON DELETE CASCADE,
      token_hash             TEXT        UNIQUE NOT NULL,
      otp_hash               TEXT,
      otp_salt               TEXT,
      otp_expires_at         TIMESTAMPTZ,
      failed_attempts        INTEGER     NOT NULL DEFAULT 0,
      locked_until           TIMESTAMPTZ,
      send_count             INTEGER     NOT NULL DEFAULT 0,
      send_window_started_at TIMESTAMPTZ,
      last_sent_at           TIMESTAMPTZ,
      updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
    )`,
  );
}

async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(`DROP TABLE IF EXISTS admin_mfa_challenges`);
}

export { up, down };
