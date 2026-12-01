/**
 * Redacts Telegram bot tokens and bearer credentials before logging or displaying summaries.
 */
export function redactSecrets(input: string, knownSecrets: string[] = []): string {
  let output = input;
  for (const secret of knownSecrets) {
    const trimmed = secret.trim();
    if (trimmed.length >= 6) {
      output = output.split(trimmed).join('[REDACTED]');
    }
  }
  // Telegram bot token pattern: <digits>:<35+ alphanumeric/_/- chars>
  output = output.replace(/\b\d{6,12}:[A-Za-z0-9_-]{20,}\b/g, '[REDACTED_BOT_TOKEN]');
  // Telegram API URL pattern
  output = output.replace(
    /https:\/\/api\.telegram\.org\/bot[^/\s]+/gi,
    'https://api.telegram.org/bot[REDACTED]'
  );
  return output;
}

export function maskTokenForDisplay(token: string | null | undefined): string {
  const clean = (token ?? '').trim();
  if (!clean) return 'Not configured';
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}
