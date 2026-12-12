import type { QueryInterface } from 'sequelize';

async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (t) => {
    await queryInterface.sequelize.query(
      `ALTER TABLE products ADD COLUMN brand_id INTEGER REFERENCES brands(id) ON DELETE SET NULL`,
      { transaction: t },
    );

    await queryInterface.sequelize.query(
      `CREATE INDEX products_brand_id_idx ON products(brand_id)`,
      { transaction: t },
    );
  });
}

async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (t) => {
    await queryInterface.sequelize.query(
      `DROP INDEX IF EXISTS products_brand_id_idx`,
      { transaction: t },
    );

    await queryInterface.sequelize.query(
      `ALTER TABLE products DROP COLUMN IF EXISTS brand_id`,
      { transaction: t },
    );
  });
}

export { up, down };
