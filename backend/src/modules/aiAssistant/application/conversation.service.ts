// Implements: BR-007, FR-002
import { Prisma, PrismaClient } from '@prisma/client';
import type { ConversationRecord, ConversationStorePort } from '../contracts/index.js';
import {
  createDefaultRequirementState,
  normalizeRequirementState,
} from '../domain/requirement-state.js';

export class InMemoryConversationStore implements ConversationStorePort {
  private readonly store = new Map<string, ConversationRecord>();

  async getOrCreate(conversationId: string, userId?: string): Promise<ConversationRecord> {
    const existing = this.store.get(conversationId);
    if (existing) {
      if (userId && !existing.userId) existing.userId = userId;
      return existing;
    }
    const created: ConversationRecord = {
      id: conversationId,
      userId: userId ?? null,
      activeBuildId: null,
      requirementState: createDefaultRequirementState(),
      messages: [],
    };
    this.store.set(conversationId, created);
    return created;
  }

  async save(record: ConversationRecord): Promise<void> {
    this.store.set(record.id, {
      ...record,
      messages: record.messages.slice(-40),
    });
  }
}

export class PrismaConversationStore implements ConversationStorePort {
  constructor(private readonly prisma: PrismaClient) {}

  async getOrCreate(conversationId: string, userId?: string): Promise<ConversationRecord> {
    const existing = await this.prisma.conversationContext.findUnique({
      where: { id: conversationId },
    });
    if (existing) {
      return {
        id: existing.id,
        userId: existing.userId ?? userId ?? null,
        activeBuildId: existing.activeBuildId,
        requirementState: normalizeRequirementState(existing.requirementStateJson),
        messages: Array.isArray(existing.messagesJson)
          ? (existing.messagesJson as ConversationRecord['messages'])
          : [],
      };
    }

    const defaultState = createDefaultRequirementState();
    await this.prisma.conversationContext.create({
      data: {
        id: conversationId,
        userId: userId ?? null,
        activeBuildId: null,
        requirementStateJson: defaultState as unknown as Prisma.InputJsonValue,
        messagesJson: [] as unknown as Prisma.InputJsonValue,
      },
    });
    return {
      id: conversationId,
      userId: userId ?? null,
      activeBuildId: null,
      requirementState: defaultState,
      messages: [],
    };
  }

  async save(record: ConversationRecord): Promise<void> {
    const trimmedMessages = record.messages.slice(-40);
    await this.prisma.conversationContext.upsert({
      where: { id: record.id },
      update: {
        userId: record.userId ?? null,
        activeBuildId: record.activeBuildId ?? null,
        requirementStateJson: record.requirementState as unknown as Prisma.InputJsonValue,
        messagesJson: trimmedMessages as unknown as Prisma.InputJsonValue,
      },
      create: {
        id: record.id,
        userId: record.userId ?? null,
        activeBuildId: record.activeBuildId ?? null,
        requirementStateJson: record.requirementState as unknown as Prisma.InputJsonValue,
        messagesJson: trimmedMessages as unknown as Prisma.InputJsonValue,
      },
    });
  }
}
