import {
  PasswordResetTokenModel,
  type PasswordResetTokenDocument,
} from '../models/PasswordResetToken.model';
import {
  RefreshTokenModel,
  type RefreshTokenDocument,
} from '../models/RefreshToken.model';

export const authTokenRepository = {
  async createRefreshToken(input: {
    userId: string;
    familyId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshTokenDocument> {
    return RefreshTokenModel.create(input);
  },

  async findRefreshByHash(tokenHash: string): Promise<RefreshTokenDocument | null> {
    return RefreshTokenModel.findOne({ tokenHash });
  },

  async markRefreshRotated(
    tokenId: string,
    replacedByTokenHash: string
  ): Promise<void> {
    await RefreshTokenModel.updateOne(
      { _id: tokenId, revokedAt: null },
      { $set: { revokedAt: new Date(), replacedByTokenHash } }
    );
  },

  async revokeRefreshFamily(familyId: string): Promise<void> {
    await RefreshTokenModel.updateMany(
      { familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  },

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    await RefreshTokenModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  },

  async createPasswordResetToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<PasswordResetTokenDocument> {
    return PasswordResetTokenModel.create(input);
  },

  async findValidPasswordResetByHash(
    tokenHash: string
  ): Promise<PasswordResetTokenDocument | null> {
    return PasswordResetTokenModel.findOne({
      tokenHash,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    });
  },

  async markPasswordResetUsed(tokenId: string): Promise<void> {
    await PasswordResetTokenModel.updateOne(
      { _id: tokenId },
      { $set: { usedAt: new Date() } }
    );
  },
};
