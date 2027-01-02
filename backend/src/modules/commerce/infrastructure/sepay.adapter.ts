import crypto from 'node:crypto';
import { z } from 'zod';
import { env } from '../../../shared/infrastructure/env.js';

export const SepayWebhookPayloadSchema = z.object({
  id: z.union([z.number().int(), z.string()]),
  gateway: z.string().optional(),
  transactionDate: z.string().optional(),
  accountNumber: z.string().optional(),
  code: z.string().nullable().optional(),
  content: z.string(),
  transferType: z.string().default('in'),
  transferAmount: z.number().nonnegative(),
  referenceCode: z.string().optional(),
});

const SepayListResponseSchema = z.object({
  status: z.number().optional(),
  transactions: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]),
        transaction_content: z.string().default(''),
        amount_in: z.union([z.string(), z.number()]).default('0'),
        reference_number: z.string().nullable().optional(),
      }),
    )
    .default([]),
});

export interface SepayBankInfo {
  bankCode: string;
  accountNumber: string | null;
  accountName: string | null;
  configured: boolean;
}

export class SepayAdapter {
  getPublicBankInfo(): SepayBankInfo {
    const accountNumber = env.SEPAY_ACCOUNT_NUMBER?.trim() || null;
    const accountName = env.SEPAY_ACCOUNT_NAME?.trim() || null;
    return {
      bankCode: env.SEPAY_BANK_CODE || 'MBBank',
      accountNumber,
      accountName,
      configured: Boolean(accountNumber),
    };
  }

  buildVietQrUrl(orderCode: string, amountVnd: number): string | null {
    if (!env.SEPAY_ACCOUNT_NUMBER) {
      return null;
    }
    const params = new URLSearchParams({
      acc: env.SEPAY_ACCOUNT_NUMBER,
      bank: env.SEPAY_BANK_CODE || 'MBBank',
      amount: String(amountVnd),
      des: orderCode,
    });
    return `https://qr.sepay.vn/img?${params.toString()}`;
  }

  verifyWebhookApiKey(authHeader: string | undefined): boolean {
    if (!env.SEPAY_API_KEY || !authHeader) return false;
    const match = authHeader.trim().match(/^apikey\s+(.+)$/i);
    if (!match) return false;
    const provided = match[1]!.trim();
    if (!provided) return false;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(env.SEPAY_API_KEY, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  async findMatchingIncomingTransaction(orderCode: string, expectedAmountVnd: number): Promise<{
    sepayTransactionId: string;
    amountVnd: number;
    referenceCode?: string;
    rawContent: string;
  } | null> {
    if (!env.SEPAY_API_KEY) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = new URL('https://my.sepay.vn/userapi/transactions/list');
      url.searchParams.set('limit', '20');
      if (env.SEPAY_ACCOUNT_NUMBER) {
        url.searchParams.set('account_number', env.SEPAY_ACCOUNT_NUMBER);
      }

      const resp = await fetch(url, {
        headers: {
          Authorization: `Bearer ${env.SEPAY_API_KEY}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!resp.ok) return null;
      const json = await resp.json();
      const parsed = SepayListResponseSchema.safeParse(json);
      if (!parsed.success) return null;

      const normalizedCode = orderCode.toUpperCase();
      for (const tx of parsed.data.transactions) {
        const amount = Math.round(Number(tx.amount_in));
        const content = (tx.transaction_content ?? '').toUpperCase();
        if (
          Number.isFinite(amount) &&
          amount > 0 &&
          content.includes(normalizedCode) &&
          amount >= expectedAmountVnd
        ) {
          return {
            sepayTransactionId: String(tx.id),
            amountVnd: amount,
            referenceCode: tx.reference_number ?? undefined,
            rawContent: tx.transaction_content,
          };
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
