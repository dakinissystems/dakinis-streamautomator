/**
 * Create StripeWebhookEvents before the RLS migration.
 * Existing databases may already have this table from Sequelize sync.
 */

async function tableExists(queryInterface, tableName) {
  try {
    await queryInterface.describeTable(tableName);
    return true;
  } catch {
    return false;
  }
}

async function ensureColumn(queryInterface, tableName, columnName, definition) {
  const columns = await queryInterface.describeTable(tableName);
  if (!columns[columnName]) {
    await queryInterface.addColumn(tableName, columnName, definition);
  }
}

async function ensureIndex(queryInterface, tableName, fields, options) {
  const indexes = await queryInterface.showIndex(tableName);
  if (!indexes.some((index) => index.name === options.name)) {
    await queryInterface.addIndex(tableName, fields, options);
  }
}

export default {
  async up(queryInterface, Sequelize) {
    if (!(await tableExists(queryInterface, 'StripeWebhookEvents'))) {
      await queryInterface.createTable('StripeWebhookEvents', {
        id: {
          type: Sequelize.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
        stripeEventId: {
          type: Sequelize.STRING,
          allowNull: false,
          unique: true,
        },
        type: {
          type: Sequelize.STRING,
          allowNull: false,
        },
        payload: {
          type: Sequelize.JSONB,
          allowNull: true,
        },
        processedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });
    } else {
      await ensureColumn(queryInterface, 'StripeWebhookEvents', 'stripeEventId', {
        type: Sequelize.STRING,
        allowNull: false,
      });
      await ensureColumn(queryInterface, 'StripeWebhookEvents', 'type', {
        type: Sequelize.STRING,
        allowNull: false,
      });
      await ensureColumn(queryInterface, 'StripeWebhookEvents', 'payload', {
        type: Sequelize.JSONB,
        allowNull: true,
      });
      await ensureColumn(queryInterface, 'StripeWebhookEvents', 'processedAt', {
        type: Sequelize.DATE,
        allowNull: false,
      });
    }

    await ensureIndex(queryInterface, 'StripeWebhookEvents', ['stripeEventId'], {
      unique: true,
      name: 'stripe_webhook_events_stripe_event_id_uq',
    });
    await ensureIndex(queryInterface, 'StripeWebhookEvents', ['type'], {
      name: 'stripe_webhook_events_type_idx',
    });
    await ensureIndex(queryInterface, 'StripeWebhookEvents', ['createdAt'], {
      name: 'stripe_webhook_events_created_at_idx',
    });
  },

  async down(queryInterface) {
    if (await tableExists(queryInterface, 'StripeWebhookEvents')) {
      await queryInterface.dropTable('StripeWebhookEvents');
    }
  },
};
