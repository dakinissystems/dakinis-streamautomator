import { DataTypes } from 'sequelize';
import { sequelize } from '../../../config/database.js';

const PlatformWebhookEvent = sequelize.define(
  'PlatformWebhookEvent',
  {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    provider: {
      type: DataTypes.STRING(40),
      allowNull: false,
    },
    messageId: {
      type: DataTypes.STRING(191),
      allowNull: false,
    },
    eventType: {
      type: DataTypes.STRING(80),
      allowNull: true,
    },
  },
  {
    tableName: 'PlatformWebhookEvents',
    indexes: [
      { unique: true, fields: ['provider', 'messageId'] },
      { fields: ['createdAt'] },
    ],
  }
);

export default PlatformWebhookEvent;
