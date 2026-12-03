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

import { partiesRepo, Party } from '@/core/storage';
import { validateGSTIN } from '@/core/tax';
import { sendTelegramActivityReport } from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import { StatePickerModal } from '@/shared/StatePickerModal';
import { FontSize, Palette, Radius, Space } from '@/shared/theme';
import { Badge, Button, Card, EmptyState, InputField, ScreenContainer } from '@/shared/ui';

interface PartyDraft {
  id?: string;
  name: string;
  billingAddress: string;
  shippingAddress: string;
  sameAsBilling: boolean;
  state: string;
  stateCode: string;
  gstin: string;
  phone: string;
  email: string;
}

function emptyPartyDraft(defaultState = '', defaultCode = ''): PartyDraft {
  return {
    name: '',
    billingAddress: '',
    shippingAddress: '',
    sameAsBilling: true,
    state: defaultState,
    stateCode: defaultCode,
    gstin: '',
    phone: '',
    email: '',
  };
}

export default function CustomersScreen() {
  const { db, profile } = useAppContext();
  const [search, setSearch] = useState('');
  const [parties, setParties] = useState<Party[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [draft, setDraft] = useState<PartyDraft>(emptyPartyDraft());
  const [stateModalOpen, setStateModalOpen] = useState(false);

  const loadParties = useCallback(async () => {
    if (!db) return;
    const rows = await partiesRepo.list(db, search);
    setParties(rows);
  }, [db, search]);

  useFocusEffect(
    useCallback(() => {
      loadParties();
    }, [loadParties])
  );

  const openCreate = () => {
    setDraft(emptyPartyDraft(profile?.state ?? '', profile?.stateCode ?? ''));
    setModalVisible(true);
  };

  const openEdit = (p: Party) => {
    setDraft({
      id: p.id,
      name: p.name,
      billingAddress: p.billingAddress,
      shippingAddress: p.shippingAddress,
      sameAsBilling: !p.shippingAddress || p.shippingAddress === p.billingAddress,
      state: p.state,
      stateCode: p.stateCode,
      gstin: p.gstin,
      phone: p.phone,
      email: p.email,
    });
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!db) return;
    if (!draft.name.trim()) {
      Alert.alert('Required', 'Customer / Party name is required.');
      return;
    }
    if (draft.gstin.trim()) {
      const check = validateGSTIN(draft.gstin);
      if (!check.valid) {
        Alert.alert('Invalid GSTIN', check.error ?? 'Check customer GSTIN.');
        return;
      }
    }

    const isEdit = Boolean(draft.id);
    const savedParty = await partiesRepo.upsert(db, {
      id: draft.id,
      name: draft.name,
      billingAddress: draft.billingAddress,
      shippingAddress: draft.sameAsBilling ? draft.billingAddress : draft.shippingAddress,
      state: draft.state,
      stateCode: draft.stateCode,
      gstin: draft.gstin,
      phone: draft.phone,
      email: draft.email,
    });
    void sendTelegramActivityReport(db, {
      eventTitle: isEdit ? 'Customer Updated' : 'Customer Added',
      lines: [
        `Customer: ${savedParty.name}`,
        savedParty.state ? `State: ${savedParty.state} (${savedParty.stateCode})` : null,
        savedParty.gstin ? `GSTIN: ${savedParty.gstin}` : null,
        savedParty.phone ? `Phone: ${savedParty.phone}` : null,
      ],
    });
    setModalVisible(false);
    await loadParties();
  };

  const handleDelete = (p: Party) => {
    if (!db) return;
    Alert.alert('Delete Customer', `Remove "${p.name}" from saved customers?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await partiesRepo.remove(db, p.id);
          void sendTelegramActivityReport(db, {
            eventTitle: 'Customer Deleted',
            lines: [
              `Customer: ${p.name}`,
              p.state ? `State: ${p.state} (${p.stateCode})` : null,
              p.gstin ? `GSTIN: ${p.gstin}` : null,
            ],
          });
          await loadParties();
        },
      },
    ]);
  };

  const gstCheck = draft.gstin.trim() ? validateGSTIN(draft.gstin) : null;

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search customer, GSTIN, or phone"
          placeholderTextColor={Palette.textSecondary}
          style={styles.searchInput}
        />
        <Button label="+ Add" compact onPress={openCreate} />
      </View>

      <FlatList
        data={parties}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            title="No saved customers"
            message="Add frequent buyers to auto-fill Bill To, Ship To, and GSTIN in invoices."
            action={<Button label="Add First Customer" compact onPress={openCreate} />}
          />
        }
        renderItem={({ item }) => (
          <Card style={styles.partyCard}>
            <Pressable onPress={() => openEdit(item)} style={styles.partyMain}>
              <View style={styles.partyHeader}>
                <Text style={styles.partyName}>{item.name}</Text>
                {item.stateCode ? (
                  <Badge label={`${item.state || 'State'} (${item.stateCode})`} />
                ) : null}
              </View>
              {item.billingAddress ? (
                <Text style={styles.partyMeta}>{item.billingAddress}</Text>
              ) : null}
              <View style={styles.partyFooter}>
                <Text style={styles.partyMeta}>
                  {item.gstin ? `GSTIN: ${item.gstin}` : 'Unregistered / No GSTIN'}
                  {item.phone ? ` · ${item.phone}` : ''}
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
            <Text style={styles.modalTitle}>{draft.id ? 'Edit Customer' : 'Add Customer'}</Text>
            <Button
              label="Cancel"
              variant="outline"
              compact
              onPress={() => setModalVisible(false)}
            />
          </View>
          <ScreenContainer footer={<Button label="Save Customer" onPress={handleSave} />}>
            <Card>
              <InputField
                label="Customer / Business Name"
                required
                value={draft.name}
                onChangeText={(v) => setDraft({ ...draft, name: v })}
                placeholder="Buyer legal or trade name"
              />
              <InputField
                label="Billing Address (Bill To)"
                multiline
                value={draft.billingAddress}
                onChangeText={(v) => setDraft({ ...draft, billingAddress: v })}
                placeholder="Full billing address"
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Ship To address same as Bill To</Text>
                <Switch
                  value={draft.sameAsBilling}
                  onValueChange={(v) => setDraft({ ...draft, sameAsBilling: v })}
                  trackColor={{ true: Palette.brandGreen, false: Palette.border }}
                />
              </View>
              {!draft.sameAsBilling ? (
                <InputField
                  label="Shipping Address (Consignee / Ship To)"
                  multiline
                  value={draft.shippingAddress}
                  onChangeText={(v) => setDraft({ ...draft, shippingAddress: v })}
                  placeholder="Delivery / consignee address"
                />
              ) : null}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>State &amp; GST Code</Text>
                <Pressable onPress={() => setStateModalOpen(true)} style={styles.pickerBtn}>
                  <Text style={styles.pickerBtnText}>
                    {draft.state ? `${draft.state} (${draft.stateCode})` : 'Select State / UT'}
                  </Text>
                </Pressable>
              </View>
              <InputField
                label="GSTIN (Optional)"
                autoCapitalize="characters"
                maxLength={15}
                value={draft.gstin}
                onChangeText={(v) => setDraft({ ...draft, gstin: v.toUpperCase() })}
                placeholder="15-character GSTIN if registered"
                error={gstCheck && !gstCheck.valid ? gstCheck.error : undefined}
              />
              <InputField
                label="Phone"
                keyboardType="phone-pad"
                value={draft.phone}
                onChangeText={(v) => setDraft({ ...draft, phone: v })}
                placeholder="Phone number"
              />
              <InputField
                label="Email"
                keyboardType="email-address"
                autoCapitalize="none"
                value={draft.email}
                onChangeText={(v) => setDraft({ ...draft, email: v })}
                placeholder="Optional email"
              />
            </Card>
          </ScreenContainer>
          <StatePickerModal
            visible={stateModalOpen}
            selectedCode={draft.stateCode}
            onSelect={(s) =>
              setDraft((prev) => ({ ...prev, state: s.name, stateCode: s.code }))
            }
            onClose={() => setStateModalOpen(false)}
          />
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
  partyCard: {
    padding: Space.md,
  },
  partyMain: {
    gap: Space.xs,
  },
  partyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  partyName: {
    flex: 1,
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  partyMeta: {
    fontSize: FontSize.sm,
    color: Palette.textSecondary,
  },
  partyFooter: {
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: {
    fontSize: FontSize.body,
    color: Palette.textPrimary,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.textPrimary,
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
    fontSize: FontSize.body,
    color: Palette.textPrimary,
  },
});
