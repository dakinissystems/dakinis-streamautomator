/** Persist Kick, Twitch EventSub and local OBS event ids so retries survive restarts. */

export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable('PlatformWebhookEvents', {
    id: {
      type: Sequelize.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    userId: {
      type: Sequelize.INTEGER,
      allowNull: true,
    },
    provider: {
      type: Sequelize.STRING(40),
      allowNull: false,
    },
    messageId: {
      type: Sequelize.STRING(191),
      allowNull: false,
    },
    eventType: {
      type: Sequelize.STRING(80),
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

  await queryInterface.addIndex('PlatformWebhookEvents', ['provider', 'messageId'], {
    unique: true,
    name: 'platform_webhook_events_provider_message_uq',
  });
  await queryInterface.addIndex('PlatformWebhookEvents', ['createdAt']);
}

export async function down(queryInterface) {
  await queryInterface.dropTable('PlatformWebhookEvents');
}
