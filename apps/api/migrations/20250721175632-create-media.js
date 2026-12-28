/**
 * Create Media before later migrations add indexes and tenant_id.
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

export default {
  async up(queryInterface, Sequelize) {
    if (!(await tableExists(queryInterface, 'Media'))) {
      await queryInterface.createTable('Media', {
        id: {
          type: Sequelize.INTEGER,
          primaryKey: true,
          autoIncrement: true,
        },
        filename: {
          type: Sequelize.STRING,
          allowNull: false,
        },
        originalName: {
          type: Sequelize.STRING,
          allowNull: false,
        },
        mimeType: {
          type: Sequelize.STRING,
          allowNull: false,
        },
        size: {
          type: Sequelize.INTEGER,
          allowNull: false,
        },
        url: {
          type: Sequelize.STRING,
          allowNull: false,
        },
        storagePath: {
          type: Sequelize.STRING,
          allowNull: false,
        },
        thumbnailUrl: {
          type: Sequelize.STRING,
          allowNull: true,
        },
        metadata: {
          type: Sequelize.JSONB,
          allowNull: true,
        },
        userId: {
          type: Sequelize.INTEGER,
          allowNull: false,
        },
        tenant_id: {
          type: Sequelize.BIGINT,
          allowNull: true,
        },
        deleted_at: {
          type: Sequelize.DATE,
          allowNull: true,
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
      return;
    }

    await ensureColumn(queryInterface, 'Media', 'filename', {
      type: Sequelize.STRING,
      allowNull: false,
    });
    await ensureColumn(queryInterface, 'Media', 'originalName', {
      type: Sequelize.STRING,
      allowNull: false,
    });
    await ensureColumn(queryInterface, 'Media', 'mimeType', {
      type: Sequelize.STRING,
      allowNull: false,
    });
    await ensureColumn(queryInterface, 'Media', 'size', {
      type: Sequelize.INTEGER,
      allowNull: false,
    });
    await ensureColumn(queryInterface, 'Media', 'url', {
      type: Sequelize.STRING,
      allowNull: false,
    });
    await ensureColumn(queryInterface, 'Media', 'storagePath', {
      type: Sequelize.STRING,
      allowNull: false,
    });
    await ensureColumn(queryInterface, 'Media', 'thumbnailUrl', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await ensureColumn(queryInterface, 'Media', 'metadata', {
      type: Sequelize.JSONB,
      allowNull: true,
    });
    await ensureColumn(queryInterface, 'Media', 'userId', {
      type: Sequelize.INTEGER,
      allowNull: false,
    });
    await ensureColumn(queryInterface, 'Media', 'tenant_id', {
      type: Sequelize.BIGINT,
      allowNull: true,
    });
    await ensureColumn(queryInterface, 'Media', 'deleted_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    if (await tableExists(queryInterface, 'Media')) {
      await queryInterface.dropTable('Media');
    }
  },
};
