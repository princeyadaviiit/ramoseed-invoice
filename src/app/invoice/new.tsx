import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  InvoiceDraftInput,
  invoicesRepo,
  partiesRepo,
  Party,
  Product,
  productsRepo,
} from '@/core/storage';
import {
  calculateInvoice,
  formatINR,
  getFinancialYear,
  InvoiceMode,
  paiseToRupeesFixed,
  rupeesToPaise,
} from '@/core/tax';
import { sendTelegramActivityReport } from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import { formatLiveDateTime, todayIsoDate } from '@/shared/format';
import { createId } from '@/shared/ids';
import { StatePickerModal } from '@/shared/StatePickerModal';
import { FontSize, Palette, Radius, Space } from '@/shared/theme';
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  InputField,
  ScreenContainer,
  SectionTitle,
} from '@/shared/ui';

interface EditableLine {
  id: string;
  productId: string | null;
  description: string;
  hsnSac: string;
  quantityText: string;
  bagSizeText: string;
  unit: string;
  rateText: string;
  gstRateText: string;
}

function createBlankLine(): EditableLine {
  return {
    id: createId('lin'),
    productId: null,
    description: '',
    hsnSac: '',
    quantityText: '1',
    bagSizeText: '1',
    unit: 'Bags',
    rateText: '0',
    gstRateText: '0',
  };
}

function parseEditableLine(line: EditableLine) {
  const quantity = Number(line.quantityText || '0');
  const bagSizeKg = Number(line.bagSizeText || '0');
  const ratePaise = rupeesToPaise(line.rateText || '0');
  const gstRate = Number(line.gstRateText || '0');
  return {
    id: line.id,
    productId: line.productId,
    description: line.description,
    hsnSac: line.hsnSac,
    quantity: Number.isFinite(quantity) && quantity >= 0 ? quantity : 0,
    bagSizeKg: Number.isFinite(bagSizeKg) && bagSizeKg >= 0 ? bagSizeKg : 0,
    unit: 'Bags',
    ratePaise,
    discountType: 'FIXED' as const,
    discountValue: 0,
    gstRate: Number.isFinite(gstRate) && gstRate >= 0 ? gstRate : 0,
  };
}

export default function InvoiceEditorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; draftId?: string }>();
  const { db, profile, settings } = useAppContext();

  const [draftId, setDraftId] = useState<string | undefined>(params.draftId);
  const [mode, setMode] = useState<InvoiceMode>(
    params.mode === 'GST_TAX_INVOICE' || params.mode === 'NON_GST_COMMERCIAL'
      ? params.mode
      : (settings?.defaultTaxMode ?? 'NON_GST_COMMERCIAL')
  );
  const [issueDate, setIssueDate] = useState(todayIsoDate());
  const [dueDate, setDueDate] = useState(todayIsoDate());
  const [buyerId, setBuyerId] = useState<string | null>(null);
  const [buyerName, setBuyerName] = useState('');
  const [buyerBillingAddress, setBuyerBillingAddress] = useState('');
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [buyerShippingAddress, setBuyerShippingAddress] = useState('');
  const [buyerState, setBuyerState] = useState(profile?.state ?? '');
  const [buyerStateCode, setBuyerStateCode] = useState(profile?.stateCode ?? '');
  const [buyerGstin, setBuyerGstin] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [placeOfSupplyState, setPlaceOfSupplyState] = useState(profile?.state ?? '');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(profile?.stateCode ?? '');
  const [reverseCharge, setReverseCharge] = useState(false);

  const [deliveryNote, setDeliveryNote] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [buyerOrderNo, setBuyerOrderNo] = useState('');
  const [dispatchDocNo, setDispatchDocNo] = useState('');
  const [dispatchedThrough, setDispatchedThrough] = useState('');
  const [destination, setDestination] = useState('');
  const [notes, setNotes] = useState('');

  const [roundOffEnabled, setRoundOffEnabled] = useState(
    settings?.defaultRoundOffEnabled ?? true
  );

  const [lines, setLines] = useState<EditableLine[]>([createBlankLine()]);
  const [showMeta, setShowMeta] = useState(true);
  const [saving, setSaving] = useState(false);

  const [parties, setParties] = useState<Party[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [buyerPickerOpen, setBuyerPickerOpen] = useState(false);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [buyerSearch, setBuyerSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [statePickerTarget, setStatePickerTarget] = useState<'buyer' | 'pos' | null>(null);

  useEffect(() => {
    if (!db) return;
    Promise.all([partiesRepo.list(db), productsRepo.list(db, { activeOnly: true })]).then(
      ([pts, prds]) => {
        setParties(pts);
        setProducts(prds);
      }
    );
  }, [db]);

  useEffect(() => {
    if (!db || !params.draftId) return;
    invoicesRepo.getById(db, params.draftId).then((inv) => {
      if (!inv) return;
      if (inv.status !== 'DRAFT') {
        router.replace({ pathname: '/invoice/[id]', params: { id: inv.id } });
        return;
      }
      setDraftId(inv.id);
      setMode(inv.mode);
      setIssueDate(inv.issueDate);
      setDueDate(inv.dueDate);
      setBuyerId(inv.buyerId);
      setBuyerName(inv.buyerSnapshot.name);
      setBuyerBillingAddress(inv.buyerSnapshot.billingAddress);
      const same =
        !inv.buyerSnapshot.shippingAddress ||
        inv.buyerSnapshot.shippingAddress === inv.buyerSnapshot.billingAddress;
      setSameAsBilling(same);
      setBuyerShippingAddress(inv.buyerSnapshot.shippingAddress);
      setBuyerState(inv.buyerSnapshot.state);
      setBuyerStateCode(inv.buyerSnapshot.stateCode);
      setBuyerGstin(inv.buyerSnapshot.gstin);
      setBuyerPhone(inv.buyerSnapshot.phone);
      setBuyerEmail(inv.buyerSnapshot.email);
      setPlaceOfSupplyState(inv.placeOfSupplyState);
      setPlaceOfSupplyCode(inv.placeOfSupplyCode);
      setReverseCharge(inv.reverseCharge);
      setDeliveryNote(inv.deliveryNote);
      setPaymentTerms(inv.paymentTerms);
      setBuyerOrderNo(inv.buyerOrderNo);
      setDispatchDocNo(inv.dispatchDocNo);
      setDispatchedThrough(inv.dispatchedThrough);
      setDestination(inv.destination);
      setNotes(inv.notes);
      setRoundOffEnabled(inv.roundOffEnabled);
      if (inv.lines.length > 0) {
        setLines(
          inv.lines.map((l) => ({
            id: l.id,
            productId: l.productId,
            description: l.description,
            hsnSac: l.hsnSac,
            quantityText: String(l.quantity),
            bagSizeText: String(l.bagSizeKg ?? 1),
            unit: 'Bags',
            rateText: paiseToRupeesFixed(l.ratePaise),
            gstRateText: String(l.gstRate),
          }))
        );
      }
    });
  }, [db, params.draftId, router]);

  const parsedLines = useMemo(() => lines.map(parseEditableLine), [lines]);

  const calculation = useMemo(() => {
    return calculateInvoice({
      mode,
      supplierStateCode: profile?.stateCode ?? '',
      placeOfSupplyStateCode: placeOfSupplyCode || buyerStateCode || profile?.stateCode || '',
      reverseCharge,
      invoiceDiscountType: 'FIXED',
      invoiceDiscountValue: 0,
      roundOffEnabled,
      lines: parsedLines,
    });
  }, [
    mode,
    profile?.stateCode,
    placeOfSupplyCode,
    buyerStateCode,
    reverseCharge,
    roundOffEnabled,
    parsedLines,
  ]);

  const selectSavedParty = (p: Party) => {
    setBuyerId(p.id);
    setBuyerName(p.name);
    setBuyerBillingAddress(p.billingAddress);
    const same = !p.shippingAddress || p.shippingAddress === p.billingAddress;
    setSameAsBilling(same);
    setBuyerShippingAddress(p.shippingAddress);
    setBuyerState(p.state);
    setBuyerStateCode(p.stateCode);
    setBuyerGstin(p.gstin);
    setBuyerPhone(p.phone);
    setBuyerEmail(p.email);
    if (p.stateCode) {
      setPlaceOfSupplyState(p.state);
      setPlaceOfSupplyCode(p.stateCode);
    }
    setBuyerPickerOpen(false);
  };

  const addProductLine = (p: Product) => {
    const nextLine: EditableLine = {
      id: createId('lin'),
      productId: p.id,
      description: p.description || p.name,
      hsnSac: p.hsnSac,
      quantityText: '1',
      bagSizeText: String(p.defaultBagSizeKg ?? 1),
      unit: 'Bags',
      rateText: paiseToRupeesFixed(p.defaultRatePaise),
      gstRateText: String(p.defaultGstRate),
    };
    setLines((prev) => {
      if (prev.length === 1 && !prev[0].description.trim() && prev[0].rateText === '0') {
        return [nextLine];
      }
      return [...prev, nextLine];
    });
    setProductPickerOpen(false);
  };

  const updateLine = (id: string, patch: Partial<EditableLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const moveLine = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= lines.length) return;
    setLines((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeLine = (id: string) => {
    setLines((prev) => {
      const next = prev.filter((l) => l.id !== id);
      return next.length > 0 ? next : [createBlankLine()];
    });
  };

  const buildDraftPayload = (): InvoiceDraftInput => {
    return {
      id: draftId,
      mode,
      issueDate: issueDate.trim() || todayIsoDate(),
      dueDate: dueDate.trim() || issueDate.trim() || todayIsoDate(),
      buyerId,
      buyer: {
        name: buyerName.trim(),
        billingAddress: buyerBillingAddress.trim(),
        shippingAddress: sameAsBilling
          ? buyerBillingAddress.trim()
          : buyerShippingAddress.trim(),
        state: buyerState.trim(),
        stateCode: buyerStateCode.trim(),
        gstin: buyerGstin.trim().toUpperCase(),
        phone: buyerPhone.trim(),
        email: buyerEmail.trim(),
      },
      placeOfSupplyState: placeOfSupplyState.trim() || buyerState.trim(),
      placeOfSupplyCode: placeOfSupplyCode.trim() || buyerStateCode.trim(),
      reverseCharge: mode === 'GST_TAX_INVOICE' ? reverseCharge : false,
      deliveryNote: deliveryNote.trim(),
      paymentTerms: paymentTerms.trim(),
      buyerOrderNo: buyerOrderNo.trim(),
      dispatchDocNo: dispatchDocNo.trim(),
      dispatchedThrough: dispatchedThrough.trim(),
      destination: destination.trim(),
      invoiceDiscountType: 'FIXED',
      invoiceDiscountValue: 0,
      roundOffEnabled,
      notes: notes.trim(),
      lines: parsedLines,
    };
  };

  const persistDraft = async (goToPreview: boolean) => {
    if (!db) return;
    setSaving(true);
    try {
      const wasExisting = Boolean(draftId);
      const saved = await invoicesRepo.saveDraft(db, buildDraftPayload());
      setDraftId(saved.id);
      if (goToPreview) {
        router.push({ pathname: '/invoice/preview', params: { draftId: saved.id } });
      } else {
        void sendTelegramActivityReport(db, {
          eventTitle: wasExisting ? 'Invoice Draft Updated' : 'Invoice Draft Saved',
          lines: [
            `Mode: ${saved.mode === 'GST_TAX_INVOICE' ? 'GST Tax Invoice' : 'Commercial Invoice (Non-GST)'}`,
            `Buyer: ${saved.buyerSnapshot.name || 'Not entered'}`,
            `Qty: ${saved.totalBags} Bags (${saved.totalWeightKg} Kg)`,
            `Estimated Total: ${formatINR(saved.grandTotalPaise)}`,
          ],
        });
        Alert.alert('Draft Saved', 'Invoice draft saved locally on device.');
      }
    } catch (err) {
      Alert.alert('Save Error', err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setSaving(false);
    }
  };

  const isGst = mode === 'GST_TAX_INVOICE';
  const filteredParties = parties.filter(
    (p) =>
      !buyerSearch.trim() ||
      p.name.toLowerCase().includes(buyerSearch.toLowerCase()) ||
      p.gstin.toLowerCase().includes(buyerSearch.toLowerCase())
  );
  const filteredProducts = products.filter(
    (p) =>
      !productSearch.trim() ||
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.hsnSac.toLowerCase().includes(productSearch.toLowerCase())
  );

  return (
    <ScreenContainer
      footer={
        <View style={styles.stickyFooter}>
          <View style={styles.stickyTotalsRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.stickyLabel}>
                {calculation.totalBags} Bags · {calculation.totalWeightKg} Kg Total
              </Text>
              <Text style={styles.stickySub}>
                {isGst
                  ? calculation.supplyTaxType === 'INTRA_STATE'
                    ? `CGST ${formatINR(calculation.cgstPaise)} + SGST ${formatINR(calculation.sgstPaise)}`
                    : `IGST ${formatINR(calculation.igstPaise)}`
                  : 'Commercial Total (No GST)'}
              </Text>
            </View>
            <Text style={styles.stickyAmount}>{formatINR(calculation.grandTotalPaise)}</Text>
          </View>
          <View style={styles.footerBtns}>
            <Button
              label="Save Draft"
              variant="outline"
              compact
              loading={saving}
              style={{ flex: 1 }}
              onPress={() => persistDraft(false)}
            />
            <Button
              label="Preview & Issue"
              loading={saving}
              style={{ flex: 2 }}
              onPress={() => persistDraft(true)}
            />
          </View>
        </View>
      }
    >
      <Card>
        <SectionTitle
          title="Document Mode"
          subtitle="GST Tax Invoice charges CGST/SGST or IGST. Non-GST omits all GST columns."
        />
        <View style={styles.modeRow}>
          <Pressable
            onPress={() => setMode('GST_TAX_INVOICE')}
            style={[styles.modeBtn, isGst && styles.modeBtnActive]}
          >
            <Text style={[styles.modeBtnTitle, isGst && styles.modeBtnTitleActive]}>
              GST Tax Invoice
            </Text>
            <Text style={styles.modeBtnSub}>Requires GSTIN &amp; Rule 46 fields</Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('NON_GST_COMMERCIAL')}
            style={[styles.modeBtn, !isGst && styles.modeBtnActive]}
          >
            <Text style={[styles.modeBtnTitle, !isGst && styles.modeBtnTitleActive]}>
              Non-GST Commercial
            </Text>
            <Text style={styles.modeBtnSub}>No GST columns or tax credit</Text>
          </Pressable>
        </View>

        {isGst && (!profile?.isGstRegistered || !profile?.gstConfirmedByOwner) ? (
          <Banner
            tone="warning"
            message="Business profile is not confirmed as GST-registered. Configure and confirm GSTIN in Business Profile before issuing a GST Tax Invoice."
            action={
              <Button
                label="Open Business Setup"
                variant="secondary"
                compact
                onPress={() => router.push('/business-setup')}
              />
            }
          />
        ) : null}

        {!isGst && profile?.isGstRegistered ? (
          <Banner
            tone="warning"
            message="Your business is marked GST-registered. Use Non-GST Commercial Invoice only when legally permitted (never to omit tax on a taxable supply)."
          />
        ) : null}
      </Card>

      <Card>
        <SectionTitle
          title="Buyer & Consignee"
          right={
            <Button
              label="Pick Saved"
              variant="outline"
              compact
              onPress={() => setBuyerPickerOpen(true)}
            />
          }
        />
        <InputField
          label="Buyer Name"
          required
          value={buyerName}
          onChangeText={setBuyerName}
          placeholder="Customer / Firm Name"
        />
        <InputField
          label="Billing Address (Bill To)"
          multiline
          value={buyerBillingAddress}
          onChangeText={setBuyerBillingAddress}
          placeholder="Billing address"
        />
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Ship To same as Bill To</Text>
          <Switch
            value={sameAsBilling}
            onValueChange={setSameAsBilling}
            trackColor={{ true: Palette.brandGreen, false: Palette.border }}
          />
        </View>
        {!sameAsBilling ? (
          <InputField
            label="Consignee / Shipping Address (Ship To)"
            multiline
            value={buyerShippingAddress}
            onChangeText={setBuyerShippingAddress}
            placeholder="Delivery address"
          />
        ) : null}

        <View style={styles.row2}>
          <View style={styles.col}>
            <Text style={styles.fieldLabel}>Buyer State</Text>
            <Pressable style={styles.pickerBtn} onPress={() => setStatePickerTarget('buyer')}>
              <Text style={styles.pickerBtnText}>
                {buyerState ? `${buyerState} (${buyerStateCode})` : 'Select State'}
              </Text>
            </Pressable>
          </View>
          {isGst ? (
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Place of Supply</Text>
              <Pressable style={styles.pickerBtn} onPress={() => setStatePickerTarget('pos')}>
                <Text style={styles.pickerBtnText}>
                  {placeOfSupplyState
                    ? `${placeOfSupplyState} (${placeOfSupplyCode})`
                    : 'Select State'}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {isGst ? (
          <View style={styles.posSummaryRow}>
            <Badge
              label={
                calculation.supplyTaxType === 'INTRA_STATE'
                  ? 'Intra-State: CGST + SGST'
                  : 'Inter-State: IGST'
              }
              tone="green"
            />
          </View>
        ) : null}

        {isGst ? (
          <InputField
            label="Buyer GSTIN (Optional for unregistered)"
            autoCapitalize="characters"
            maxLength={15}
            value={buyerGstin}
            onChangeText={(v) => setBuyerGstin(v.toUpperCase())}
            placeholder="15-character GSTIN"
          />
        ) : null}

        <View style={styles.row2}>
          <View style={styles.col}>
            <InputField
              label="Phone"
              keyboardType="phone-pad"
              value={buyerPhone}
              onChangeText={setBuyerPhone}
              placeholder="Phone"
            />
          </View>
          <View style={styles.col}>
            <InputField
              label="Issue Date (YYYY-MM-DD)"
              value={issueDate}
              onChangeText={setIssueDate}
              placeholder="YYYY-MM-DD"
            />
          </View>
        </View>
        <View style={styles.posSummaryRow}>
          <Badge
            label={(() => {
              try {
                return `FY ${getFinancialYear(issueDate, settings?.financialYearStartMonth ?? 4)} · Now ${formatLiveDateTime()}`;
              } catch {
                return 'Invalid Date Format (Use YYYY-MM-DD)';
              }
            })()}
            tone="wheat"
          />
          <Pressable onPress={() => setIssueDate(todayIsoDate())}>
            <Text style={styles.toggleLink}>Set Today</Text>
          </Pressable>
        </View>
      </Card>

      <Card>
        <SectionTitle
          title="Line Items"
          subtitle={`${lines.length} item${lines.length === 1 ? '' : 's'}`}
          right={
            <View style={{ flexDirection: 'row', gap: Space.xs }}>
              <Button
                label="+ Catalogue"
                variant="outline"
                compact
                onPress={() => setProductPickerOpen(true)}
              />
              <Button
                label="+ Custom"
                variant="secondary"
                compact
                onPress={() => setLines((prev) => [...prev, createBlankLine()])}
              />
            </View>
          }
        />

        {lines.map((line, index) => {
          const calcLine = calculation.lines[index];
          return (
            <View key={line.id} style={styles.lineCard}>
              <View style={styles.lineHeader}>
                <Text style={styles.lineTitle}>Item #{index + 1}</Text>
                <View style={styles.lineActions}>
                  <Pressable onPress={() => moveLine(index, -1)} style={styles.miniAction}>
                    <Text style={styles.miniActionText}>↑</Text>
                  </Pressable>
                  <Pressable onPress={() => moveLine(index, 1)} style={styles.miniAction}>
                    <Text style={styles.miniActionText}>↓</Text>
                  </Pressable>
                  <Pressable onPress={() => removeLine(line.id)} style={styles.miniAction}>
                    <Text style={[styles.miniActionText, { color: Palette.error }]}>
                      Remove
                    </Text>
                  </Pressable>
                </View>
              </View>

              <InputField
                label="Description"
                required
                value={line.description}
                onChangeText={(v) => updateLine(line.id, { description: v })}
                placeholder="Item or service description"
              />

              <View style={styles.row2}>
                <View style={styles.col}>
                  <InputField
                    label="HSN / SAC"
                    value={line.hsnSac}
                    onChangeText={(v) => updateLine(line.id, { hsnSac: v })}
                    placeholder="HSN/SAC"
                  />
                </View>
                {isGst ? (
                  <View style={styles.col}>
                    <InputField
                      label="GST Rate (%)"
                      keyboardType="decimal-pad"
                      value={line.gstRateText}
                      onChangeText={(v) => updateLine(line.id, { gstRateText: v })}
                    />
                  </View>
                ) : null}
              </View>

              <View style={styles.row2}>
                <View style={styles.col}>
                  <InputField
                    label="Qty (Bags)"
                    keyboardType="decimal-pad"
                    value={line.quantityText}
                    onChangeText={(v) => updateLine(line.id, { quantityText: v })}
                    placeholder="e.g. 10 or 2.5"
                  />
                </View>
                <View style={styles.col}>
                  <InputField
                    label="Bag Size (in Kg)"
                    keyboardType="decimal-pad"
                    value={line.bagSizeText}
                    onChangeText={(v) => updateLine(line.id, { bagSizeText: v })}
                    placeholder="e.g. 1.5 or 50"
                  />
                </View>
              </View>

              <InputField
                label="Rate per Kg (₹/Kg)"
                keyboardType="decimal-pad"
                value={line.rateText}
                onChangeText={(v) => updateLine(line.id, { rateText: v })}
                placeholder="0.00"
              />

              {calcLine ? (
                <View style={styles.lineSummaryBar}>
                  <Text style={styles.lineSummaryText}>
                    {calcLine.quantity} Bags × {calcLine.bagSizeKg} Kg ={' '}
                    {calcLine.totalWeightKg} Kg · {isGst ? 'Taxable: ' : 'Amount: '}
                    {formatINR(calcLine.taxableValuePaise)}
                    {isGst && calcLine.totalTaxPaise > 0
                      ? ` · Tax: ${formatINR(calcLine.totalTaxPaise)}`
                      : ''}
                  </Text>
                  <Text style={styles.lineSummaryTotal}>
                    {formatINR(calcLine.lineTotalPaise)}
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>

      <Card>
        <SectionTitle
          title="Transport, Dispatch & Notes"
          right={
            <Button
              label={showMeta ? 'Hide Details' : 'Show Details'}
              variant="ghost"
              compact
              onPress={() => setShowMeta(!showMeta)}
            />
          }
        />
        <View style={styles.switchRow}>
          <Text style={styles.fieldLabel}>Round Off Total (nearest ₹1)</Text>
          <Switch
            value={roundOffEnabled}
            onValueChange={setRoundOffEnabled}
            trackColor={{ true: Palette.brandGreen, false: Palette.border }}
          />
        </View>

        {isGst ? (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Tax Payable on Reverse Charge</Text>
            <Switch
              value={reverseCharge}
              onValueChange={setReverseCharge}
              trackColor={{ true: Palette.brandGreen, false: Palette.border }}
            />
          </View>
        ) : null}

        {showMeta ? (
          <>
            <View style={styles.row2}>
              <View style={styles.col}>
                <InputField
                  label="Transport Mode"
                  value={dispatchedThrough}
                  onChangeText={setDispatchedThrough}
                  placeholder="e.g. Truck / Tempo / Self"
                />
              </View>
              <View style={styles.col}>
                <InputField
                  label="Vehicle Number"
                  autoCapitalize="characters"
                  value={buyerOrderNo}
                  onChangeText={setBuyerOrderNo}
                  placeholder="e.g. HR-35-AB-1234"
                />
              </View>
            </View>
            <View style={styles.row2}>
              <View style={styles.col}>
                <InputField
                  label="Delivery Note"
                  value={deliveryNote}
                  onChangeText={setDeliveryNote}
                />
              </View>
              <View style={styles.col}>
                <InputField
                  label="Payment Terms"
                  value={paymentTerms}
                  onChangeText={setPaymentTerms}
                />
              </View>
            </View>
            <View style={styles.row2}>
              <View style={styles.col}>
                <InputField
                  label="Dispatch Doc No."
                  value={dispatchDocNo}
                  onChangeText={setDispatchDocNo}
                />
              </View>
              <View style={styles.col}>
                <InputField
                  label="Destination"
                  value={destination}
                  onChangeText={setDestination}
                />
              </View>
            </View>
          </>
        ) : null}

        <InputField
          label="Invoice Notes (Optional)"
          multiline
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional remarks printed on invoice"
        />
      </Card>

      {/* Saved Buyer Picker Modal */}
      <Modal
        visible={buyerPickerOpen}
        animationType="slide"
        onRequestClose={() => setBuyerPickerOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select Saved Customer</Text>
            <Button
              label="Close"
              variant="outline"
              compact
              onPress={() => setBuyerPickerOpen(false)}
            />
          </View>
          <View style={styles.modalSearchWrap}>
            <TextInput
              value={buyerSearch}
              onChangeText={setBuyerSearch}
              placeholder="Search customer name or GSTIN"
              placeholderTextColor={Palette.textSecondary}
              style={styles.inlineInput}
            />
          </View>
          <FlatList
            data={filteredParties}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              <EmptyState
                title="No saved customers"
                message="Add customers in the Customers tab or enter details directly on the invoice."
              />
            }
            renderItem={({ item }) => (
              <Pressable onPress={() => selectSavedParty(item)} style={styles.pickerListRow}>
                <Text style={styles.pickerItemTitle}>{item.name}</Text>
                <Text style={styles.pickerItemSub}>
                  {item.billingAddress || 'No address'}
                  {item.gstin ? ` · ${item.gstin}` : ''}
                </Text>
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* Product Catalogue Picker Modal */}
      <Modal
        visible={productPickerOpen}
        animationType="slide"
        onRequestClose={() => setProductPickerOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add Product from Catalogue</Text>
            <Button
              label="Close"
              variant="outline"
              compact
              onPress={() => setProductPickerOpen(false)}
            />
          </View>
          <View style={styles.modalSearchWrap}>
            <TextInput
              value={productSearch}
              onChangeText={setProductSearch}
              placeholder="Search product or HSN/SAC"
              placeholderTextColor={Palette.textSecondary}
              style={styles.inlineInput}
            />
          </View>
          <FlatList
            data={filteredProducts}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              <EmptyState
                title="No products in catalogue"
                message="Add products in Home → Product Catalogue, or use + Custom."
              />
            }
            renderItem={({ item }) => (
              <Pressable onPress={() => addProductLine(item)} style={styles.pickerListRow}>
                <Text style={styles.pickerItemTitle}>{item.name}</Text>
                <Text style={styles.pickerItemSub}>
                  {formatINR(item.defaultRatePaise)} / Kg · {item.defaultBagSizeKg ?? 1} Kg/Bag
                  {item.hsnSac ? ` · HSN ${item.hsnSac}` : ''}
                  {isGst ? ` · ${item.defaultGstRate}% GST` : ''}
                </Text>
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>

      <StatePickerModal
        visible={statePickerTarget !== null}
        selectedCode={statePickerTarget === 'pos' ? placeOfSupplyCode : buyerStateCode}
        onSelect={(s) => {
          if (statePickerTarget === 'buyer') {
            setBuyerState(s.name);
            setBuyerStateCode(s.code);
            if (!placeOfSupplyCode) {
              setPlaceOfSupplyState(s.name);
              setPlaceOfSupplyCode(s.code);
            }
          } else {
            setPlaceOfSupplyState(s.name);
            setPlaceOfSupplyCode(s.code);
          }
        }}
        onClose={() => setStatePickerTarget(null)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  modeRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  modeBtn: {
    flex: 1,
    padding: Space.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.background,
    gap: 2,
  },
  modeBtnActive: {
    backgroundColor: Palette.brandGreenSoft,
    borderColor: Palette.brandGreen,
  },
  modeBtnTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  modeBtnTitleActive: {
    color: Palette.brandGreen,
  },
  modeBtnSub: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
  row2: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  col: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.textPrimary,
    marginBottom: 4,
  },
  pickerBtn: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surface,
    paddingHorizontal: Space.md,
    justifyContent: 'center',
  },
  pickerBtnText: {
    fontSize: FontSize.sm,
    color: Palette.textPrimary,
  },
  posSummaryRow: {
    marginTop: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  switchLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  lineCard: {
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    padding: Space.md,
    backgroundColor: Palette.background,
    gap: Space.sm,
  },
  lineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lineTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  lineActions: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  miniAction: {
    minHeight: 32,
    paddingHorizontal: Space.sm,
    justifyContent: 'center',
  },
  miniActionText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  discLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  toggleLink: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Palette.brandGreen,
  },
  inlineInput: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surface,
    paddingHorizontal: Space.md,
    fontSize: FontSize.body,
    color: Palette.textPrimary,
  },
  lineSummaryBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
  },
  lineSummaryText: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
  lineSummaryTotal: {
    fontSize: FontSize.body,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  stickyFooter: {
    gap: Space.sm,
  },
  stickyTotalsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stickyLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  stickySub: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
  stickyAmount: {
    fontSize: 20,
    fontWeight: '700',
    color: Palette.brandGreen,
  },
  footerBtns: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  modalSafe: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Space.lg,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  modalTitle: {
    fontSize: FontSize.section,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  modalSearchWrap: {
    padding: Space.md,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  pickerListRow: {
    padding: Space.lg,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    gap: 2,
  },
  pickerItemTitle: {
    fontSize: FontSize.body,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  pickerItemSub: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
});
