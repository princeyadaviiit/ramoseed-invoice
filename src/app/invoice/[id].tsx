import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import {
  InvoiceRecord,
  invoicesRepo,
  TelegramDeliveryRecord,
  telegramRepo,
} from '@/core/storage';
import { formatINR } from '@/core/tax';
import {
  doesPdfFileExist,
  exportPdfCopyToPickedFolder,
  generateAndPersistInvoicePdf,
  openInvoicePdf,
  shareInvoicePdf,
} from '@/features/pdf';
import {
  isTelegramConfigured,
  sendInvoicePdfToTelegram,
  sendTelegramActivityReport,
} from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import {
  formatDisplayDate,
  formatInvoiceDisplayNumber,
  formatTimestampDisplay,
} from '@/shared/format';
import { FontSize, Palette, Space } from '@/shared/theme';
import { Badge, Banner, Button, Card, ScreenContainer, SectionTitle } from '@/shared/ui';

export default function InvoiceDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; justIssued?: string }>();
  const { db } = useAppContext();

  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);
  const [tgDelivery, setTgDelivery] = useState<TelegramDeliveryRecord | null>(null);
  const [tgReady, setTgReady] = useState(false);
  const [busyPdf, setBusyPdf] = useState(false);
  const [busyTg, setBusyTg] = useState(false);

  const loadData = useCallback(async () => {
    if (!db || !params.id) return;
    const [inv, tg, configured] = await Promise.all([
      invoicesRepo.getById(db, params.id),
      telegramRepo.getLatestForInvoice(db, params.id),
      isTelegramConfigured(db),
    ]);
    setInvoice(inv);
    setTgDelivery(tg);
    setTgReady(configured);
  }, [db, params.id]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  if (!invoice || !db) {
    return (
      <ScreenContainer>
        <Text style={styles.muted}>Loading invoice…</Text>
      </ScreenContainer>
    );
  }

  const isGst = invoice.mode === 'GST_TAX_INVOICE';
  const pdfExists = doesPdfFileExist(invoice.pdfUri);
  const displayNumber = formatInvoiceDisplayNumber(invoice);
  const exportNumberToken =
    invoice.invoiceNumber ?? invoice.cancelledInvoiceNumber ?? invoice.id;

  const handleRegeneratePdf = async () => {
    setBusyPdf(true);
    try {
      await generateAndPersistInvoicePdf(db, invoice);
      void sendTelegramActivityReport(db, {
        eventTitle: 'Invoice PDF Regenerated',
        lines: [
          `Invoice No.: ${displayNumber}`,
          `Buyer: ${invoice.buyerSnapshot.name || '—'}`,
          `Total: ${formatINR(invoice.grandTotalPaise)}`,
        ],
      });
      await loadData();
      Alert.alert('PDF Saved', 'Invoice PDF generated and saved locally.');
    } catch (err) {
      await loadData();
      Alert.alert('PDF Failed', err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleOpenPdf = async () => {
    if (!invoice.pdfUri) return;
    try {
      await openInvoicePdf(invoice.pdfUri, exportNumberToken);
    } catch (err) {
      Alert.alert(
        'Open PDF Failed',
        err instanceof Error ? err.message : 'Unable to open PDF.'
      );
    }
  };

  const handleSharePdf = async () => {
    if (!invoice.pdfUri) return;
    try {
      await shareInvoicePdf(invoice.pdfUri, exportNumberToken);
      void sendTelegramActivityReport(db, {
        eventTitle: 'Invoice PDF Shared',
        lines: [
          `Invoice No.: ${displayNumber}`,
          `Buyer: ${invoice.buyerSnapshot.name || '—'}`,
          `Total: ${formatINR(invoice.grandTotalPaise)}`,
        ],
      });
    } catch (err) {
      Alert.alert('Share Failed', err instanceof Error ? err.message : 'Unable to share PDF.');
    }
  };

  const handleExportCopy = async () => {
    if (!invoice.pdfUri) return;
    try {
      const destUri = await exportPdfCopyToPickedFolder(invoice.pdfUri, exportNumberToken);
      void sendTelegramActivityReport(db, {
        eventTitle: 'Invoice PDF Exported to Folder',
        lines: [
          `Invoice No.: ${displayNumber}`,
          `Buyer: ${invoice.buyerSnapshot.name || '—'}`,
          `Saved To: ${destUri}`,
        ],
      });
      Alert.alert('Exported', 'PDF copy saved to your selected folder.');
    } catch (err) {
      Alert.alert(
        'Export Failed',
        err instanceof Error ? err.message : 'Unable to export copy.'
      );
    }
  };

  const handleSendTelegram = async () => {
    setBusyTg(true);
    try {
      const res = await sendInvoicePdfToTelegram(db, invoice);
      await loadData();
      Alert.alert(res.ok ? 'Telegram Sent' : 'Telegram Failed', res.summary);
    } catch (err) {
      await loadData();
      Alert.alert(
        'Telegram Error',
        err instanceof Error ? err.message : 'Failed to send to Telegram.'
      );
    } finally {
      setBusyTg(false);
    }
  };

  const handleDuplicate = async () => {
    const newDraft = await invoicesRepo.duplicateAsDraft(db, invoice.id);
    void sendTelegramActivityReport(db, {
      eventTitle: 'Invoice Duplicated as Draft',
      lines: [
        `Source Invoice: ${displayNumber}`,
        `Buyer: ${invoice.buyerSnapshot.name || '—'}`,
      ],
    });
    router.push({ pathname: '/invoice/new', params: { draftId: newDraft.id } });
  };

  const handleCancelInvoice = () => {
    Alert.alert(
      'Cancel Issued Invoice',
      `Mark ${displayNumber} as CANCELLED? When "Reuse Cancelled Numbers" is active in Settings, this invoice number is freed for your next invoice while keeping the cancelled record.`,
      [
        { text: 'Keep Issued', style: 'cancel' },
        {
          text: 'Mark Cancelled',
          style: 'destructive',
          onPress: async () => {
            const cancelRes = await invoicesRepo.cancelInvoice(
              db,
              invoice.id,
              'Cancelled by owner'
            );
            if (pdfExists) {
              await generateAndPersistInvoicePdf(
                db,
                (await invoicesRepo.getById(db, invoice.id)) ?? invoice
              ).catch(() => {});
            }
            void sendTelegramActivityReport(db, {
              eventTitle: 'Invoice Cancelled',
              lines: [
                `Invoice No.: ${cancelRes.cancelledInvoiceNumber ?? displayNumber}`,
                `Buyer: ${invoice.buyerSnapshot.name || '—'}`,
                `Qty: ${invoice.totalBags} Bags (${invoice.totalWeightKg} Kg)`,
                `Total: ${formatINR(invoice.grandTotalPaise)}`,
                'Reason: Cancelled by owner',
                cancelRes.numberReleasedForReuse
                  ? `Number Reuse: ${cancelRes.cancelledInvoiceNumber} freed for next invoice`
                  : 'Number Reuse: Disabled (number retired)',
              ],
            });
            await loadData();
          },
        },
      ]
    );
  };

  const cancelledReuseNotice =
    invoice.invoiceNumber === null && invoice.cancelledInvoiceNumber
      ? `Original number ${invoice.cancelledInvoiceNumber} has been freed for reuse on a new invoice.`
      : `Number ${displayNumber} remains permanently retired.`;

  return (
    <ScreenContainer>
      {params.justIssued === '1' && pdfExists ? (
        <Banner
          tone="success"
          title="Invoice Issued & PDF Saved"
          message={`Invoice ${displayNumber} has been saved locally.${
            tgDelivery?.state === 'SENT'
              ? ' Sent automatically to Telegram.'
              : tgDelivery?.state === 'FAILED'
                ? ` Telegram auto-send failed (${tgDelivery.responseSummary}).`
                : ''
          }`}
          action={<Button label="Share PDF to Any App" onPress={handleSharePdf} />}
        />
      ) : null}

      {invoice.status === 'CANCELLED' ? (
        <Banner
          tone="error"
          title="Invoice Cancelled"
          message={`Cancelled on ${formatTimestampDisplay(invoice.cancelledAt)}. ${cancelledReuseNotice}`}
        />
      ) : null}

      <Card>
        <View style={styles.headerBadges}>
          <Badge
            label={isGst ? 'GST Tax Invoice' : 'Non-GST Commercial'}
            tone={isGst ? 'green' : 'neutral'}
          />
          <Badge
            label={invoice.status}
            tone={invoice.status === 'ISSUED' ? 'green' : 'error'}
          />
        </View>
        <Text style={styles.invNumber}>{displayNumber}</Text>
        <Text style={styles.muted}>
          Dated {formatDisplayDate(invoice.issueDate)} · Issued{' '}
          {formatTimestampDisplay(invoice.issuedAt ?? invoice.createdAt)} · FY{' '}
          {invoice.financialYear}
        </Text>
        <Text style={styles.grandTotal}>{formatINR(invoice.grandTotalPaise)}</Text>
        <Text style={styles.muted}>INR {invoice.amountInWords}</Text>
      </Card>

      <Card>
        <SectionTitle title="Local PDF File" />
        {pdfExists && invoice.pdfUri ? (
          <>
            <Banner
              tone="success"
              title="PDF Saved Locally"
              message={`Generated ${formatTimestampDisplay(invoice.pdfGeneratedAt)}\n${invoice.pdfUri}`}
            />
            <Button label="Share PDF (WhatsApp, Email, Any App)" onPress={handleSharePdf} />
            <View style={styles.btnRow}>
              <Button
                label="Open PDF"
                variant="secondary"
                compact
                style={{ flex: 1 }}
                onPress={handleOpenPdf}
              />
              <Button
                label="Save to Folder"
                variant="outline"
                compact
                style={{ flex: 1 }}
                onPress={handleExportCopy}
              />
            </View>
            <Button
              label="Regenerate PDF"
              variant="outline"
              compact
              loading={busyPdf}
              onPress={handleRegeneratePdf}
            />
          </>
        ) : (
          <Banner
            tone="error"
            title="PDF Not Saved Yet"
            message={
              invoice.pdfGenerationError
                ? `Last error: ${invoice.pdfGenerationError}. Your invoice number (${invoice.invoiceNumber}) is preserved.`
                : 'No local PDF found for this invoice. Tap below to generate and save it.'
            }
            action={
              <Button
                label="Generate & Save PDF"
                loading={busyPdf}
                onPress={handleRegeneratePdf}
              />
            }
          />
        )}
      </Card>

      <Card>
        <SectionTitle
          title="Telegram Forwarding"
          right={
            tgDelivery ? (
              <Badge
                label={tgDelivery.state}
                tone={
                  tgDelivery.state === 'SENT'
                    ? 'green'
                    : tgDelivery.state === 'FAILED'
                      ? 'error'
                      : 'wheat'
                }
              />
            ) : (
              <Badge label="NOT SENT" />
            )
          }
        />
        {tgDelivery ? (
          <Text style={styles.muted}>
            Attempts: {tgDelivery.attemptCount} · Last:{' '}
            {formatTimestampDisplay(tgDelivery.lastAttemptAt)}
            {'\n'}
            {tgDelivery.responseSummary}
          </Text>
        ) : (
          <Text style={styles.muted}>
            {tgReady
              ? 'Telegram Bot & Chat ID configured. Tap below to send saved PDF.'
              : 'Configure Telegram Bot Token and Chat ID in Settings for automatic forwarding.'}
          </Text>
        )}
        <Button
          label={
            tgDelivery?.state === 'FAILED'
              ? 'Retry Telegram Upload'
              : tgDelivery?.state === 'SENT'
                ? 'Resend to Telegram'
                : 'Send PDF to Telegram'
          }
          variant={tgDelivery?.state === 'FAILED' ? 'danger' : 'outline'}
          disabled={!pdfExists || !tgReady}
          loading={busyTg}
          onPress={handleSendTelegram}
        />
      </Card>

      <Card>
        <SectionTitle title="Invoice Snapshot" />
        <Text style={styles.bold}>
          Supplier: {invoice.supplierSnapshot.legalName || invoice.supplierSnapshot.tradeName}
        </Text>
        {isGst && invoice.supplierSnapshot.gstin ? (
          <Text style={styles.muted}>Supplier GSTIN: {invoice.supplierSnapshot.gstin}</Text>
        ) : null}
        <Text style={[styles.bold, { marginTop: Space.xs }]}>
          Buyer: {invoice.buyerSnapshot.name}
        </Text>
        <Text style={styles.muted}>{invoice.buyerSnapshot.billingAddress}</Text>
        {isGst && invoice.buyerSnapshot.gstin ? (
          <Text style={styles.muted}>Buyer GSTIN: {invoice.buyerSnapshot.gstin}</Text>
        ) : null}
        {invoice.dispatchedThrough || invoice.buyerOrderNo ? (
          <Text style={styles.muted}>
            Transport Mode: {invoice.dispatchedThrough || '—'} · Vehicle No.:{' '}
            {invoice.buyerOrderNo || '—'}
          </Text>
        ) : null}
        <Text style={styles.muted}>
          Total Qty: {invoice.totalBags} Bags · Total Weight: {invoice.totalWeightKg} Kg
        </Text>

        <View style={styles.linesBlock}>
          {invoice.lines.map((l, i) => (
            <View key={l.id} style={styles.lineRow}>
              <Text style={styles.lineDesc}>
                {i + 1}. {l.description} ({l.quantity} Bags × {l.bagSizeKg} Kg ={' '}
                {l.totalWeightKg} Kg @ {formatINR(l.ratePaise)}/Kg)
              </Text>
              <Text style={styles.bold}>{formatINR(l.lineTotalPaise)}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <View style={styles.btnRow}>
          <Button
            label="Duplicate as Draft"
            variant="outline"
            compact
            style={{ flex: 1 }}
            onPress={handleDuplicate}
          />
          {invoice.status === 'ISSUED' ? (
            <Button
              label="Cancel Invoice"
              variant="danger"
              compact
              style={{ flex: 1 }}
              onPress={handleCancelInvoice}
            />
          ) : null}
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerBadges: {
    flexDirection: 'row',
    gap: Space.xs,
  },
  invNumber: {
    fontSize: 22,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  grandTotal: {
    fontSize: 24,
    fontWeight: '700',
    color: Palette.brandGreen,
    marginTop: 4,
  },
  bold: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  muted: {
    fontSize: FontSize.sm,
    color: Palette.textSecondary,
    lineHeight: 20,
  },
  btnRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  linesBlock: {
    marginTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    paddingTop: Space.sm,
    gap: Space.xs,
  },
  lineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  lineDesc: {
    flex: 1,
    fontSize: FontSize.sm,
    color: Palette.textPrimary,
  },
});
