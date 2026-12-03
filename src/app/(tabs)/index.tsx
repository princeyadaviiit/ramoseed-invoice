import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InvoiceRecord, invoicesRepo } from '@/core/storage';
import { formatINR, getFinancialYear } from '@/core/tax';
import { useAppContext } from '@/shared/AppProvider';
import {
  formatDisplayDate,
  formatInvoiceDisplayNumber,
  formatLiveDateTime,
  getFinancialYearRangeLabel,
} from '@/shared/format';
import { FontSize, Palette, Radius, Space } from '@/shared/theme';
import { Badge, Banner, Button, Card, EmptyState, SectionTitle } from '@/shared/ui';

export default function HomeScreen() {
  const router = useRouter();
  const { db, profile, settings, refreshAppData } = useAppContext();
  const [recentInvoices, setRecentInvoices] = useState<InvoiceRecord[]>([]);
  const [fyIssuedCount, setFyIssuedCount] = useState(0);
  const [fyTotalPaise, setFyTotalPaise] = useState(0);
  const [now, setNow] = useState<Date>(() => new Date());

  const startMonth = settings?.financialYearStartMonth ?? 4;
  const currentFy = getFinancialYear(now, startMonth);
  const fyRangeLabel = getFinancialYearRangeLabel(currentFy, startMonth);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const loadDashboard = useCallback(async () => {
    const currentNow = new Date();
    setNow(currentNow);
    if (!db) return;
    await refreshAppData();
    const activeFy = getFinancialYear(currentNow, startMonth);
    const all = await invoicesRepo.list(db);
    setRecentInvoices(all.slice(0, 6));
    const fyIssued = all.filter(
      (inv) => inv.status === 'ISSUED' && inv.financialYear === activeFy
    );
    setFyIssuedCount(fyIssued.length);
    setFyTotalPaise(fyIssued.reduce((sum, inv) => sum + inv.grandTotalPaise, 0));
  }, [db, startMonth, refreshAppData]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard])
  );

  const profileReady = Boolean(profile?.legalName.trim() && profile?.profileConfirmedByOwner);
  const gstReady = Boolean(
    profile?.isGstRegistered && profile?.gstConfirmedByOwner && profile?.gstin.trim()
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.topHeader}>
        <View style={styles.brandRow}>
          <Image
            source={
              profile?.logoUri
                ? { uri: profile.logoUri }
                : require('../../../assets/images/ramo_logo.png')
            }
            style={styles.logo}
            resizeMode="contain"
          />
          <View style={styles.brandTextWrap}>
            <Text style={styles.businessName} numberOfLines={1}>
              {profile?.legalName?.trim() || profile?.tradeName || 'Ramo Invoice Manager'}
            </Text>
            <Text style={styles.metaText}>
              FY {currentFy} ({fyRangeLabel})
            </Text>
            <Text style={styles.clockText}>{formatLiveDateTime(now)} · Local Offline</Text>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {!profileReady ? (
          <Banner
            tone="warning"
            title="Business profile setup required"
            message="Confirm your supplier legal name, address, state code, and bank details before issuing invoices."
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

        <Card style={styles.actionCard}>
          <SectionTitle
            title="New Invoice"
            subtitle="Choose GST Tax Invoice or Non-GST Commercial Invoice"
          />
          <View style={styles.createBtnRow}>
            <Button
              label="GST Tax Invoice"
              variant="primary"
              style={styles.halfBtn}
              onPress={() =>
                router.push({
                  pathname: '/invoice/new',
                  params: { mode: 'GST_TAX_INVOICE' },
                })
              }
            />
            <Button
              label="Non-GST Commercial"
              variant="outline"
              style={styles.halfBtn}
              onPress={() =>
                router.push({
                  pathname: '/invoice/new',
                  params: { mode: 'NON_GST_COMMERCIAL' },
                })
              }
            />
          </View>
          {!gstReady ? (
            <Text style={styles.helperHint}>
              GST Tax Invoice requires GST registration &amp; owner confirmation in Business
              Setup.
            </Text>
          ) : null}
        </Card>

        <View style={styles.statsRow}>
          <Card style={styles.statBox}>
            <Text style={styles.statLabel}>Issued (FY {currentFy})</Text>
            <Text style={styles.statValue}>{fyIssuedCount}</Text>
          </Card>
          <Card style={styles.statBox}>
            <Text style={styles.statLabel}>Billed Total</Text>
            <Text style={styles.statValue}>{formatINR(fyTotalPaise)}</Text>
          </Card>
        </View>

        <View style={styles.quickLinksRow}>
          <Pressable style={styles.quickLinkBtn} onPress={() => router.push('/products')}>
            <Text style={styles.quickLinkText}>Product Catalogue</Text>
          </Pressable>
          <Pressable style={styles.quickLinkBtn} onPress={() => router.push('/business-setup')}>
            <Text style={styles.quickLinkText}>Business Profile</Text>
          </Pressable>
        </View>

        <Card style={styles.recentCard}>
          <SectionTitle
            title="Recent Invoices"
            right={
              <Pressable onPress={() => router.push('/(tabs)/invoices')}>
                <Text style={styles.viewAllText}>View All</Text>
              </Pressable>
            }
          />
          {recentInvoices.length === 0 ? (
            <EmptyState
              title="No invoices yet"
              message="Create a GST Tax Invoice or Non-GST Commercial Invoice to get started."
            />
          ) : (
            <View style={styles.listWrap}>
              {recentInvoices.map((inv) => {
                const isDraft = inv.status === 'DRAFT';
                return (
                  <Pressable
                    key={inv.id}
                    style={({ pressed }) => [
                      styles.invoiceRow,
                      pressed && { backgroundColor: Palette.surfaceMuted },
                    ]}
                    onPress={() =>
                      isDraft
                        ? router.push({
                            pathname: '/invoice/new',
                            params: { draftId: inv.id },
                          })
                        : router.push({
                            pathname: '/invoice/[id]',
                            params: { id: inv.id },
                          })
                    }
                  >
                    <View style={styles.invoiceRowLeft}>
                      <Text style={styles.invoiceNumber}>
                        {formatInvoiceDisplayNumber(inv)}
                      </Text>
                      <Text style={styles.invoiceBuyer} numberOfLines={1}>
                        {inv.buyerSnapshot.name || 'No buyer selected'} ·{' '}
                        {formatDisplayDate(inv.issueDate)}
                      </Text>
                    </View>
                    <View style={styles.invoiceRowRight}>
                      <Text style={styles.invoiceTotal}>{formatINR(inv.grandTotalPaise)}</Text>
                      <View style={styles.badgeRow}>
                        <Badge
                          label={inv.mode === 'GST_TAX_INVOICE' ? 'GST' : 'Non-GST'}
                          tone={inv.mode === 'GST_TAX_INVOICE' ? 'green' : 'neutral'}
                        />
                        <Badge
                          label={inv.status}
                          tone={
                            inv.status === 'ISSUED'
                              ? 'green'
                              : inv.status === 'CANCELLED'
                                ? 'error'
                                : 'wheat'
                          }
                        />
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  topHeader: {
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  brandRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  logo: {
    width: 64,
    height: 40,
    backgroundColor: Palette.white,
  },
  brandTextWrap: {
    flex: 1,
  },
  businessName: {
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  metaText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Palette.brandGreen,
    marginTop: 2,
  },
  clockText: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  flex: {
    flex: 1,
  },
  body: {
    padding: Space.lg,
    paddingBottom: Space.xl,
    gap: Space.md,
  },
  actionCard: {
    gap: Space.sm,
  },
  createBtnRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  halfBtn: {
    flex: 1,
  },
  helperHint: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
  statsRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  statBox: {
    flex: 1,
    paddingVertical: Space.md,
    gap: 2,
  },
  statLabel: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
  statValue: {
    fontSize: FontSize.section,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  quickLinksRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  quickLinkBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLinkText: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  recentCard: {
    gap: Space.sm,
  },
  viewAllText: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.brandGreen,
  },
  listWrap: {
    gap: 0,
  },
  invoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Space.md,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    gap: Space.sm,
  },
  invoiceRowLeft: {
    flex: 1,
    gap: 2,
  },
  invoiceNumber: {
    fontSize: FontSize.body,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  invoiceBuyer: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
  invoiceRowRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  invoiceTotal: {
    fontSize: FontSize.body,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 4,
  },
});
