import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { InvoiceRecord, invoicesRepo, InvoiceStatus } from '@/core/storage';
import { formatINR, getFinancialYear, InvoiceMode } from '@/core/tax';
import { sendTelegramActivityReport } from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import { formatDisplayDate, formatInvoiceDisplayNumber, formatTimeOnly } from '@/shared/format';
import { FontSize, Palette, Radius, Space } from '@/shared/theme';
import { Badge, Button, Card, EmptyState } from '@/shared/ui';

const STATUS_FILTERS: (InvoiceStatus | 'ALL')[] = ['ALL', 'ISSUED', 'DRAFT', 'CANCELLED'];
const MODE_FILTERS: { label: string; value: InvoiceMode | 'ALL' }[] = [
  { label: 'All Modes', value: 'ALL' },
  { label: 'GST', value: 'GST_TAX_INVOICE' },
  { label: 'Non-GST', value: 'NON_GST_COMMERCIAL' },
];

export default function InvoicesHistoryScreen() {
  const router = useRouter();
  const { db, settings } = useAppContext();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'ALL'>('ALL');
  const [modeFilter, setModeFilter] = useState<InvoiceMode | 'ALL'>('ALL');
  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);

  const currentFy = getFinancialYear(new Date(), settings?.financialYearStartMonth ?? 4);

  const loadInvoices = useCallback(async () => {
    if (!db) return;
    const list = await invoicesRepo.list(db, {
      search,
      status: statusFilter,
      mode: modeFilter,
    });
    setInvoices(list);
  }, [db, search, statusFilter, modeFilter]);

  useFocusEffect(
    useCallback(() => {
      loadInvoices();
    }, [loadInvoices])
  );

  const availableFys = useMemo(() => {
    const set = new Set<string>([currentFy]);
    for (const inv of invoices) {
      if (inv.financialYear) set.add(inv.financialYear);
    }
    return ['ALL', ...Array.from(set).sort().reverse()];
  }, [invoices, currentFy]);

  const visibleInvoices = useMemo(() => {
    if (fyFilter === 'ALL') return invoices;
    return invoices.filter((inv) => inv.financialYear === fyFilter);
  }, [invoices, fyFilter]);

  const handleDeleteDraft = (inv: InvoiceRecord) => {
    if (!db || inv.status !== 'DRAFT') return;
    Alert.alert('Delete Draft', 'Delete this unpublished invoice draft?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await invoicesRepo.deleteDraft(db, inv.id);
          void sendTelegramActivityReport(db, {
            eventTitle: 'Invoice Draft Deleted',
            lines: [
              `Mode: ${inv.mode === 'GST_TAX_INVOICE' ? 'GST Tax Invoice' : 'Non-GST Commercial'}`,
              `Buyer: ${inv.buyerSnapshot.name || 'No buyer selected'}`,
              `Date: ${formatDisplayDate(inv.issueDate)}`,
              `Total: ${formatINR(inv.grandTotalPaise)}`,
            ],
          });
          await loadInvoices();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.filterHeader}>
        <View style={styles.searchRow}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search invoice no. or buyer name"
            placeholderTextColor={Palette.textSecondary}
            style={styles.searchInput}
          />
          <Button label="+ New" compact onPress={() => router.push('/invoice/new')} />
        </View>

        <View style={styles.chipsRow}>
          {STATUS_FILTERS.map((st) => (
            <Pressable
              key={st}
              onPress={() => setStatusFilter(st)}
              style={[styles.chip, statusFilter === st && styles.chipActive]}
            >
              <Text style={[styles.chipText, statusFilter === st && styles.chipTextActive]}>
                {st}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.chipsRow}>
          {MODE_FILTERS.map((mf) => (
            <Pressable
              key={mf.value}
              onPress={() => setModeFilter(mf.value)}
              style={[styles.chip, modeFilter === mf.value && styles.chipActive]}
            >
              <Text style={[styles.chipText, modeFilter === mf.value && styles.chipTextActive]}>
                {mf.label}
              </Text>
            </Pressable>
          ))}
          {availableFys.map((fy) => (
            <Pressable
              key={fy}
              onPress={() => setFyFilter(fy)}
              style={[styles.chip, fyFilter === fy && styles.chipActive]}
            >
              <Text style={[styles.chipText, fyFilter === fy && styles.chipTextActive]}>
                {fy === 'ALL' ? 'All FY' : `FY ${fy}`}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <FlatList
        data={visibleInvoices}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            title="No matching invoices"
            message="Create a GST Tax Invoice or Non-GST Commercial Invoice, or adjust your filters."
          />
        }
        renderItem={({ item }) => {
          const isDraft = item.status === 'DRAFT';
          const timeStr = formatTimeOnly(item.issuedAt ?? item.createdAt);
          return (
            <Card style={styles.rowCard}>
              <Pressable
                onPress={() =>
                  isDraft
                    ? router.push({
                        pathname: '/invoice/new',
                        params: { draftId: item.id },
                      })
                    : router.push({
                        pathname: '/invoice/[id]',
                        params: { id: item.id },
                      })
                }
                style={styles.rowInner}
              >
                <View style={styles.rowTop}>
                  <Text style={styles.invNo}>{formatInvoiceDisplayNumber(item)}</Text>
                  <Text style={styles.total}>{formatINR(item.grandTotalPaise)}</Text>
                </View>
                <Text style={styles.buyerName}>
                  {item.buyerSnapshot.name || 'No buyer selected'} ·{' '}
                  {formatDisplayDate(item.issueDate)}
                  {timeStr ? ` (${timeStr})` : ''} · FY {item.financialYear}
                </Text>
                <View style={styles.rowBottom}>
                  <View style={styles.badges}>
                    <Badge
                      label={item.mode === 'GST_TAX_INVOICE' ? 'GST' : 'Non-GST'}
                      tone={item.mode === 'GST_TAX_INVOICE' ? 'green' : 'neutral'}
                    />
                    <Badge
                      label={item.status}
                      tone={
                        item.status === 'ISSUED'
                          ? 'green'
                          : item.status === 'CANCELLED'
                            ? 'error'
                            : 'wheat'
                      }
                    />
                    {item.status === 'ISSUED' && !item.pdfUri ? (
                      <Badge label="PDF Missing" tone="error" />
                    ) : null}
                  </View>
                  {isDraft ? (
                    <Pressable onPress={() => handleDeleteDraft(item)}>
                      <Text style={styles.deleteText}>Delete Draft</Text>
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            </Card>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  filterHeader: {
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    padding: Space.md,
    gap: Space.sm,
  },
  searchRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.md,
    fontSize: FontSize.body,
    color: Palette.textPrimary,
    backgroundColor: Palette.background,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.xs,
  },
  chip: {
    paddingHorizontal: Space.md,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.background,
  },
  chipActive: {
    backgroundColor: Palette.brandGreenSoft,
    borderColor: Palette.brandGreen,
  },
  chipText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  chipTextActive: {
    color: Palette.brandGreen,
  },
  listContent: {
    padding: Space.lg,
    paddingBottom: Space.xl + 8,
    gap: Space.md,
  },
  rowCard: {
    padding: Space.md,
  },
  rowInner: {
    gap: Space.xs,
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  invNo: {
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  total: {
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.brandGreen,
  },
  buyerName: {
    fontSize: FontSize.sm,
    color: Palette.textSecondary,
  },
  rowBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  badges: {
    flexDirection: 'row',
    gap: Space.xs,
  },
  deleteText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Palette.error,
  },
});
