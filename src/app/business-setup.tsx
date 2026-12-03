import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { BusinessProfile, businessProfileRepo } from '@/core/storage';
import { validateGSTIN } from '@/core/tax';
import { sendTelegramActivityReport } from '@/features/telegram';
import { useAppContext } from '@/shared/AppProvider';
import { StatePickerModal } from '@/shared/StatePickerModal';
import { FontSize, Palette, Radius, Space } from '@/shared/theme';
import { Banner, Button, Card, InputField, ScreenContainer, SectionTitle } from '@/shared/ui';

export default function BusinessSetupScreen() {
  const router = useRouter();
  const { db, profile, refreshAppData } = useAppContext();

  const [form, setForm] = useState<BusinessProfile | null>(() =>
    profile ? { ...profile } : null
  );
  const [saving, setSaving] = useState(false);
  const [stateModalOpen, setStateModalOpen] = useState(false);

  if (!form || !db) return null;

  const gstinCheck = form.gstin.trim() ? validateGSTIN(form.gstin) : null;

  const updateField = <K extends keyof BusinessProfile>(key: K, value: BusinessProfile[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handlePickLogo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      base64: true,
      quality: 0.9,
    });
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      if (asset.base64) {
        const dest = new File(Paths.document, 'ramo-custom-logo.png');
        dest.create({ intermediates: true, overwrite: true });
        await dest.write(asset.base64, { encoding: 'base64' });
        updateField('logoUri', dest.uri);
      } else if (asset.uri) {
        updateField('logoUri', asset.uri);
      }
    }
  };

  const handleSave = async () => {
    if (!form.legalName.trim()) {
      Alert.alert('Required Field', 'Please enter your supplier legal/business name.');
      return;
    }
    if (!form.addressLine1.trim() || !form.stateCode.trim()) {
      Alert.alert('Required Fields', 'Please enter supplier address and select a State.');
      return;
    }
    if (form.isGstRegistered && form.gstin.trim()) {
      const check = validateGSTIN(form.gstin);
      if (!check.valid) {
        Alert.alert('Invalid GSTIN', check.error ?? 'Please verify the 15-digit GSTIN.');
        return;
      }
      if (check.stateCode && check.stateCode !== form.stateCode) {
        Alert.alert(
          'State Code Notice',
          `GSTIN starts with ${check.stateCode}, while selected state is ${form.stateCode}. Verify before issuing GST invoices.`
        );
      }
    }

    setSaving(true);
    try {
      await businessProfileRepo.save(db, {
        ...form,
        gstin: form.gstin.trim().toUpperCase(),
        ifsc: form.ifsc.trim().toUpperCase(),
      });
      await refreshAppData();
      void sendTelegramActivityReport(db, {
        eventTitle: 'Business Profile Updated',
        lines: [
          `Legal Name: ${form.legalName.trim()}`,
          form.tradeName.trim() ? `Trade Name: ${form.tradeName.trim()}` : null,
          `State: ${form.state} (${form.stateCode})`,
          form.isGstRegistered
            ? `GSTIN: ${form.gstin.trim().toUpperCase() || 'Registered'}`
            : 'GST Status: Unregistered / Non-GST',
        ],
      });
      Alert.alert('Saved', 'Business profile updated locally.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer
      footer={<Button label="Save Business Profile" loading={saving} onPress={handleSave} />}
    >
      <Banner
        tone="info"
        title="Verify before live invoicing"
        message="All supplier, GSTIN, and bank details remain editable. Confirm legal entity, logo usage, and GST status with your CA before issuing real tax invoices."
      />

      <Card>
        <SectionTitle title="Brand & Logo" subtitle="Ramo mark is bundled by default" />
        <View style={styles.logoRow}>
          <View style={styles.logoPreviewBox}>
            <Image
              source={
                form.logoUri
                  ? { uri: form.logoUri }
                  : require('../../assets/images/ramo_logo.png')
              }
              style={styles.logoPreview}
              resizeMode="contain"
            />
          </View>
          <View style={styles.logoActions}>
            <Button
              label="Choose Custom Logo"
              variant="outline"
              compact
              onPress={handlePickLogo}
            />
            {form.logoUri ? (
              <Button
                label="Use Bundled Ramo Logo"
                variant="ghost"
                compact
                onPress={() => updateField('logoUri', null)}
              />
            ) : null}
          </View>
        </View>
      </Card>

      <Card>
        <SectionTitle title="Supplier Identity & Address" />
        <InputField
          label="Legal / Registered Business Name"
          required
          value={form.legalName}
          onChangeText={(v) => updateField('legalName', v)}
          placeholder="Enter legal business name"
        />
        <InputField
          label="Trade / Brand Name"
          value={form.tradeName}
          onChangeText={(v) => updateField('tradeName', v)}
          placeholder="e.g. Ramo"
        />
        <InputField
          label="Address Line 1"
          required
          value={form.addressLine1}
          onChangeText={(v) => updateField('addressLine1', v)}
          placeholder="Street, Road, Shop / Plot No."
        />
        <InputField
          label="Address Line 2"
          value={form.addressLine2}
          onChangeText={(v) => updateField('addressLine2', v)}
          placeholder="Area / Landmark (optional)"
        />
        <View style={styles.row2}>
          <View style={styles.col}>
            <InputField
              label="City / Town"
              value={form.city}
              onChangeText={(v) => updateField('city', v)}
              placeholder="City"
            />
          </View>
          <View style={styles.col}>
            <InputField
              label="District"
              value={form.district}
              onChangeText={(v) => updateField('district', v)}
              placeholder="District"
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>
            State &amp; GST State Code <Text style={{ color: Palette.brandRed }}>*</Text>
          </Text>
          <Pressable onPress={() => setStateModalOpen(true)} style={styles.pickerBtn}>
            <Text style={styles.pickerBtnText}>
              {form.state ? `${form.state} (Code: ${form.stateCode})` : 'Select State / UT'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.row2}>
          <View style={styles.col}>
            <InputField
              label="PIN Code"
              keyboardType="number-pad"
              maxLength={6}
              value={form.pinCode}
              onChangeText={(v) => updateField('pinCode', v)}
              placeholder="6-digit PIN"
            />
          </View>
          <View style={styles.col}>
            <InputField
              label="Phone"
              keyboardType="phone-pad"
              value={form.phone}
              onChangeText={(v) => updateField('phone', v)}
              placeholder="Phone number"
            />
          </View>
        </View>
        <InputField
          label="Email"
          keyboardType="email-address"
          autoCapitalize="none"
          value={form.email}
          onChangeText={(v) => updateField('email', v)}
          placeholder="business@example.com"
        />
      </Card>

      <Card>
        <SectionTitle
          title="GST Registration"
          subtitle="Controls eligibility for GST Tax Invoice mode"
        />
        <View style={styles.switchRow}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.switchTitle}>Business is GST Registered</Text>
            <Text style={styles.switchSub}>Enable only if you hold an active GSTIN.</Text>
          </View>
          <Switch
            value={form.isGstRegistered}
            onValueChange={(v) => {
              updateField('isGstRegistered', v);
              if (!v) updateField('gstConfirmedByOwner', false);
            }}
            trackColor={{ true: Palette.brandGreen, false: Palette.border }}
          />
        </View>

        {form.isGstRegistered ? (
          <>
            <InputField
              label="Supplier GSTIN"
              required
              autoCapitalize="characters"
              maxLength={15}
              value={form.gstin}
              onChangeText={(v) => updateField('gstin', v.toUpperCase())}
              placeholder="15-character GSTIN"
              error={gstinCheck && !gstinCheck.valid ? gstinCheck.error : undefined}
              hint={
                gstinCheck?.valid
                  ? `Valid format & checksum (State code ${gstinCheck.stateCode})`
                  : 'Checked locally for 15-char format & check digit.'
              }
            />
            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.switchTitle}>Owner GST Confirmation</Text>
                <Text style={styles.switchSub}>
                  I confirm the GSTIN, state code, and tax rules have been verified for issuing
                  GST Tax Invoices.
                </Text>
              </View>
              <Switch
                value={form.gstConfirmedByOwner}
                onValueChange={(v) => updateField('gstConfirmedByOwner', v)}
                trackColor={{ true: Palette.brandGreen, false: Palette.border }}
              />
            </View>
          </>
        ) : null}
      </Card>

      <Card>
        <SectionTitle title="Bank Details & Print Notes" />
        <InputField
          label="Account Holder Name"
          value={form.bankAccountHolder}
          onChangeText={(v) => updateField('bankAccountHolder', v)}
          placeholder="Account holder name"
        />
        <InputField
          label="Bank Name"
          value={form.bankName}
          onChangeText={(v) => updateField('bankName', v)}
          placeholder="Bank name"
        />
        <InputField
          label="Account Number"
          keyboardType="number-pad"
          value={form.accountNumber}
          onChangeText={(v) => updateField('accountNumber', v)}
          placeholder="Bank account number"
        />
        <View style={styles.row2}>
          <View style={styles.col}>
            <InputField
              label="IFSC Code"
              autoCapitalize="characters"
              maxLength={11}
              value={form.ifsc}
              onChangeText={(v) => updateField('ifsc', v.toUpperCase())}
              placeholder="11-char IFSC"
            />
          </View>
          <View style={styles.col}>
            <InputField
              label="Branch"
              value={form.branch}
              onChangeText={(v) => updateField('branch', v)}
              placeholder="Branch name"
            />
          </View>
        </View>
        <InputField
          label="Declaration"
          multiline
          value={form.declaration}
          onChangeText={(v) => updateField('declaration', v)}
        />
        <InputField
          label="Non-GST Neutral Footer Note"
          value={form.nonGstFooterNote}
          onChangeText={(v) => updateField('nonGstFooterNote', v)}
          hint="Shown only on Non-GST Commercial Invoices (e.g. 'GST not charged')."
        />
        <InputField
          label="Signature Label"
          value={form.signatureLabel}
          onChangeText={(v) => updateField('signatureLabel', v)}
        />
        <InputField
          label="Bottom Page Footer"
          value={form.invoiceFooter}
          onChangeText={(v) => updateField('invoiceFooter', v)}
        />
      </Card>

      <Card>
        <View style={styles.switchRow}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.switchTitle}>Confirm Business Profile</Text>
            <Text style={styles.switchSub}>
              I have reviewed and confirmed all supplier &amp; bank details above.
            </Text>
          </View>
          <Switch
            value={form.profileConfirmedByOwner}
            onValueChange={(v) => updateField('profileConfirmedByOwner', v)}
            trackColor={{ true: Palette.brandGreen, false: Palette.border }}
          />
        </View>
      </Card>

      <StatePickerModal
        visible={stateModalOpen}
        selectedCode={form.stateCode}
        onSelect={(s) => {
          updateField('state', s.name);
          updateField('stateCode', s.code);
        }}
        onClose={() => setStateModalOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  logoPreviewBox: {
    width: 112,
    height: 76,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    padding: Space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoPreview: {
    width: '100%',
    height: '100%',
  },
  logoActions: {
    flex: 1,
    gap: Space.xs,
  },
  row2: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  col: {
    flex: 1,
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  switchTitle: {
    fontSize: FontSize.body,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  switchSub: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
    lineHeight: 18,
  },
});
