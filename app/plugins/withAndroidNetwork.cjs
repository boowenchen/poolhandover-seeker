const fs = require('node:fs')
const path = require('node:path')
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

module.exports = function withAndroidNetwork(config) {
  config = withAndroidManifest(config, cfg => {
    const manifest = cfg.modResults.manifest
    manifest.application[0].$['android:networkSecurityConfig'] = '@xml/poolhandover_network'
    manifest.queries = manifest.queries || []
    const hasWallet = manifest.queries.some(query => query.intent?.some(
      intent => intent.data?.some(data => data.$['android:scheme'] === 'solana-wallet')
    ))
    if (!hasWallet) {
      manifest.queries.push({
        intent: [{
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          data: [{ $: { 'android:scheme': 'solana-wallet' } }]
        }]
      })
    }
    return cfg
  })
  return withDangerousMod(config, ['android', async cfg => {
    const dir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/xml')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'poolhandover_network.xml'),
      '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<network-security-config>\n' +
      '  <base-config cleartextTrafficPermitted="false" />\n' +
      '  <!-- The Mobile Wallet Adapter uses a same-device WebSocket for association. -->\n' +
      '  <domain-config cleartextTrafficPermitted="true">\n' +
      '    <domain includeSubdomains="false">127.0.0.1</domain>\n' +
      '  </domain-config>\n</network-security-config>\n')
    return cfg
  }])
}
