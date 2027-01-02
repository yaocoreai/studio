export const {
  check,
  managedProjectEnvironment,
  json,
  hash,
  atomic,
  userStudioHome,
  inside,
  exists,
  desktopInstances,
  watchDesktopInstances,
  discover,
  cliText,
  userLanguage,
  cliDirectory,
  report,
  startSession,
  bundledView,
  launchUrl,
  navigateTo,
} = await import(
  process.env.STUDIO_CLIENT_SDK ?? new URL('../../packages/sdk/client.mjs', import.meta.url).href
)
