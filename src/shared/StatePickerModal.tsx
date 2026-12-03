import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { INDIA_STATES, IndiaState } from '@/core/tax';

import { FontSize, Palette, Radius, Space } from './theme';
import { Button } from './ui';

export function StatePickerModal({
  visible,
  selectedCode,
  onSelect,
  onClose,
  title = 'Select State / UT',
}: {
  visible: boolean;
  selectedCode?: string;
  onSelect: (state: IndiaState) => void;
  onClose: () => void;
  title?: string;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INDIA_STATES;
    return INDIA_STATES.filter((s) => s.name.toLowerCase().includes(q) || s.code.includes(q));
  }, [query]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Button label="Close" variant="outline" compact onPress={onClose} />
        </View>
        <View style={styles.searchWrap}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search state name or code (e.g. Haryana, 06)"
            placeholderTextColor={Palette.textSecondary}
            style={styles.searchInput}
          />
        </View>
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.code}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const active = item.code === selectedCode;
            return (
              <Pressable
                onPress={() => {
                  onSelect(item);
                  setQuery('');
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.row,
                  active && styles.rowActive,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Text style={styles.rowCode}>{item.code}</Text>
                <Text style={styles.rowName}>{item.name}</Text>
                {active ? <Text style={styles.selectedTag}>Selected</Text> : null}
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Space.lg,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  title: {
    fontSize: FontSize.section,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  searchWrap: {
    padding: Space.md,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  searchInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.md,
    fontSize: FontSize.body,
    color: Palette.textPrimary,
    backgroundColor: Palette.background,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    backgroundColor: Palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  rowActive: {
    backgroundColor: Palette.brandGreenSoft,
  },
  rowCode: {
    width: 32,
    fontWeight: '700',
    fontSize: FontSize.body,
    color: Palette.brandGreen,
  },
  rowName: {
    flex: 1,
    fontSize: FontSize.body,
    color: Palette.textPrimary,
  },
  selectedTag: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Palette.brandGreen,
  },
});
