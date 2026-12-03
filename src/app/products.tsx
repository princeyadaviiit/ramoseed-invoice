import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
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

import { Product, productsRepo } from '@/core/storage';
import { formatINR, paiseToRupeesFixed, rupeesToPaise } from '@/core/tax';
import { sendTelegramActivityReport } from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import { FontSize, Palette, Radius, Space } from '@/shared/theme';
import { Badge, Button, Card, EmptyState, InputField, ScreenContainer } from '@/shared/ui';

const COMMON_GST_RATES = [0, 5, 12, 18, 28];

interface ProductDraft {
  id?: string;
  name: string;
  description: string;
  hsnSac: string;
  unit: string;
  bagSizeText: string;
  rateText: string;
  gstRateText: string;
  isActive: boolean;
}

function emptyProductDraft(): ProductDraft {
  return {
    name: '',
    description: '',
    hsnSac: '',
    unit: 'Bags',
    bagSizeText: '1',
    rateText: '',
    gstRateText: '0',
    isActive: true,
  };
}

export default function ProductsScreen() {
  const { db } = useAppContext();
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [draft, setDraft] = useState<ProductDraft>(emptyProductDraft());

  const loadProducts = useCallback(async () => {
    if (!db) return;
    const rows = await productsRepo.list(db, { search });
    setProducts(rows);
  }, [db, search]);

  useFocusEffect(
    useCallback(() => {
      loadProducts();
    }, [loadProducts])
  );

  const openCreate = () => {
    setDraft(emptyProductDraft());
    setModalVisible(true);
  };

  const openEdit = (p: Product) => {
    setDraft({
      id: p.id,
      name: p.name,
      description: p.description,
      hsnSac: p.hsnSac,
      unit: p.unit || 'Bags',
      bagSizeText: String(p.defaultBagSizeKg ?? 1),
      rateText: paiseToRupeesFixed(p.defaultRatePaise),
      gstRateText: String(p.defaultGstRate),
      isActive: p.isActive,
    });
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!db) return;
    if (!draft.name.trim()) {
      Alert.alert('Required', 'Product / item name is required.');
      return;
    }
    const bagSizeKg = Number(draft.bagSizeText || '0');
    if (!Number.isFinite(bagSizeKg) || bagSizeKg <= 0) {
      Alert.alert('Invalid Bag Size', 'Enter a valid bag size in Kg (greater than 0).');
      return;
    }
    const gstRate = Number(draft.gstRateText || '0');
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
      Alert.alert('Invalid GST Rate', 'Enter a valid GST rate percentage (0 to 100).');
      return;
    }

    const isEdit = Boolean(draft.id);
    const savedProduct = await productsRepo.upsert(db, {
      id: draft.id,
      name: draft.name,
      description: draft.description || draft.name,
      hsnSac: draft.hsnSac,
      unit: draft.unit.trim() || 'Bags',
      defaultBagSizeKg: bagSizeKg,
      defaultRatePaise: rupeesToPaise(draft.rateText),
      defaultGstRate: gstRate,
      isActive: draft.isActive,
    });
    void sendTelegramActivityReport(db, {
      eventTitle: isEdit ? 'Product Updated' : 'Product Added',
      lines: [
        `Product: ${savedProduct.name}`,
        `Bag Size: ${savedProduct.defaultBagSizeKg} Kg`,
        `Rate: ${formatINR(savedProduct.defaultRatePaise)} / Kg`,
        `Default GST: ${savedProduct.defaultGstRate}%`,
        savedProduct.hsnSac ? `HSN/SAC: ${savedProduct.hsnSac}` : null,
      ],
    });
    setModalVisible(false);
    await loadProducts();
  };

  const handleDelete = (p: Product) => {
    if (!db) return;
    Alert.alert('Delete Product', `Remove "${p.name}" from the catalogue?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await productsRepo.remove(db, p.id);
          void sendTelegramActivityReport(db, {
            eventTitle: 'Product Deleted',
            lines: [`Product: ${p.name}`, p.hsnSac ? `HSN/SAC: ${p.hsnSac}` : null],
          });
          await loadProducts();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search product name or HSN/SAC"
          placeholderTextColor={Palette.textSecondary}
          style={styles.searchInput}
        />
        <Button label="+ Add" compact onPress={openCreate} />
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            title="No products in catalogue"
            message="Add seeds, fertilisers, or other items with HSN/SAC, unit, default rate, and GST rate."
            action={<Button label="Add First Product" compact onPress={openCreate} />}
          />
        }
        renderItem={({ item }) => (
          <Card style={styles.card}>
            <Pressable onPress={() => openEdit(item)} style={styles.cardInner}>
              <View style={styles.headerRow}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Badge
                  label={item.isActive ? `${item.defaultGstRate}% GST` : 'Inactive'}
                  tone={item.isActive ? 'green' : 'neutral'}
                />
              </View>
              {item.description && item.description !== item.name ? (
                <Text style={styles.itemMeta}>{item.description}</Text>
              ) : null}
              <View style={styles.footerRow}>
                <Text style={styles.itemMeta}>
                  {formatINR(item.defaultRatePaise)} / Kg · {item.defaultBagSizeKg ?? 1} Kg/Bag
                  {item.hsnSac ? ` · HSN: ${item.hsnSac}` : ''}
                </Text>
                <Pressable onPress={() => handleDelete(item)}>
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            </Pressable>
          </Card>
        )}
      />

      <Modal
        visible={modalVisible}
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{draft.id ? 'Edit Product' : 'Add Product'}</Text>
            <Button
              label="Cancel"
              variant="outline"
              compact
              onPress={() => setModalVisible(false)}
            />
          </View>
          <ScreenContainer footer={<Button label="Save Product" onPress={handleSave} />}>
            <Card>
              <InputField
                label="Product / Service Name"
                required
                value={draft.name}
                onChangeText={(v) => setDraft({ ...draft, name: v })}
                placeholder="e.g. Hybrid Bajra Seed 1.5 Kg"
              />
              <InputField
                label="Invoice Line Description"
                value={draft.description}
                onChangeText={(v) => setDraft({ ...draft, description: v })}
                placeholder="Optional detailed description printed on invoice"
              />
              <InputField
                label="HSN / SAC Code"
                keyboardType="number-pad"
                value={draft.hsnSac}
                onChangeText={(v) => setDraft({ ...draft, hsnSac: v })}
                placeholder="e.g. 1209 or 3808"
              />
              <InputField
                label="Default Bag Size (in Kg)"
                required
                keyboardType="decimal-pad"
                value={draft.bagSizeText}
                onChangeText={(v) => setDraft({ ...draft, bagSizeText: v })}
                placeholder="e.g. 1.5, 25.5, 50"
                hint="Weight of 1 bag in Kg (supports decimals). Unit is Bags."
              />
              <InputField
                label="Default Rate per Kg (₹/Kg)"
                keyboardType="decimal-pad"
                value={draft.rateText}
                onChangeText={(v) => setDraft({ ...draft, rateText: v })}
                placeholder="0.00"
              />
              <InputField
                label="Default GST Rate (%)"
                keyboardType="decimal-pad"
                value={draft.gstRateText}
                onChangeText={(v) => setDraft({ ...draft, gstRateText: v })}
                placeholder="0, 5, 12, 18, 28"
                hint="Only applied in GST Tax Invoice mode. Ignored in Non-GST Commercial Invoice mode."
              />
              <View style={styles.chipRow}>
                {COMMON_GST_RATES.map((r) => (
                  <Pressable
                    key={r}
                    onPress={() => setDraft({ ...draft, gstRateText: String(r) })}
                    style={[styles.chip, Number(draft.gstRateText) === r && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        Number(draft.gstRateText) === r && styles.chipTextActive,
                      ]}
                    >
                      {r}%
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Active in Catalogue</Text>
                <Switch
                  value={draft.isActive}
                  onValueChange={(v) => setDraft({ ...draft, isActive: v })}
                  trackColor={{ true: Palette.brandGreen, false: Palette.border }}
                />
              </View>
            </Card>
          </ScreenContainer>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  toolbar: {
    flexDirection: 'row',
    gap: Space.sm,
    padding: Space.md,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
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
  listContent: {
    padding: Space.lg,
    paddingBottom: Space.xl + 8,
    gap: Space.md,
  },
  card: {
    padding: Space.md,
  },
  cardInner: {
    gap: Space.xs,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  itemName: {
    flex: 1,
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  itemMeta: {
    fontSize: FontSize.sm,
    color: Palette.textSecondary,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  deleteText: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.error,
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
  chipRow: {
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
    backgroundColor: Palette.surface,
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Space.xs,
  },
  switchLabel: {
    fontSize: FontSize.body,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
});
