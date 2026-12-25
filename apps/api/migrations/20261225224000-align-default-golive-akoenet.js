/** Add the AkoeNet go-live action to untouched default start rules. */

const LEGACY_NAMES = new Set(['Go live → Discord', 'Go live → Discord + AkoeNet']);

function asActions(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function isLegacyDefaultActions(actions) {
  const types = asActions(actions).map((action) => action?.type);
  return types.length === 2
    && types[0] === 'discord.announce'
    && types[1] === 'platform.notification';
}

function withAkoeNet(actions) {
  const list = asActions(actions);
  return [
    list[0],
    { type: 'akoenet.assistant', params: { type: 'stream.started' } },
    list[1],
  ];
}

export async function up(queryInterface) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT id, name, actions FROM "AutomationRules" WHERE "triggerType" = 'stream.started'`
  );

  for (const row of rows) {
    if (!LEGACY_NAMES.has(row.name) || !isLegacyDefaultActions(row.actions)) continue;
    await queryInterface.sequelize.query(
      `UPDATE "AutomationRules"
       SET name = :name, actions = CAST(:actions AS json), "updatedAt" = NOW()
       WHERE id = :id`,
      {
        replacements: {
          id: row.id,
          name: 'Go live → Discord + AkoeNet',
          actions: JSON.stringify(withAkoeNet(row.actions)),
        },
      }
    );
  }
}

export async function down(queryInterface) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT id, name, actions FROM "AutomationRules" WHERE "triggerType" = 'stream.started'`
  );

  for (const row of rows) {
    const actions = asActions(row.actions);
    const types = actions.map((action) => action?.type);
    if (
      row.name !== 'Go live → Discord + AkoeNet'
      || types.length !== 3
      || types[0] !== 'discord.announce'
      || types[1] !== 'akoenet.assistant'
      || types[2] !== 'platform.notification'
    ) {
      continue;
    }
    await queryInterface.sequelize.query(
      `UPDATE "AutomationRules"
       SET name = :name, actions = CAST(:actions AS json), "updatedAt" = NOW()
       WHERE id = :id`,
      {
        replacements: {
          id: row.id,
          name: 'Go live → Discord',
          actions: JSON.stringify([actions[0], actions[2]]),
        },
      }
    );
  }
}
