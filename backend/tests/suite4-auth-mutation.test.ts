import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { SignJWT } from 'jose';
import type { PrismaClient } from '@prisma/client';
import { env } from '../src/shared/infrastructure/env.js';
import { createApp } from '../src/app.js';
import {
  HistoryService,
  signConfirmationToken,
  verifyConfirmationToken,
} from '../src/modules/buildHistory/index.js';
import type { CatalogQueryPort } from '../src/modules/catalog/contracts/index.js';

async function makeJwt(id: string, role: 'USER' | 'ADMIN') {
  return new SignJWT({ email: `${id}@smartpc.example`, fullName: id, role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(env.JWT_SECRET));
}

describe('Suite 4: Auth RBAC, confirmationToken WRITE Gate & Optimistic Locking', () => {
  it('signs and verifies confirmationToken and rejects tampering / wrong user', () => {
    const token = signConfirmationToken({
      action: 'APPLY_REPLACEMENT',
      buildId: 'build-1',
      userId: 'user-1',
    });
    const decoded = verifyConfirmationToken(token);
    expect(decoded?.buildId).toBe('build-1');
    expect(decoded?.userId).toBe('user-1');

    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifyConfirmationToken(tampered)).toBeNull();
  });

  it('rejects unauthenticated save & non-ADMIN catalog writes via HTTP boundary', async () => {
    const fakePrisma = {} as PrismaClient;
    const app = createApp({ prisma: fakePrisma });

    const unauthRes = await request(app)
      .post('/api/builds/11111111-1111-4111-8111-111111111111/save')
      .send({ customName: 'My PC' });
    expect(unauthRes.status).toBe(401);

    const userToken = await makeJwt('user-1', 'USER');
    const forbiddenAdminRes = await request(app)
      .post('/api/catalog/components')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Test CPU' });
    expect(forbiddenAdminRes.status).toBe(403);
  });

  it('enforces Optimistic Locking (409 VERSION_CONFLICT) & ownership check on SavedBuild', async () => {
    const fakeSaved = {
      id: 'saved-1',
      userId: 'user-1',
      buildId: 'build-1',
      customName: 'PC 2K',
      notes: null,
      version: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const mockPrisma = {
      build: {
        findUnique: async () => ({
          id: 'build-1',
          sessionId: null,
          parentBuildId: null,
          userId: 'user-1',
          workloadId: 'gaming_2k_aaa',
          objectivePolicy: 'BEST_BALANCED',
          ruleVersion: 'R1-R7-v1.5',
          totalPriceVnd: 20_000_000,
          isCompatible: true,
          verificationStatus: 'VERIFIED',
          checkedRulesJson: [],
          issuesJson: [],
          warningsJson: [],
          scoreBreakdownJson: {},
          slotsJson: [],
          isPublic: true,
          createdAt: new Date(),
        }),
      },
      savedBuild: {
        findUnique: async () => fakeSaved,
        updateMany: async ({ where }: { where: { version: number } }) =>
          where.version === fakeSaved.version ? { count: 1 } : { count: 0 },
      },
    } as unknown as PrismaClient;

    const history = new HistoryService(mockPrisma, {} as CatalogQueryPort);

    await expect(history.saveBuild('user-2', 'build-1', { customName: 'Copy' }))
      .rejects.toMatchObject({ code: 'BUILD_OWNER_MISMATCH' });
    await expect(
      history.saveBuild('user-1', 'build-1', {
        customName: 'Hijacked',
        confirmationToken: 'invalid.token',
      }),
    ).rejects.toThrowError(/xác nhận/i);

    await expect(
      history.updateSavedBuild('user-2', 'saved-1', { customName: 'Hack', expectedVersion: 2 }),
    ).rejects.toThrowError(/không sở hữu/i);

    await expect(
      history.updateSavedBuild('user-1', 'saved-1', { customName: 'Stale', expectedVersion: 1 }),
    ).rejects.toThrowError(/phiên khác/i);
  });

  it('enforces ABAC ownership on DELETE /api/builds/saved/:savedId (401 / 403 / 200)', async () => {
    let deletedId: string | null = null;
    const fakeSaved = {
      id: 'saved-99',
      userId: 'user-owner',
      buildId: 'build-99',
      customName: 'PC 3 Tầng',
      notes: null,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const mockPrisma = {
      savedBuild: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === fakeSaved.id ? fakeSaved : null,
        delete: async ({ where }: { where: { id: string } }) => {
          deletedId = where.id;
          return fakeSaved;
        },
      },
    } as unknown as PrismaClient;

    // HTTP unauthenticated boundary
    const app = createApp({ prisma: mockPrisma });
    const unauthDel = await request(app).delete('/api/builds/saved/saved-99');
    expect(unauthDel.status).toBe(401);

    // Non-owner blocked (403)
    const otherToken = await makeJwt('user-intruder', 'USER');
    const forbiddenDel = await request(app)
      .delete('/api/builds/saved/saved-99')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbiddenDel.status).toBe(403);
    expect(deletedId).toBeNull();

    // Owner succeeds (200)
    const ownerToken = await makeJwt('user-owner', 'USER');
    const okDel = await request(app)
      .delete('/api/builds/saved/saved-99')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(okDel.status).toBe(200);
    expect(okDel.body.data).toEqual({ deleted: true, id: 'saved-99' });
    expect(deletedId).toBe('saved-99');
  });
});
