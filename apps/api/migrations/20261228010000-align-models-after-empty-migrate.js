/**
 * Align remaining model tables/columns that were previously created only by Sequelize sync.
 * Safe to run on databases that already have these objects.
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
  if (!(await tableExists(queryInterface, tableName))) return;
  const columns = await queryInterface.describeTable(tableName);
  if (!columns[columnName]) {
    await queryInterface.addColumn(tableName, columnName, definition);
  }
}

export default {
  async up(queryInterface, Sequelize) {
    if (!(await tableExists(queryInterface, 'ContentMedia'))) {
      await queryInterface.createTable('ContentMedia', {
        id: {
          type: Sequelize.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
        contentId: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'Contents', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        mediaId: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: 'Media', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        order: {
          type: Sequelize.INTEGER,
          allowNull: true,
          defaultValue: 0,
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
    }

    await ensureColumn(queryInterface, 'Payments', 'stripeSessionId', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await ensureColumn(queryInterface, 'Payments', 'stripePaymentIntentId', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await ensureColumn(queryInterface, 'Payments', 'stripeCustomerId', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await ensureColumn(queryInterface, 'Messages', 'deleted_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await ensureColumn(queryInterface, 'Notifications', 'deleted_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    if (await tableExists(queryInterface, 'ContentMedia')) {
      await queryInterface.dropTable('ContentMedia');
    }
  },
};
