import * as Sentry from '@sentry/nextjs';
import {
  isSentryDsnConfigured,
  sentryBeforeSend,
} from '@sigorta/shared';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
const enabled = isSentryDsnConfigured(dsn) && process.env.NODE_ENV === 'production';

Sentry.init({
  dsn: enabled ? dsn : undefined,
  enabled,
  tracesSampleRate: enabled ? 0.1 : 0,
  beforeSend(event) {
    return sentryBeforeSend(event);
  },
  environment: process.env.NODE_ENV,
});
