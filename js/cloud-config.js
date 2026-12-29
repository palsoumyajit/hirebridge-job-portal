/*
 * HireBridge India — Live Cross-Device Cloud Sync Configuration
 *
 * 1) Job listings automatically sync from SarkariTantra.in via GitHub Actions
 *    into data/live-jobs.json every 6 hours (live on all devices automatically).
 *
 * 2) To enable REAL-TIME cross-device sync for accounts, job applications,
 *    employer Accept/Reject/Shortlist updates, and the hidden Superuser Live Monitor
 *    across phones & laptops:
 *    - Create a free Firebase Realtime Database (Spark plan, ₹0/month)
 *    - Paste your Database URL below (e.g. "https://your-app-default-rtdb.firebaseio.com")
 *    - Or configure it directly inside your hidden Superuser Console.
 */
window.HIREBRIDGE_CLOUD_CONFIG = {
  firebaseDbUrl: "",
  livePollIntervalMs: 15000
};
