import { DataTypes } from 'sequelize';
import { sequelize } from '../../../config/database.js';

const TwitchEventSubSubscription = sequelize.define('TwitchEventSubSubscription', {
  broadcasterUserId: {
    type: DataTypes.STRING,
    allowNull: false,
    comment: 'Twitch broadcaster user id',
  },
  subscriptionType: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'channel.cheer',
    comment: 'EventSub type: channel.cheer, stream.online, stream.offline, channel.follow, channel.subscribe',
  },
  subscriptionId: {
    type: DataTypes.STRING,
    allowNull: true,
    comment: 'Twitch subscription id after creation',
  },
  secret: {
    type: DataTypes.STRING,
    allowNull: false,
    comment: 'Secret for HMAC verification',
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'pending',
  },
}, {
  tableName: 'TwitchEventSubSubscriptions',
  timestamps: true,
  indexes: [
    { fields: ['subscriptionId'] },
    { unique: true, fields: ['broadcasterUserId', 'subscriptionType'], name: 'twitch_eventsub_broadcaster_type_uq' },
  ],
});

export default TwitchEventSubSubscription;

