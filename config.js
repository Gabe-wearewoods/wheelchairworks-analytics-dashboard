/*
 * Dashboard settings.
 * The data endpoint and the access key are passed in the iframe URL
 * (?api=...&k=...) from the password-protected Webflow page, so nothing
 * client-specific or secret lives in this public repository.
 */
window.WW_DASHBOARD = {
  timeZone: 'America/Vancouver',
  timeZoneLabel: 'PT',
  defaultRange: '28d'
};
