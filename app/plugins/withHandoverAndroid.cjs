const fs = require('node:fs')
const path = require('node:path')
const {
  AndroidConfig, withAndroidManifest, withAppBuildGradle, withDangerousMod, withMainActivity, withMainApplication,
} = require('expo/config-plugins')

const name = value => ({ $: { 'android:name': value } })

function replaceOnce(source, original, updated) {
  if (source.includes(updated)) return source
  if (!source.includes(original)) throw new Error('Unrecognized Android starter: ' + original)
  return source.replace(original, updated)
}

module.exports = function withHandoverAndroid(config) {
  config = withAppBuildGradle(config, cfg => {
    cfg.modResults.contents = replaceOnce(cfg.modResults.contents, 'dependencies {',
      'dependencies {\n    implementation("androidx.work:work-runtime:2.10.5")')
    return cfg
  })
  config = withAndroidManifest(config, cfg => {
    const permissions = cfg.modResults.manifest['uses-permission'] ??= []
    if (!permissions.some(p => p.$['android:name'] === 'android.permission.POST_NOTIFICATIONS')) {
      permissions.push(name('android.permission.POST_NOTIFICATIONS'))
    }
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults)
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults)
    const filters = main['intent-filter'] ??= []
    if (!filters.some(f => f.action?.some(a => a.$['android:name'] === 'android.intent.action.SEND'))) {
      filters.push({
        action: [name('android.intent.action.SEND')],
        category: [name('android.intent.category.DEFAULT')],
        data: [{ $: { 'android:mimeType': 'text/plain' } }],
      })
    }
    const receivers = application.receiver ??= []
    if (!receivers.some(r => r.$['android:name'] === '.HandoverWidget')) {
      receivers.push({
        $: { 'android:name': '.HandoverWidget', 'android:label': '@string/watch_widget_name', 'android:exported': 'false' },
        'intent-filter': [{ action: [name('android.appwidget.action.APPWIDGET_UPDATE')] }],
        'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/handover_widget_info' } }],
      })
    }
    return cfg
  })
  config = withMainActivity(config, cfg => {
    cfg.modResults.contents = replaceOnce(cfg.modResults.contents,
      'class MainActivity : ReactActivity()', 'class MainActivity : HandoverActivity()')
    return cfg
  })
  config = withMainApplication(config, cfg => {
    const packages = 'PackageList(this).packages.apply {'
    cfg.modResults.contents = replaceOnce(cfg.modResults.contents, packages, packages + '\n          add(HandoverPackage())')
    return cfg
  })
  return withDangerousMod(config, ['android', async cfg => {
    const destination = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main')
    fs.cpSync(path.join(__dirname, 'fielddesk'), destination, { recursive: true })
    // WorkManager instantiates its Room database and workers by reflection; R8 must keep those constructors.
    const rules = path.join(cfg.modRequest.platformProjectRoot, 'app/proguard-rules.pro')
    const keep = [
      '# PoolHandover background watch (WorkManager + Room reflection)',
      '-keep class * extends androidx.room.RoomDatabase { <init>(...); }',
      '-keep class * extends androidx.work.ListenableWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }',
    ].join('\n')
    const current = fs.readFileSync(rules, 'utf8')
    if (!current.includes(keep)) fs.writeFileSync(rules, current.trimEnd() + '\n\n' + keep + '\n')
    return cfg
  }])
}
