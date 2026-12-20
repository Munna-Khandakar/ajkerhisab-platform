import { toDhakaDateString } from '@ajkerhisab/i18n';

/** Today's calendar date (YYYY-MM-DD) in Asia/Dhaka, the workspace time zone in V1. */
export const todayInDhaka = (now: Date = new Date()): string => toDhakaDateString(now);
