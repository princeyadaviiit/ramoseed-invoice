import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { maskTokenForDisplay, secretStore } from '@/core/security';
import {
  AppSettings,
  appSettingsRepo,
  invoicesRepo,
  ReusableInvoiceNumber,
} from '@/core/storage';
import { getFinancialYear, nextInvoiceNumber, sanitizePrefix } from '@/core/tax';
import { exportFullBackupZip, pickAndRestoreBackupZip } from '@/features/settings';
import { sendTelegramActivityReport, testTelegramConnection } from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import {
  formatLiveDateTime,
  formatTimestampDisplay,
  getFinancialYearRangeLabel,
} from '@/shared/format';
import { FontSize, Palette, Radius, Space } from '@/shared/theme';
import { Banner, Button, Card, InputField, ScreenContainer, SectionTitle } from '@/shared/ui';

export default function SettingsScreen() {
  const router = useRouter();
  const { db, settings, refreshAppData } = useAppContext();

  const [form, setForm] = useState<AppSettings | null>(() =>
    settings ? { ...settings } : null
  );
  const [botTokenInput, setBotTokenInput] = useState('');
  const [savedTokenMask, setSavedTokenMask] = useState('Not configured');
  const [sequences, setSequences] = useState<
    { financialYear: string; series: string; lastSequence: number }[]
  >([]);
  const [reusableNumbers, setReusableNumbers] = useState<ReusableInvoiceNumber[]>([]);
  const [saving, setSaving] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [tgTestMessage, setTgTestMessage] = useState<string | null>(null);
  const [tgTestOk, setTgTestOk] = useState<boolean | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const loadExtra = useCallback(async () => {
    if (!db) return;
    const [token, seqs, reusable] = await Promise.all([
      secretStore.getTelegramBotToken(),
      invoicesRepo.getSequences(db),
      invoicesRepo.getReusableNumbers(db),
    ]);
    setSavedTokenMask(maskTokenForDisplay(token));
    setSequences(seqs);
    setReusableNumbers(reusable);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadExtra();
    }, [loadExtra])
  );

  if (!form || !db) return null;

  const now = new Date();
  const currentFy = getFinancialYear(now, form.financialYearStartMonth);
  const fyRange = getFinancialYearRangeLabel(currentFy, form.financialYearStartMonth);
  const gstSample = nextInvoiceNumber({
    seriesPrefix: form.gstSeriesPrefix,
    financialYear: currentFy,
    currentCounter: 0,
  });
  const nonGstSample = nextInvoiceNumber({
    seriesPrefix: form.nonGstSeriesPrefix,
    financialYear: currentFy,
    currentCounter: 0,
  });

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const cleanedGstPrefix = sanitizePrefix(form.gstSeriesPrefix);
      const cleanedNonGstPrefix = sanitizePrefix(form.nonGstSeriesPrefix);

      if (botTokenInput.trim()) {
        await secretStore.setTelegramBotToken(botTokenInput.trim());
        setBotTokenInput('');
      }

      const storedToken = await secretStore.getTelegramBotToken();
      const hasTgCreds = Boolean(storedToken?.trim() && form.telegramChatId.trim());

      const updatedSettings = await appSettingsRepo.save(db, {
        ...form,
        gstSeriesPrefix: cleanedGstPrefix,
        nonGstSeriesPrefix: cleanedNonGstPrefix,
        telegramChatId: form.telegramChatId.trim(),
        telegramEnabled: hasTgCreds ? true : form.telegramEnabled,
        telegramAutoSendOnIssue: hasTgCreds ? true : form.telegramAutoSendOnIssue,
      });

      setForm(updatedSettings);
      await refreshAppData();
      await loadExtra();
      void sendTelegramActivityReport(db, {
        eventTitle: 'Settings Updated',
        lines: [
          `GST Prefix: ${updatedSettings.gstSeriesPrefix} · Non-GST Prefix: ${updatedSettings.nonGstSeriesPrefix}`,
          `Default Mode: ${updatedSettings.defaultTaxMode === 'GST_TAX_INVOICE' ? 'GST Tax Invoice' : 'Non-GST Commercial'}`,
          `Reuse Cancelled Numbers: ${updatedSettings.reuseCancelledNumbers ? 'ON' : 'OFF'}`,
          `Round Off Total: ${updatedSettings.defaultRoundOffEnabled ? 'ON' : 'OFF'}`,
        ],
      });
      Alert.alert(
        'Settings Saved',
        hasTgCreds
          ? 'Settings saved. Telegram automatic forwarding is active for invoices and backups.'
          : 'Preferences and local configuration updated.'
      );
    } catch (err) {
      Alert.alert(
        'Save Error',
        err instanceof Error ? err.message : 'Unable to save settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearToken = async () => {
    await secretStore.clearTelegramBotToken();
    setBotTokenInput('');
    await appSettingsRepo.save(db, { telegramEnabled: false });
    const fresh = await appSettingsRepo.get(db);
    setForm(fresh);
    await refreshAppData();
    await loadExtra();
    Alert.alert('Cleared', 'Telegram bot token removed from SecureStore.');
  };

  const handleTestTelegram = async () => {
    setTestingTg(true);
    setTgTestMessage(null);
    try {
      const enteredToken = botTokenInput.trim();
      const tokenToUse = enteredToken || (await secretStore.getTelegramBotToken()) || '';
      const cleanChatId = form.telegramChatId.trim();
      const res = await testTelegramConnection({
        botToken: tokenToUse,
        chatId: cleanChatId,
      });

      if (res.ok && cleanChatId && tokenToUse) {
        if (enteredToken) {
          await secretStore.setTelegramBotToken(enteredToken);
          setBotTokenInput('');
        }
        const saved = await appSettingsRepo.save(db, {
          ...form,
          telegramChatId: cleanChatId,
          telegramEnabled: true,
          telegramAutoSendOnIssue: true,
        });
        setForm(saved);
        await refreshAppData();
        await loadExtra();
        setTgTestOk(true);
        setTgTestMessage(
          `${res.summary} Auto-forwarding is now active for invoices, updates & backups.`
        );
      } else {
        setTgTestOk(res.ok);
        setTgTestMessage(res.summary);
      }
    } finally {
      setTestingTg(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await exportFullBackupZip(db);
      Alert.alert(
        'Backup Complete',
        [
          `Time: ${formatTimestampDisplay(res.exportedAtIso)}`,
          `Location: ${res.businessLocation || 'Not set'}`,
          `Contents: ${res.invoiceCount} invoice(s), ${res.pdfCount} PDF(s)`,
          `Telegram: ${res.telegramSummary}`,
          `Saved File: ${res.zipUri}`,
        ].join('\n\n')
      );
    } catch (err) {
      Alert.alert(
        'Export Failed',
        err instanceof Error ? err.message : 'Backup export failed.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = () => {
    Alert.alert(
      'Restore from Backup ZIP',
      'Restoring a backup replaces all current invoices, customers, products, and sequence counters on this device. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Select Backup ZIP',
          style: 'destructive',
          onPress: async () => {
            setBackupBusy(true);
            try {
              const res = await pickAndRestoreBackupZip(db);
              if (res.canceled) return;
              await refreshAppData();
              const fresh = await appSettingsRepo.get(db);
              setForm(fresh);
              await loadExtra();
              Alert.alert(
                'Restore Complete',
                `Restored ${res.restoredInvoices} invoice(s), ${res.restoredPdfs} PDF(s), ${res.restoredParties} customer(s), and ${res.restoredProducts} product(s).`
              );
            } catch (err) {
              Alert.alert(
                'Restore Failed',
                err instanceof Error ? err.message : 'Invalid backup archive.'
              );
            } finally {
              setBackupBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <ScreenContainer
      footer={<Button label="Save Settings" loading={saving} onPress={handleSaveSettings} />}
    >
      <Card>
        <SectionTitle title="Business & Catalogue" />
        <View style={styles.btnRow}>
          <Button
            label="Business Profile"
            variant="outline"
            compact
            style={{ flex: 1 }}
            onPress={() => router.push('/business-setup')}
          />
          <Button
            label="Products"
            variant="outline"
            compact
            style={{ flex: 1 }}
            onPress={() => router.push('/products')}
          />
        </View>
      </Card>

      <Card>
        <SectionTitle
          title="Financial Year, Date & Numbering"
          subtitle={`Current FY ${currentFy} (${fyRange}) · ${formatLiveDateTime(now)}`}
        />
        <InputField
          label="GST Series Prefix"
          maxLength={6}
          autoCapitalize="characters"
          value={form.gstSeriesPrefix}
          onChangeText={(v) => setForm({ ...form, gstSeriesPrefix: v })}
          hint={`Preview: ${gstSample.invoiceNumber} (${gstSample.invoiceNumber.length}/16 chars, CGST Rule 46 limit)`}
          error={
            gstSample.exceedsRule46Length
              ? 'Prefix too long: exceeds 16-char CGST Rule 46 limit.'
              : undefined
          }
        />
        <InputField
          label="Non-GST Series Prefix"
          maxLength={6}
          autoCapitalize="characters"
          value={form.nonGstSeriesPrefix}
          onChangeText={(v) => setForm({ ...form, nonGstSeriesPrefix: v })}
          hint={`Preview: ${nonGstSample.invoiceNumber}`}
        />

        <Text style={styles.fieldLabel}>Default New Invoice Mode</Text>
        <View style={styles.btnRow}>
          <Pressable
            onPress={() => setForm({ ...form, defaultTaxMode: 'GST_TAX_INVOICE' })}
            style={[
              styles.modePill,
              form.defaultTaxMode === 'GST_TAX_INVOICE' && styles.modePillActive,
            ]}
          >
            <Text style={styles.modePillText}>GST Tax Invoice</Text>
          </Pressable>
          <Pressable
            onPress={() => setForm({ ...form, defaultTaxMode: 'NON_GST_COMMERCIAL' })}
            style={[
              styles.modePill,
              form.defaultTaxMode === 'NON_GST_COMMERCIAL' && styles.modePillActive,
            ]}
          >
            <Text style={styles.modePillText}>Non-GST Commercial</Text>
          </Pressable>
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Round off invoice total to nearest ₹1</Text>
          <Switch
            value={form.defaultRoundOffEnabled}
            onValueChange={(v) => setForm({ ...form, defaultRoundOffEnabled: v })}
            trackColor={{ true: Palette.brandGreen, false: Palette.border }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Reuse cancelled invoice numbers</Text>
          <Switch
            value={form.reuseCancelledNumbers}
            onValueChange={(v) => setForm({ ...form, reuseCancelledNumbers: v })}
            trackColor={{ true: Palette.brandGreen, false: Palette.border }}
          />
        </View>
        <Text style={styles.switchHint}>
          When ON, cancelling an invoice frees its number for the next invoice in the same FY
          &amp; series. Turn OFF for strict GST Rule 46 numbering if cancelled bills were
          already issued to buyers.
        </Text>

        {sequences.length > 0 ? (
          <View style={styles.seqBox}>
            <Text style={styles.seqHeading}>Issued Sequence Counters</Text>
            {sequences.map((s) => (
              <Text key={`${s.financialYear}-${s.series}`} style={styles.seqLine}>
                FY {s.financialYear} · {s.series}: Last #{s.lastSequence}
              </Text>
            ))}
          </View>
        ) : null}

        {reusableNumbers.length > 0 ? (
          <View style={styles.seqBox}>
            <Text style={styles.seqHeading}>Cancelled Numbers Queued for Reuse</Text>
            {reusableNumbers.map((r) => (
              <Text
                key={`${r.financialYear}-${r.series}-${r.sequenceNumber}`}
                style={styles.seqLine}
              >
                FY {r.financialYear} · {r.series}: {r.invoiceNumber}
              </Text>
            ))}
          </View>
        ) : null}

        <Banner
          tone="warning"
          title="Statutory Notice (IRN / E-Way Bill)"
          message="This offline app generates local PDF invoices only. It does NOT generate e-invoice IRN/QR codes or e-way bills, and does not verify GSTINs online."
        />
      </Card>

      <Card>
        <SectionTitle
          title="Telegram Auto-Forwarding"
          subtitle="Automatically sends PDFs on issue and Backup ZIPs (with date, time & location) once Bot Token and Chat ID are saved."
        />
        <Banner
          tone="warning"
          message="Security notice: In a backend-free mobile app, bot tokens stored in SecureStore are protected by Android keystore, but could still be extracted on a rooted/compromised device."
        />

        <InputField
          label={`Bot Token (Saved: ${savedTokenMask})`}
          secureTextEntry
          autoCapitalize="none"
          value={botTokenInput}
          onChangeText={setBotTokenInput}
          placeholder="Paste new bot token to update"
          hint="Stored in Expo SecureStore; never written to logs or source code."
        />
        <InputField
          label="Destination Chat ID"
          value={form.telegramChatId}
          onChangeText={(v) => setForm({ ...form, telegramChatId: v })}
          placeholder="e.g. -1001234567890 or user chat ID"
          hint="Group chat IDs are usually negative numbers. Add the bot to the chat first."
        />
        <View style={styles.btnRow}>
          <Button
            label="Test Connection"
            variant="outline"
            compact
            loading={testingTg}
            style={{ flex: 1 }}
            onPress={handleTestTelegram}
          />
          <Button label="Clear Token" variant="ghost" compact onPress={handleClearToken} />
        </View>
        {tgTestMessage ? (
          <Banner tone={tgTestOk ? 'success' : 'error'} message={tgTestMessage} />
        ) : null}
      </Card>

      <Card>
        <SectionTitle
          title="Local Backup & Restore"
          subtitle="Exports SQLite data + PDFs as ZIP and sends to Telegram with date, time & location"
        />
        <Banner
          tone="warning"
          title="No Cloud Sync — Back up regularly"
          message="All business records and PDFs stay only on this phone. Uninstalling the app or losing/resetting the phone destroys local data unless you export a backup ZIP. Keep exported ZIPs in a private location."
        />
        <View style={styles.btnRow}>
          <Button
            label="Export Backup ZIP"
            compact
            loading={backupBusy}
            style={{ flex: 1 }}
            onPress={handleExportBackup}
          />
          <Button
            label="Restore from ZIP"
            variant="outline"
            compact
            loading={backupBusy}
            style={{ flex: 1 }}
            onPress={handleRestoreBackup}
          />
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  btnRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  fieldLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  modePill: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.background,
  },
  modePillActive: {
    borderColor: Palette.brandGreen,
    backgroundColor: Palette.brandGreenSoft,
  },
  modePillText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  switchLabel: {
    flex: 1,
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  switchHint: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
    lineHeight: 17,
  },
  seqBox: {
    padding: Space.md,
    borderRadius: Radius.sm,
    backgroundColor: Palette.background,
    borderWidth: 1,
    borderColor: Palette.border,
    gap: 2,
  },
  seqHeading: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Palette.textSecondary,
    textTransform: 'uppercase',
  },
  seqLine: {
    fontSize: FontSize.sm,
    color: Palette.textPrimary,
  },
});
