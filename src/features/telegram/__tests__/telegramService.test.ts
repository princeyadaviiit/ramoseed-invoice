import { redactSecrets } from '@/core/security/redaction';
import {
  appSettingsRepo,
  businessProfileRepo,
  invoicesRepo,
  telegramRepo,
} from '@/core/storage';
import { createTestSqliteDb } from '@/core/storage/__tests__/nodeSqliteAdapter';
import {
  sendBackupZipToTelegram,
  sendInvoicePdfToTelegram,
  sendTelegramActivityReport,
  testTelegramConnection,
} from '@/features/telegram/telegramService';

jest.mock('expo-file-system', () => ({
  File: class {
    exists = true;
  },
  Directory: class {},
  Paths: { document: 'file:///doc' },
}));

jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(),
}));

describe('Telegram Integration & Token Redaction', () => {
  const FAKE_TOKEN = '123456789:AAFakeBotTokenForTestingOnly123456';

  it('redacts bot tokens and Telegram API URLs', () => {
    const raw = `Request to https://api.telegram.org/bot${FAKE_TOKEN}/sendDocument failed with ${FAKE_TOKEN}`;
    const cleaned = redactSecrets(raw, [FAKE_TOKEN]);
    expect(cleaned).not.toContain(FAKE_TOKEN);
    expect(cleaned).toContain('[REDACTED]');
  });

  it('tests connection and redacts token on failure', async () => {
    const okFetch = jest.fn(async (url: string) => {
      if (url.endsWith('/getMe')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, result: { username: 'ramo_inv_bot' } }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, result: { message_id: 101 } }),
      } as Response;
    }) as unknown as typeof fetch;

    const okRes = await testTelegramConnection({
      botToken: FAKE_TOKEN,
      chatId: '-10099887766',
      fetchImpl: okFetch,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.botUsername).toBe('@ramo_inv_bot');

    const failFetch = jest.fn(async () => {
      throw new Error(`Failed connecting to https://api.telegram.org/bot${FAKE_TOKEN}/getMe`);
    }) as unknown as typeof fetch;

    const failRes = await testTelegramConnection({
      botToken: FAKE_TOKEN,
      chatId: '-10099887766',
      fetchImpl: failFetch,
    });
    expect(failRes.ok).toBe(false);
    expect(failRes.summary).not.toContain(FAKE_TOKEN);
  });

  it('requires saved local PDF, records FAILED on API error, and retries to SENT', async () => {
    const { db, close } = await createTestSqliteDb();
    try {
      await businessProfileRepo.save(db, {
        ...(await businessProfileRepo.get(db)),
        legalName: 'Ramo Agro',
        addressLine1: 'Rewari Road',
        state: 'Haryana',
        stateCode: '06',
        profileConfirmedByOwner: true,
      });
      await appSettingsRepo.save(db, {
        telegramEnabled: true,
        telegramChatId: '-10011223344',
      });

      const issued = await invoicesRepo.issueInvoice(db, {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-05-15',
        dueDate: '2026-05-15',
        buyer: {
          name: 'Buyer One',
          billingAddress: 'Addr',
          shippingAddress: 'Addr',
          state: 'Haryana',
          stateCode: '06',
          gstin: '',
          phone: '',
          email: '',
        },
        placeOfSupplyState: 'Haryana',
        placeOfSupplyCode: '06',
        reverseCharge: false,
        deliveryNote: '',
        paymentTerms: '',
        buyerOrderNo: '',
        dispatchDocNo: '',
        dispatchedThrough: '',
        destination: '',
        invoiceDiscountType: 'FIXED',
        invoiceDiscountValue: 0,
        roundOffEnabled: true,
        notes: '',
        lines: [
          {
            description: 'Seed Pack',
            hsnSac: '1209',
            quantity: 1,
            unit: 'Bags',
            ratePaise: 50000,
            discountType: 'FIXED',
            discountValue: 0,
            gstRate: 0,
          },
        ],
      });

      // Must fail if PDF not saved yet
      await expect(
        sendInvoicePdfToTelegram(db, issued, { botTokenOverride: FAKE_TOKEN })
      ).rejects.toThrow('Local PDF must be generated');

      await invoicesRepo.attachPdf(
        db,
        issued.id,
        'file:///doc/invoices/2026-27/Ramo-RMN-26-27-0001.pdf'
      );
      const withPdf = (await invoicesRepo.getById(db, issued.id))!;

      // Attempt 1: Telegram returns ok: false
      const failSend = jest.fn(async () => ({
        ok: false,
        status: 403,
        json: async () => ({
          ok: false,
          description: `Forbidden by bot ${FAKE_TOKEN}`,
        }),
      })) as unknown as typeof fetch;

      const res1 = await sendInvoicePdfToTelegram(db, withPdf, {
        botTokenOverride: FAKE_TOKEN,
        fetchImpl: failSend,
        verifyLocalFileExists: () => true,
        buildUploadFormData: () => ({}) as FormData,
      });
      expect(res1.ok).toBe(false);
      expect(res1.delivery.state).toBe('FAILED');
      expect(res1.delivery.attemptCount).toBe(1);
      expect(res1.summary).not.toContain(FAKE_TOKEN);

      // Attempt 2 (Retry): Telegram returns ok: true
      const okSend = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          result: { message_id: 555 },
        }),
      })) as unknown as typeof fetch;

      const res2 = await sendInvoicePdfToTelegram(db, withPdf, {
        botTokenOverride: FAKE_TOKEN,
        fetchImpl: okSend,
        verifyLocalFileExists: () => true,
        buildUploadFormData: () => ({}) as FormData,
      });
      expect(res2.ok).toBe(true);
      expect(res2.delivery.state).toBe('SENT');
      expect(res2.delivery.attemptCount).toBe(2);
      expect(res2.summary).toContain('#555');

      const stored = await telegramRepo.getLatestForInvoice(db, issued.id);
      expect(stored?.state).toBe('SENT');
    } finally {
      close();
    }
  });

  it('sends backup ZIP to Telegram with date/time and location metadata', async () => {
    const { db, close } = await createTestSqliteDb();
    try {
      await appSettingsRepo.save(db, {
        telegramChatId: '-10055667788',
      });

      let capturedCaption = '';
      const okSend = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, result: { message_id: 901 } }),
      })) as unknown as typeof fetch;

      const res = await sendBackupZipToTelegram(
        db,
        {
          zipUri: 'file:///doc/backups/ramo-backup-2026-12-01.zip',
          filename: 'ramo-backup-2026-12-01.zip',
          exportedAtIso: '2026-12-01T17:45:00.000Z',
          businessLocation: 'Ateli Mandi, Mahendragarh, Haryana, 123021',
          invoiceCount: 3,
          pdfCount: 3,
        },
        {
          botTokenOverride: FAKE_TOKEN,
          fetchImpl: okSend,
          verifyLocalFileExists: () => true,
          buildUploadFormData: ({ caption }) => {
            capturedCaption = caption;
            return {} as FormData;
          },
        }
      );

      expect(res.configured).toBe(true);
      expect(res.ok).toBe(true);
      expect(res.summary).toContain('#901');
      expect(capturedCaption).toContain('2026-12-01T17:45:00.000Z');
      expect(capturedCaption).toContain('Ateli Mandi, Mahendragarh, Haryana, 123021');
      expect(capturedCaption).toContain('file:///doc/backups/ramo-backup-2026-12-01.zip');
      expect(capturedCaption).toContain('3 invoice(s), 3 PDF(s)');
    } finally {
      close();
    }
  });

  it('sends non-blocking activity reports with location/time and redacts bot tokens on failure', async () => {
    const { db, close } = await createTestSqliteDb();
    try {
      const skipped = await sendTelegramActivityReport(db, {
        eventTitle: 'Invoice Cancelled',
        lines: ['Invoice No.: RMG/26-27/0001'],
      });
      expect(skipped.configured).toBe(false);
      expect(skipped.ok).toBe(false);

      await businessProfileRepo.save(db, {
        ...(await businessProfileRepo.get(db)),
        legalName: 'Ramo Seed Co.',
        city: 'Ateli Mandi',
        district: 'Mahendragarh',
        state: 'Haryana',
        stateCode: '06',
        pinCode: '123021',
        profileConfirmedByOwner: true,
      });
      await appSettingsRepo.save(db, {
        telegramChatId: '-10055667788',
      });

      let postedBody = '';
      const okFetch = jest.fn(async (_url: string, init?: RequestInit) => {
        postedBody = String(init?.body ?? '');
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, result: { message_id: 777 } }),
        } as Response;
      }) as unknown as typeof fetch;

      const res = await sendTelegramActivityReport(
        db,
        {
          eventTitle: 'Invoice Cancelled',
          timestampIso: '2026-12-03T14:30:00.000Z',
          lines: [
            'Invoice No.: RMG/26-27/0001',
            'Number Reuse: RMG/26-27/0001 freed for next invoice',
          ],
        },
        {
          botTokenOverride: FAKE_TOKEN,
          fetchImpl: okFetch,
        }
      );

      expect(res.configured).toBe(true);
      expect(res.ok).toBe(true);
      expect(res.summary).toContain('#777');
      const parsedBody = JSON.parse(postedBody) as { chat_id: string; text: string };
      expect(parsedBody.chat_id).toBe('-10055667788');
      expect(parsedBody.text).toContain('Invoice Cancelled');
      expect(parsedBody.text).toContain('Ramo Seed Co.');
      expect(parsedBody.text).toContain('Ateli Mandi, Mahendragarh, Haryana, 123021');
      expect(parsedBody.text).toContain('RMG/26-27/0001 freed for next invoice');

      const failFetch = jest.fn(async () => {
        throw new Error(`https://api.telegram.org/bot${FAKE_TOKEN}/sendMessage timed out`);
      }) as unknown as typeof fetch;
      const failRes = await sendTelegramActivityReport(
        db,
        { eventTitle: 'Customer Added', lines: ['Customer: Buyer X'] },
        { botTokenOverride: FAKE_TOKEN, fetchImpl: failFetch }
      );
      expect(failRes.configured).toBe(true);
      expect(failRes.ok).toBe(false);
      expect(failRes.summary).not.toContain(FAKE_TOKEN);
    } finally {
      close();
    }
  });
});
