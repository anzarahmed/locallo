import type { QueryInterface } from 'sequelize';

async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.query(`DELETE FROM sessions WHERE actor_type = 'admin'`);
}

async function down(): Promise<void> {
}

export { up, down };
