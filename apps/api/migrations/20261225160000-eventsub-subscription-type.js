/** Allow multiple EventSub types per Twitch broadcaster. */

export async function up(queryInterface, Sequelize) {
  const table = 'TwitchEventSubSubscriptions';
  let desc;
  try {
    desc = await queryInterface.describeTable(table);
  } catch {
    return;
  }

  if (!desc.subscriptionType) {
    await queryInterface.addColumn(table, 'subscriptionType', {
      type: Sequelize.STRING,
      allowNull: false,
      defaultValue: 'channel.cheer',
    });
  }

  const dropUniqueAttempts = [
    () => queryInterface.removeConstraint(table, 'TwitchEventSubSubscriptions_broadcasterUserId_key'),
    () => queryInterface.removeConstraint(table, 'twitcheventsubsubscriptions_broadcasteruserid_key'),
    () => queryInterface.removeIndex(table, 'TwitchEventSubSubscriptions_broadcasterUserId_key'),
    () => queryInterface.removeIndex(table, 'twitch_event_sub_subscriptions_broadcaster_user_id'),
    () => queryInterface.removeIndex(table, ['broadcasterUserId']),
  ];
  for (const attempt of dropUniqueAttempts) {
    try {
      await attempt();
      break;
    } catch {
      // try next name / dialect
    }
  }

  try {
    await queryInterface.addIndex(table, ['broadcasterUserId', 'subscriptionType'], {
      unique: true,
      name: 'twitch_eventsub_broadcaster_type_uq',
    });
  } catch {
    // index may already exist
  }
}

export async function down(queryInterface) {
  const table = 'TwitchEventSubSubscriptions';
  try {
    await queryInterface.removeIndex(table, 'twitch_eventsub_broadcaster_type_uq');
  } catch {
    // ignore
  }
  try {
    await queryInterface.removeColumn(table, 'subscriptionType');
  } catch {
    // ignore
  }
}
