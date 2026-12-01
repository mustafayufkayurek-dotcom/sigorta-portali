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

  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: enabled ? 0.5 : 0,

  integrations: enabled
    ? [
        Sentry.browserTracingIntegration(),
        Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true }),
      ]
    : [],

  beforeSend(event) {
    return sentryBeforeSend(event);
  },

  ignoreErrors: [
    'ResizeObserver loop',
    'Non-Error promise rejection',
    'AbortError',
    'NetworkError',
    'Load failed',
    'Failed to fetch',
  ],

  environment: process.env.NODE_ENV,
});
