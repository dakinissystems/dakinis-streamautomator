/** Add Kick to the saved enabled platform list when an admin list already exists. */

function asPlatformList(raw) {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').toLowerCase()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((item) => String(item || '').toLowerCase()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function writeEnabledPlatforms(queryInterface, Sequelize, list) {
  await queryInterface.sequelize.query(
    `UPDATE "SystemConfigs"
     SET value = CAST(:value AS jsonb), "updatedAt" = NOW()
     WHERE key = 'enabled_platforms'`,
    {
      replacements: { value: JSON.stringify(list) },
    }
  );
}

export async function up(queryInterface, Sequelize) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT value FROM "SystemConfigs" WHERE key = 'enabled_platforms'`
  );
  if (!rows.length) return;

  const list = asPlatformList(rows[0].value);
  if (list.length === 0 || list.includes('kick')) return;

  await writeEnabledPlatforms(queryInterface, Sequelize, [...list, 'kick']);
}

export async function down(queryInterface, Sequelize) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT value FROM "SystemConfigs" WHERE key = 'enabled_platforms'`
  );
  if (!rows.length) return;

  const list = asPlatformList(rows[0].value);
  if (!list.includes('kick')) return;

  await writeEnabledPlatforms(queryInterface, Sequelize, list.filter((item) => item !== 'kick'));
}
