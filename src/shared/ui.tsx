import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FontSize, Palette, Radius, Space } from './theme';

export function ScreenContainer({
  children,
  scroll = true,
  footer,
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[styles.scrollContent, contentStyle]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.flex, styles.scrollContent, contentStyle]}>{children}</View>
        )}
        {footer ? <View style={styles.footerBar}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeaderRow}>
      <View style={styles.flex}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  compact = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.buttonBase,
        compact ? styles.buttonCompact : null,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'outline' && styles.buttonOutline,
        variant === 'danger' && styles.buttonDanger,
        variant === 'ghost' && styles.buttonGhost,
        pressed && !isDisabled && styles.buttonPressed,
        isDisabled && styles.buttonDisabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={
            variant === 'primary' || variant === 'secondary' || variant === 'danger'
              ? Palette.white
              : Palette.textPrimary
          }
        />
      ) : (
        <Text
          style={[
            styles.buttonText,
            (variant === 'primary' || variant === 'secondary' || variant === 'danger') &&
              styles.buttonTextLight,
            variant === 'outline' && styles.buttonTextDark,
            variant === 'ghost' && styles.buttonTextGhost,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function InputField({
  label,
  required,
  error,
  hint,
  style,
  ...rest
}: TextInputProps & {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
}) {
  return (
    <View style={styles.fieldWrapper}>
      <Text style={styles.fieldLabel}>
        {label}
        {required ? <Text style={styles.requiredMark}> *</Text> : null}
      </Text>
      <TextInput
        placeholderTextColor={Palette.textSecondary}
        style={[
          styles.input,
          rest.multiline && styles.inputMultiline,
          error ? styles.inputError : null,
          style,
        ]}
        {...rest}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
      {!error && hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'green' | 'red' | 'wheat' | 'error';
}) {
  return (
    <View
      style={[
        styles.badge,
        tone === 'green' && styles.badgeGreen,
        tone === 'red' && styles.badgeRed,
        tone === 'wheat' && styles.badgeWheat,
        tone === 'error' && styles.badgeError,
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          tone === 'green' && { color: Palette.brandGreen },
          tone === 'red' && { color: Palette.brandRed },
          tone === 'wheat' && { color: '#8A5F12' },
          tone === 'error' && { color: Palette.error },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function Banner({
  title,
  message,
  tone = 'info',
  action,
}: {
  title?: string;
  message: string;
  tone?: 'info' | 'warning' | 'error' | 'success';
  action?: React.ReactNode;
}) {
  return (
    <View
      style={[
        styles.banner,
        tone === 'warning' && styles.bannerWarning,
        tone === 'error' && styles.bannerError,
        tone === 'success' && styles.bannerSuccess,
      ]}
    >
      {title ? <Text style={styles.bannerTitle}>{title}</Text> : null}
      <Text style={styles.bannerMessage}>{message}</Text>
      {action ? <View style={styles.bannerAction}>{action}</View> : null}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyMessage}>{message}</Text>
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  scrollContent: {
    padding: Space.lg,
    paddingBottom: Space.xl + 8,
    gap: Space.md,
  },
  footerBar: {
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    backgroundColor: Palette.surface,
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.lg + 4,
  },
  card: {
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.md,
    padding: Space.lg,
    gap: Space.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  sectionTitle: {
    fontSize: FontSize.section,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  sectionSubtitle: {
    fontSize: FontSize.sm,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  buttonBase: {
    minHeight: 46,
    borderRadius: Radius.sm,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  buttonCompact: {
    minHeight: 44,
    paddingHorizontal: Space.md,
  },
  buttonPrimary: {
    backgroundColor: Palette.brandGreen,
  },
  buttonSecondary: {
    backgroundColor: Palette.textPrimary,
  },
  buttonOutline: {
    backgroundColor: Palette.surface,
    borderColor: Palette.border,
  },
  buttonDanger: {
    backgroundColor: Palette.error,
  },
  buttonGhost: {
    backgroundColor: 'transparent',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    fontSize: FontSize.body,
    fontWeight: '600',
  },
  buttonTextLight: {
    color: Palette.white,
  },
  buttonTextDark: {
    color: Palette.textPrimary,
  },
  buttonTextGhost: {
    color: Palette.brandGreen,
  },
  fieldWrapper: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  requiredMark: {
    color: Palette.brandRed,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surface,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    fontSize: FontSize.body,
    color: Palette.textPrimary,
  },
  inputMultiline: {
    minHeight: 78,
    textAlignVertical: 'top',
  },
  inputError: {
    borderColor: Palette.error,
  },
  fieldError: {
    fontSize: FontSize.xs,
    color: Palette.error,
  },
  fieldHint: {
    fontSize: FontSize.xs,
    color: Palette.textSecondary,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: Space.sm,
    paddingVertical: 3,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  badgeGreen: {
    backgroundColor: Palette.brandGreenSoft,
    borderColor: '#B8DEC9',
  },
  badgeRed: {
    backgroundColor: Palette.brandRedSoft,
    borderColor: '#F3BFC2',
  },
  badgeWheat: {
    backgroundColor: Palette.wheatSoft,
    borderColor: '#EBD39D',
  },
  badgeError: {
    backgroundColor: Palette.errorSoft,
    borderColor: '#F5C2C0',
  },
  badgeText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  banner: {
    padding: Space.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.surfaceMuted,
    gap: 4,
  },
  bannerWarning: {
    backgroundColor: Palette.wheatSoft,
    borderColor: '#E5C67E',
  },
  bannerError: {
    backgroundColor: Palette.errorSoft,
    borderColor: '#F2B8B5',
  },
  bannerSuccess: {
    backgroundColor: Palette.brandGreenSoft,
    borderColor: '#B8DEC9',
  },
  bannerTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  bannerMessage: {
    fontSize: FontSize.sm,
    color: Palette.textPrimary,
    lineHeight: 20,
  },
  bannerAction: {
    marginTop: Space.xs,
  },
  emptyState: {
    paddingVertical: Space.xxl,
    paddingHorizontal: Space.lg,
    alignItems: 'center',
    gap: Space.sm,
  },
  emptyTitle: {
    fontSize: FontSize.subtitle,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  emptyMessage: {
    fontSize: FontSize.sm,
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  emptyAction: {
    marginTop: Space.sm,
  },
});
