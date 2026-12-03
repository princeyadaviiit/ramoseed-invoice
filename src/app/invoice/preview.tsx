import * as Print from 'expo-print';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { InvoiceRecord, invoicesRepo } from '@/core/storage';
import {
  calculateInvoice,
  formatINR,
  validateGSTInvoice,
  validateNonGSTInvoice,
} from '@/core/tax';
import { buildInvoicePreviewHtml, generateAndPersistInvoicePdf } from '@/features/pdf';
import {
  isTelegramConfigured,
  sendInvoicePdfToTelegram,
  sendTelegramActivityReport,
} from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import { formatDisplayDate } from '@/shared/format';
import { FontSize, Palette, Space } from '@/shared/theme';
import { Badge, Banner, Button, Card, ScreenContainer, SectionTitle } from '@/shared/ui';

export default function InvoicePreviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ draftId?: string }>();
  const { db, profile, settings } = useAppContext();

  const [draft, setDraft] = useState<InvoiceRecord | null>(null);
  const [nextNumPreview, setNextNumPreview] = useState<string>('');
  const [nextNumIsReused, setNextNumIsReused] = useState(false);
  const [issuing, setIssuing] = useState(false);

  useEffect(() => {
    if (!db || !params.draftId) return;
    invoicesRepo.getById(db, params.draftId).then(async (inv) => {
      if (!inv) return;
      setDraft(inv);
      const preview = await invoicesRepo.previewNextInvoiceNumber(db, inv.mode, inv.issueDate);
      setNextNumPreview(preview.invoiceNumber);
      setNextNumIsReused(preview.isReusedCancelledNumber);
    });
  }, [db, params.draftId, settings]);

  const validation = useMemo(() => {
    if (!draft || !profile) return null;
    const calc = calculateInvoice({
      mode: draft.mode,
      supplierStateCode: profile.stateCode,
      placeOfSupplyStateCode: draft.placeOfSupplyCode || profile.stateCode,
      reverseCharge: draft.reverseCharge,
      invoiceDiscountType: draft.invoiceDiscountType,
      invoiceDiscountValue: draft.invoiceDiscountValue,
      roundOffEnabled: draft.roundOffEnabled,
      lines: draft.lines.map((l) => ({
        id: l.id,
        productId: l.productId,
        description: l.description,
        hsnSac: l.hsnSac,
        quantity: l.quantity,
        bagSizeKg: l.bagSizeKg,
        unit: l.unit,
        ratePaise: l.ratePaise,
        discountType: l.discountType,
        discountValue: l.discountValue,
        gstRate: l.gstRate,
      })),
    });

    const subject = {
      mode: draft.mode,
      issueDate: draft.issueDate,
      placeOfSupplyStateCode: draft.placeOfSupplyCode,
      shippingAddress: draft.buyerSnapshot.shippingAddress,
      shippingStateCode: draft.buyerSnapshot.stateCode,
      calculation: calc,
      buyer: draft.buyerSnapshot,
    };

    return draft.mode === 'GST_TAX_INVOICE'
      ? validateGSTInvoice(subject, profile)
      : validateNonGSTInvoice(subject, profile);
  }, [draft, profile]);

  if (!draft || !profile || !db) {
    return (
      <ScreenContainer>
        <Text style={styles.mutedText}>Loading draft preview…</Text>
      </ScreenContainer>
    );
  }

  const isGst = draft.mode === 'GST_TAX_INVOICE';

  const handlePrintPreview = async () => {
    try {
      const html = await buildInvoicePreviewHtml(draft);
      await Print.printAsync({ html });
    } catch (err) {
      Alert.alert(
        'Print Preview Failed',
        err instanceof Error ? err.message : 'Unable to open print preview.'
      );
    }
  };

  const handleIssue = async () => {
    if (!validation?.valid) {
      Alert.alert('Validation Errors', 'Resolve all blocking errors before issuing.');
      return;
    }
    setIssuing(true);
    try {
      const issued = await invoicesRepo.issueInvoice(db, {
        id: draft.id,
        mode: draft.mode,
        issueDate: draft.issueDate,
        dueDate: draft.dueDate,
        buyerId: draft.buyerId,
        buyer: draft.buyerSnapshot,
        placeOfSupplyState: draft.placeOfSupplyState,
        placeOfSupplyCode: draft.placeOfSupplyCode,
        reverseCharge: draft.reverseCharge,
        deliveryNote: draft.deliveryNote,
        paymentTerms: draft.paymentTerms,
        buyerOrderNo: draft.buyerOrderNo,
        dispatchDocNo: draft.dispatchDocNo,
        dispatchedThrough: draft.dispatchedThrough,
        destination: draft.destination,
        invoiceDiscountType: draft.invoiceDiscountType,
        invoiceDiscountValue: draft.invoiceDiscountValue,
        roundOffEnabled: draft.roundOffEnabled,
        notes: draft.notes,
        lines: draft.lines.map((l) => ({
          id: l.id,
          productId: l.productId,
          description: l.description,
          hsnSac: l.hsnSac,
          quantity: l.quantity,
          bagSizeKg: l.bagSizeKg,
          unit: l.unit,
          ratePaise: l.ratePaise,
          discountType: l.discountType,
          discountValue: l.discountValue,
          gstRate: l.gstRate,
        })),
      });

      let pdfSentToTelegram = false;
      let pdfIssueNote = '';
      try {
        const pdfRes = await generateAndPersistInvoicePdf(db, issued);
        if (await isTelegramConfigured(db)) {
          const refreshed = (await invoicesRepo.getById(db, issued.id)) ?? {
            ...issued,
            pdfUri: pdfRes.pdfUri,
          };
          const tgRes = await sendInvoicePdfToTelegram(db, refreshed);
          pdfSentToTelegram = tgRes.ok;
          if (!tgRes.ok) {
            pdfIssueNote = tgRes.summary;
          }
        }
      } catch (pdfErr) {
        pdfIssueNote = pdfErr instanceof Error ? pdfErr.message : 'PDF generation failed';
      }

      if (!pdfSentToTelegram) {
        void sendTelegramActivityReport(db, {
          eventTitle: 'Invoice Issued',
          lines: [
            `Invoice No.: ${issued.invoiceNumber ?? issued.id}`,
            `Mode: ${issued.mode === 'GST_TAX_INVOICE' ? 'GST Tax Invoice' : 'Commercial Invoice (Non-GST)'}`,
            `Buyer: ${issued.buyerSnapshot.name || 'Not entered'}`,
            `Qty: ${issued.totalBags} Bags (${issued.totalWeightKg} Kg)`,
            `Total: ${formatINR(issued.grandTotalPaise)}`,
            pdfIssueNote ? `Telegram PDF Note: ${pdfIssueNote}` : null,
          ],
        });
      }

      router.replace({
        pathname: '/invoice/[id]',
        params: { id: issued.id, justIssued: '1' },
      });
    } catch (err) {
      Alert.alert(
        'Issue Failed',
        err instanceof Error ? err.message : 'Unable to issue invoice.'
      );
    } finally {
      setIssuing(false);
    }
  };

  return (
    <ScreenContainer
      footer={
        <View style={styles.footerBtns}>
          <Button
            label="Print Preview"
            variant="outline"
            compact
            style={{ flex: 1 }}
            onPress={handlePrintPreview}
          />
          <Button
            label="Save & Issue Invoice"
            loading={issuing}
            disabled={!validation?.valid}
            style={{ flex: 2 }}
            onPress={handleIssue}
          />
        </View>
      }
    >
      {validation && validation.errors.length > 0 ? (
        <Banner
          tone="error"
          title="Cannot issue yet"
          message={validation.errors.map((e) => `• ${e.message}`).join('\n')}
        />
      ) : null}

      {validation && validation.warnings.length > 0 ? (
        <Banner
          tone="warning"
          title="Review warnings"
          message={validation.warnings.map((w) => `• ${w.message}`).join('\n')}
        />
      ) : null}

      <Card>
        <View style={styles.topRow}>
          <Badge
            label={isGst ? 'TAX INVOICE (GST)' : 'COMMERCIAL INVOICE (NON-GST)'}
            tone={isGst ? 'green' : 'neutral'}
          />
          <Badge
            label={`Next No: ${nextNumPreview || 'TBD'}${nextNumIsReused ? ' (Reused)' : ''}`}
            tone="wheat"
          />
        </View>
        <Text style={styles.summaryHeading}>
          {profile.legalName || profile.tradeName || 'Supplier Not Configured'}
        </Text>
        <Text style={styles.mutedText}>
          Date: {formatDisplayDate(draft.issueDate)} · FY {draft.financialYear}
        </Text>
        {isGst ? (
          <Text style={styles.mutedText}>
            Supplier GSTIN: {profile.gstin || '—'} · Place of Supply: {draft.placeOfSupplyState}{' '}
            ({draft.placeOfSupplyCode})
          </Text>
        ) : null}
      </Card>

      <Card>
        <SectionTitle title="Buyer & Transport" />
        <Text style={styles.boldText}>{draft.buyerSnapshot.name || '—'}</Text>
        <Text style={styles.mutedText}>{draft.buyerSnapshot.billingAddress || '—'}</Text>
        {isGst && draft.buyerSnapshot.gstin ? (
          <Text style={styles.mutedText}>GSTIN: {draft.buyerSnapshot.gstin}</Text>
        ) : null}
        {draft.dispatchedThrough || draft.buyerOrderNo ? (
          <Text style={styles.mutedText}>
            Transport Mode: {draft.dispatchedThrough || '—'} · Vehicle No.:{' '}
            {draft.buyerOrderNo || '—'}
          </Text>
        ) : null}
      </Card>

      <Card>
        <SectionTitle
          title={`Items (${draft.lines.length})`}
          subtitle={`${draft.totalBags} Bags · ${draft.totalWeightKg} Kg Total`}
        />
        {draft.lines.map((l, idx) => (
          <View key={l.id} style={styles.itemRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.boldText}>
                {idx + 1}. {l.description || 'Untitled'}
              </Text>
              <Text style={styles.mutedText}>
                {l.quantity} Bags × {l.bagSizeKg} Kg = {l.totalWeightKg} Kg ·{' '}
                {formatINR(l.ratePaise)}/Kg
                {l.hsnSac ? ` · HSN ${l.hsnSac}` : ''}
                {isGst ? ` · GST ${l.gstRate}%` : ''}
              </Text>
            </View>
            <Text style={styles.boldText}>{formatINR(l.lineTotalPaise)}</Text>
          </View>
        ))}

        <View style={styles.totalsDivider}>
          <View style={styles.totalLine}>
            <Text style={styles.mutedText}>{isGst ? 'Taxable Value' : 'Subtotal'}</Text>
            <Text style={styles.boldText}>{formatINR(draft.taxableValuePaise)}</Text>
          </View>
          {isGst && draft.cgstPaise > 0 ? (
            <>
              <View style={styles.totalLine}>
                <Text style={styles.mutedText}>CGST</Text>
                <Text style={styles.boldText}>{formatINR(draft.cgstPaise)}</Text>
              </View>
              <View style={styles.totalLine}>
                <Text style={styles.mutedText}>SGST</Text>
                <Text style={styles.boldText}>{formatINR(draft.sgstPaise)}</Text>
              </View>
            </>
          ) : null}
          {isGst && draft.igstPaise > 0 ? (
            <View style={styles.totalLine}>
              <Text style={styles.mutedText}>IGST</Text>
              <Text style={styles.boldText}>{formatINR(draft.igstPaise)}</Text>
            </View>
          ) : null}
          {draft.roundOffPaise !== 0 ? (
            <View style={styles.totalLine}>
              <Text style={styles.mutedText}>Round Off</Text>
              <Text style={styles.boldText}>{formatINR(draft.roundOffPaise)}</Text>
            </View>
          ) : null}
          <View style={styles.totalLine}>
            <Text style={styles.grandLabel}>Grand Total</Text>
            <Text style={styles.grandVal}>{formatINR(draft.grandTotalPaise)}</Text>
          </View>
          <Text style={styles.wordsText}>INR {draft.amountInWords}</Text>
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.xs,
  },
  summaryHeading: {
    fontSize: FontSize.section,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  boldText: {
    fontSize: FontSize.body,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  mutedText: {
    fontSize: FontSize.sm,
    color: Palette.textSecondary,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    gap: Space.sm,
  },
  totalsDivider: {
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    paddingTop: Space.sm,
    gap: 4,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  grandLabel: {
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  grandVal: {
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.brandGreen,
  },
  wordsText: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
    marginTop: 4,
  },
  footerBtns: {
    flexDirection: 'row',
    gap: Space.sm,
  },
});
