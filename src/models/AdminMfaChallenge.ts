import {
  Table,
  Column,
  Model,
  PrimaryKey,
  Unique,
  AllowNull,
  DataType,
  ForeignKey,
  Default,
  UpdatedAt,
} from 'sequelize-typescript';
import { Admin } from './Admin';

@Table({
  tableName: 'admin_mfa_challenges',
  timestamps: true,
  createdAt: false,
  updatedAt: true,
  underscored: true,
})
export class AdminMfaChallenge extends Model {
  @PrimaryKey
  @ForeignKey(() => Admin)
  @Column(DataType.UUID)
  declare adminId: string;

  @Unique
  @AllowNull(false)
  @Column(DataType.TEXT)
  declare tokenHash: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  declare otpHash: string | null;

  @AllowNull(true)
  @Column(DataType.TEXT)
  declare otpSalt: string | null;

  @AllowNull(true)
  @Column(DataType.DATE)
  declare otpExpiresAt: Date | null;

  @Default(0)
  @AllowNull(false)
  @Column(DataType.INTEGER)
  declare failedAttempts: number;

  @AllowNull(true)
  @Column(DataType.DATE)
  declare lockedUntil: Date | null;

  @Default(0)
  @AllowNull(false)
  @Column(DataType.INTEGER)
  declare sendCount: number;

  @AllowNull(true)
  @Column(DataType.DATE)
  declare sendWindowStartedAt: Date | null;

  @AllowNull(true)
  @Column(DataType.DATE)
  declare lastSentAt: Date | null;

  @UpdatedAt
  declare updatedAt: Date;
}
