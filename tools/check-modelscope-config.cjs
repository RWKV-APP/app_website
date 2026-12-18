const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const path = require('node:path')

const backendRequire = createRequire(
  path.join(__dirname, '../backend/package.json')
)
backendRequire('ts-node').register({
  project: path.join(__dirname, '../backend/tsconfig.json'),
  transpileOnly: true
})
const { BadRequestException } = backendRequire('@nestjs/common')
const { RemoteConfigService } = backendRequire(
  './src/remote-config/remote-config.service'
)
const { RemoteConfigAdminController } = backendRequire(
  './src/remote-config/remote-config.admin.controller'
)
const { DistributionController } = backendRequire(
  './src/distribution/distribution.controller'
)
const { DistributionService } = backendRequire(
  './src/distribution/distribution.service'
)

async function main() {
  const configPath = backendRequire.resolve('./src/config')
  const cachedConfig = backendRequire.cache[configPath]
  const originalRepoId = process.env.HF_DATASETS_ID
  try {
    for (const [value, expected] of [
      [undefined, 'HaloWang/rwkv-chat'],
      ['', ''],
      ['  ', ''],
      [' HaloWang/rwkv-chat ', 'HaloWang/rwkv-chat']
    ]) {
      if (value === undefined) delete process.env.HF_DATASETS_ID
      else process.env.HF_DATASETS_ID = value
      delete backendRequire.cache[configPath]
      assert.equal(
        backendRequire('./src/config').Config.huggingface.repoId,
        expected
      )
    }
  } finally {
    if (originalRepoId === undefined) delete process.env.HF_DATASETS_ID
    else process.env.HF_DATASETS_ID = originalRepoId
    backendRequire.cache[configPath] = cachedConfig
  }

  const metadata = { size: 11, timestamp: 456, sha256: 'a'.repeat(64) }
  const macosTypes = ['macosMS', 'macosHF', 'macosAF', 'macosGR', 'macosHFM']
  const sourceLatestTypes = [...macosTypes, 'androidPgyerAPK', 'androidPgyer']
  const releasedTypes = [
    ...sourceLatestTypes,
    'linuxHF', 'linuxMS', 'linuxGR',
    'linuxAppImageHF', 'linuxAppImageMS', 'linuxAppImageGR',
    'winHF', 'winMS', 'winGR', 'winZipHF', 'winZipMS', 'winZipGR',
    'winArm64HF', 'winArm64MS', 'winArm64GR',
    'winArm64ZipHF', 'winArm64ZipMS', 'winArm64ZipGR',
    'androidHF', 'androidMS', 'androidGR', 'iOSAS'
  ]
  const deferredTypes = [
    'linuxAF', 'linuxHFM', 'linuxAppImageAF', 'linuxAppImageHFM',
    'winAF', 'winHFM', 'winZipAF', 'winZipHFM',
    'winArm64AF', 'winArm64HFM', 'winArm64ZipAF', 'winArm64ZipHFM',
    'androidAF', 'androidHFM'
  ]
  const distributions = Object.fromEntries(
    [...releasedTypes, ...deferredTypes].map((type, id) => [
      type,
      {
        id,
        type,
        url: `https://example.test/${type}`,
        version: '4.7.2',
        build: 754,
        createdAt: new Date(0),
        updatedAt: new Date(0)
      }
    ])
  )
  distributions.androidGooglePlay = {
    ...distributions.androidMS,
    type: 'androidGooglePlay',
    version: 'latest',
    build: null
  }
  const distributionRecords = Object.values(distributions).filter(Boolean)
  for (const type of [...releasedTypes, ...deferredTypes]) {
    distributionRecords.unshift({
      ...distributions.androidMS,
      type,
      url: `https://example.test/${type}/4.9.0`,
      version: '4.9.0',
      build: 765
    })
  }
  for (const type of [...releasedTypes, ...deferredTypes].filter((type) => type !== 'iOSAS')) {
    distributionRecords.unshift({
      ...distributions[type],
      url: `https://example.test/${type}/4.9.1`,
      version: '4.9.1',
      build: 766
    })
  }
  const distributionService = new DistributionService({
    distribution: { findMany: async () => distributionRecords }
  }, {})
  const distributionController = new DistributionController(distributionService)
  const appRequest = {
    headers: { 'application-build-number': '754' },
    query: {},
    url: '/distributions/latest'
  }
  const appResult =
    await distributionController.getLatestDistributions(appRequest)
  for (const type of [
    ...releasedTypes,
    ...deferredTypes.filter((type) => !/^(macos|iOS)/.test(type)),
    'androidGooglePlay'
  ]) {
    // App clients receive the landing page and the latest version for their OS.
    assert.equal(appResult[type].version, type === 'iOSAS' ? '4.9.0' : '4.9.1')
    assert.equal(appResult[type].build, type === 'iOSAS' ? 765 : 766)
  }
  for (const type of deferredTypes.filter((type) => /^(macos|iOS)/.test(type))) {
    assert.equal(appResult[type].version, '4.7.2')
    assert.equal(appResult[type].build, 754)
  }
  assert.equal(appResult.androidMS.url, 'https://rwkv.halowang.cloud/')
  const rawResult = await distributionController.getLatestDistributions({
    ...appRequest,
    headers: {}
  })
  for (const type of releasedTypes) {
    const version = type === 'iOSAS' ? '4.9.0' : '4.9.1'
    assert.equal(rawResult[type].version, version)
    assert.equal(rawResult[type].build, type === 'iOSAS' ? 765 : 766)
    assert.equal(rawResult[type].url, `https://example.test/${type}/${version}`)
  }
  for (const type of deferredTypes) {
    assert.equal(rawResult[type].version, '4.7.2')
    assert.equal(rawResult[type].build, 754)
    assert.equal(rawResult[type].url, distributions[type].url)
  }
  assert.equal(rawResult.androidGooglePlay.version, 'latest')
  assert.equal(distributions.winHF.build, 754)
  // An enabled channel stays on its existing version until its package exists.
  const missingPackageService = new DistributionService({
    distribution: { findMany: async () => [distributions.winHF] }
  }, {})
  const missingPackageResult = await missingPackageService.getLatestDistributions()
  assert.equal(missingPackageResult.winHF.version, '4.7.2')
  assert.equal(missingPackageResult.winHF.build, 754)
  assert.equal(missingPackageResult.winMS, null)
  assert.equal(missingPackageResult.iOSAS, null)
  distributionRecords.unshift({
    ...distributions.androidMS,
    version: '4.10.0',
    build: 765
  })
  await distributionService.refreshLatestSnapshotAfterSync()
  const cappedResult = await distributionService.getLatestDistributions()
  assert.equal(cappedResult.androidMS.version, '4.9.1')
  assert.equal(cappedResult.androidMS.build, 766)
  const filteredResult = await distributionController.getLatestDistributions({
    ...appRequest,
    query: {},
    url: '/distributions/latest?key%3DandroidHF%26key%3DmacosMS'
  })
  assert.deepEqual(Object.keys(filteredResult), ['androidHF', 'macosMS'])
  assert.equal(filteredResult.androidHF.version, '4.9.1')
  assert.equal(filteredResult.androidHF.build, 766)
  assert.equal(filteredResult.macosMS.build, 766)

  // macOS and Pgyer follow published packages, including after a cache refresh.
  for (const type of sourceLatestTypes) {
    distributionRecords.unshift({
      ...distributions[type],
      version: '4.10.0',
      build: 765,
      url: `https://example.test/${type}/4.10.0`
    })
  }
  await distributionService.refreshLatestSnapshotAfterSync()
  const futureMacosResult = await distributionService.getLatestDistributions()
  for (const type of sourceLatestTypes) {
    assert.equal(futureMacosResult[type].version, '4.10.0')
    assert.equal(futureMacosResult[type].build, 765)
  }
  assert.equal(futureMacosResult.androidMS.version, '4.9.1')
  const missingMacosService = new DistributionService({
    distribution: { findMany: async () => [distributions.macosHF] }
  }, {})
  const missingMacosResult = await missingMacosService.getLatestDistributions()
  assert.equal(missingMacosResult.macosHF.version, '4.7.2')
  assert.equal(missingMacosResult.macosMS, null)

  const axios = backendRequire('axios').default
  const originalGet = axios.get
  const { androidMS: baselineAndroid } = await distributionController.getLatestDistributions(appRequest)
  const appStoreRecords = [distributions.iOSAS, ...distributionRecords.filter((row) => row.type !== 'iOSAS')]
  const appStoreService = new DistributionService({
    distribution: { findMany: async () => appStoreRecords }
  }, {})
  appStoreService.saveDistribution = async (row) => {
    appStoreRecords[0] = { ...distributions.iOSAS, ...row }
  }
  try {
    for (const [version, build] of [['4.9.1', null], ['4.9.2', 767], ['4.9.3', 768], ['4.9.4', 769]]) {
      axios.get = async (url) => {
        assert.equal(url, 'https://itunes.apple.com/lookup?id=6740192639&country=us')
        return { data: { results: [{ version }] } }
      }
      await appStoreService.checkIOSAS()
      await appStoreService.refreshLatestSnapshotAfterSync()
      const result = await new DistributionController(appStoreService).getLatestDistributions({
        ...appRequest,
        url: '/distributions/latest?key%3DiOSTF%26key%3DiOSAS%26key%3DandroidMS'
      })
      assert.equal(result.iOSTF, null)
      assert.equal(result.iOSAS.version, version)
      assert.equal(result.iOSAS.build, build)
      assert.deepEqual(result.androidMS, baselineAndroid)
    }
  } finally {
    axios.get = originalGet
  }

  distributionRecords.unshift({
    ...distributions.androidMS,
    version: '4.9.3',
    build: 768
  })
  await distributionService.refreshLatestSnapshotAfterSync()
  const currentReleaseResult = await distributionService.getLatestDistributions()
  assert.equal(currentReleaseResult.androidMS.version, '4.9.3')
  assert.equal(currentReleaseResult.androidMS.build, 768)

  const originalPost = axios.post
  const pgyerRequests = []
  const pgyerResponse = { data: { code: 0, data: {
    buildKey: 'b'.repeat(32), buildShortcutUrl: 'rwkvchat',
    buildVersion: '4.8.0', buildVersionNo: '755'
  } } }
  try {
    axios.post = async (url, body) => {
      pgyerRequests.push({ url, body: Object.fromEntries(body) })
      return pgyerResponse
    }
    distributionService.activeRefreshMemo = { requests: new Map() }
    const [apkInfo, pageInfo] = await Promise.all([
      distributionService.fetchPgyerAppInfo('test-key', 'rwkvchat'),
      distributionService.fetchPgyerAppInfo('test-key', 'rwkvchat')
    ])
    assert.equal(apkInfo, pageInfo)
    assert.equal(pgyerRequests.length, 1)
    assert.deepEqual(pgyerRequests[0], {
      url: 'https://www.pgyer.com/apiv2/app/getByShortcut',
      body: { _api_key: 'test-key', buildShortcutUrl: 'rwkvchat' }
    })
    await distributionService.fetchPgyerAppInfo('test-key', 'a'.repeat(32))
    assert.deepEqual(pgyerRequests[1], {
      url: 'https://www.pgyer.com/apiv2/app/view',
      body: { _api_key: 'test-key', appKey: 'a'.repeat(32) }
    })
  } finally {
    axios.post = originalPost
    distributionService.activeRefreshMemo = null
  }

  const records = []
  const activities = []
  const calls = []
  let publishedConfig = null
  const baselineQueries = []
  const service = new RemoteConfigService({
    remoteConfig: {
      findFirst: async (query) => {
        baselineQueries.push(query)
        return publishedConfig?.fileName === query.where.fileName &&
          publishedConfig.published === query.where.published &&
          publishedConfig.type === query.where.type ? publishedConfig : null
      },
      create: async ({ data }) => {
        const record = {
          ...data,
          id: records.length + 1,
          createdAt: new Date(),
          updatedAt: new Date()
        }
        records.push(record)
        return record
      }
    },
    remoteConfigActivity: { create: async ({ data }) => activities.push(data) }
  })
  service.getModelScopeFileMetadata = async (target) => {
    calls.push({ source: 'modelscope', target })
    return metadata
  }
  service.getHuggingFaceFileMetadata = async () => {
    calls.push({ source: 'huggingface' })
    return metadata
  }
  const controller = new RemoteConfigAdminController(service)
  const model = {
    url: `https://modelscope.cn/models/HaloWang1991/rwkv-weights/resolve/${'b'.repeat(40)}/artifacts/test.mollm`,
    availableIn: ['modelscope'],
    fileSize: metadata.size,
    sha256: metadata.sha256
  }
  const legacy = {
    url: 'https://huggingface.co/HaloWang/rwkv-weights/resolve/main/legacy.gguf',
    fileSize: 3,
    date: 123
  }
  const upload = (models, options = {}) =>
    controller.uploadConfig(
      {
        fileName: 'latest.json',
        content: JSON.stringify({ chat: { model_config: models } }),
        modelScopeOnly: true,
        ...options
      },
      { adminUser: 'test' }
    )

  for (const fileName of ['latest.json', '755.json']) {
    calls.length = 0
    const result = await upload([model, legacy], { fileName })
    assert.equal(result.success, true)
    assert.deepEqual(
      calls.map((call) => call.source),
      ['modelscope', 'modelscope']
    )
    assert.equal(calls[1].target.repoId, 'HaloWang1991/rwkv-weights')
    assert.match(
      result.warnings.join('\n'),
      /Hugging Face verification was explicitly deferred/
    )
    assert.equal(
      JSON.parse(activities.at(-1).detail).validationSource,
      'modelscope'
    )
    const saved = JSON.parse(records.at(-1).content).chat.model_config
    assert.equal(saved[0].date, metadata.timestamp)
    assert.equal(saved[1].fileSize, metadata.size)
    assert.equal(saved[1].date, legacy.date)
  }
  calls.length = 0
  const rejects = [
    { ...model, url: model.url.replace('/rwkv-weights/', '/unapproved/') },
    { ...model, url: model.url.replace('b'.repeat(40), 'master') },
    { ...model, url: model.url.replace('/artifacts/', '/other/') },
    { ...model, fileSize: 12 },
    { ...model, sha256: undefined },
    { ...model, sha256: 'c'.repeat(64) },
    { ...model, availableIn: ['modelscope', 'huggingface'] },
    { ...legacy, sha256: 'c'.repeat(64) }
  ]
  for (const badModel of rejects)
    await assert.rejects(upload([badModel]), /Upload blocked/)

  const unmappedLegacy = {
    ...legacy,
    url: legacy.url.replace('HaloWang/rwkv-weights', 'BlinkDL/rwkv7-g1'),
    platforms: ['android'],
    backend: 'pytorch'
  }
  publishedConfig = {
    fileName: 'latest.json',
    type: 'app_config',
    published: true,
    content: JSON.stringify({ chat: { model_config: [unmappedLegacy] } })
  }
  for (const modelScopeOnly of [true, false]) {
    calls.length = 0
    const result = await upload([unmappedLegacy, legacy], { modelScopeOnly })
    assert.match(result.warnings.join('\n'), /Preserved unchanged legacy entry/)
    assert.deepEqual(JSON.parse(records.at(-1).content).chat.model_config[0], unmappedLegacy)
    assert.equal(calls.filter((call) => call.source === 'modelscope').length, 1)
    assert.equal(calls.filter((call) => call.source === 'huggingface').length, modelScopeOnly ? 0 : 1)
  }
  assert.deepEqual(baselineQueries.at(-1).where, {
    type: 'app_config', fileName: 'latest.json', published: true
  })
  for (const changed of [
    { fileSize: 4 }, { date: 124 }, { platforms: ['ios'] },
    { backend: 'qnn' }, { sha256: metadata.sha256 },
    { url: `${unmappedLegacy.url}.new` }, { name: 'new' }
  ]) {
    await assert.rejects(upload([{ ...unmappedLegacy, ...changed }]), /Only unchanged entries/)
  }
  await assert.rejects(upload([unmappedLegacy, unmappedLegacy]), /Only unchanged entries/)
  await assert.rejects(upload([unmappedLegacy], { fileName: '755.json' }), /Only unchanged entries/)
  publishedConfig.content = JSON.stringify({ albatross: { model_config: [unmappedLegacy] } })
  await assert.rejects(upload([unmappedLegacy]), /Only unchanged entries/)
  publishedConfig.published = false
  await assert.rejects(upload([unmappedLegacy]), /Only unchanged entries/)
  publishedConfig = null
  await assert.rejects(upload([unmappedLegacy]), /Only unchanged entries/)
  const githubLegacy = {
    ...unmappedLegacy,
    url: 'https://github.com/HaloWang/RWKV-Demos/releases/download/1.0.0_weights/test'
  }
  publishedConfig = {
    fileName: 'latest.json', type: 'app_config', published: true,
    content: JSON.stringify({ chat: { model_config: [githubLegacy] } })
  }
  await upload([githubLegacy])
  await assert.rejects(upload([{ ...githubLegacy, fileSize: 4 }]), /must use a Hugging Face resolve URL/)
  await assert.rejects(upload([githubLegacy, githubLegacy]), /must use a Hugging Face resolve URL/)
  publishedConfig = null
  await assert.rejects(upload([githubLegacy]), /must use a Hugging Face resolve URL/)
  const goodModelScopeMetadata = service.getModelScopeFileMetadata
  const missingMirror = new BadRequestException('Upload blocked: points to a non-existent ModelScope file: test')
  service.getModelScopeFileMetadata = async () => { throw missingMirror }
  for (const existing of [legacy, model]) {
    publishedConfig = {
      fileName: 'latest.json', type: 'app_config', published: true,
      content: JSON.stringify({ chat: { model_config: [existing] } })
    }
    for (const modelScopeOnly of existing === model ? [true] : [true, false]) {
      const result = await upload([existing], { modelScopeOnly })
      assert.match(result.warnings.join('\n'), /ModelScope returned 404/)
      assert.deepEqual(JSON.parse(records.at(-1).content).chat.model_config[0], existing)
    }
    await assert.rejects(upload([{ ...existing, name: 'modified' }]), /non-existent ModelScope file/)
    await assert.rejects(upload([existing, existing]), /non-existent ModelScope file/)
    await assert.rejects(upload([existing], { fileName: '755.json' }), /non-existent ModelScope file/)
    publishedConfig.content = JSON.stringify({ world: { model_config: [existing] } })
    await assert.rejects(upload([existing]), /non-existent ModelScope file/)
    publishedConfig.content = JSON.stringify({ chat: { model_config: [existing] } })
    publishedConfig.published = false
    await assert.rejects(upload([existing]), /non-existent ModelScope file/)
    publishedConfig.published = true
    service.getModelScopeFileMetadata = async () => { throw new BadRequestException('ModelScope validation failed with status 503') }
    await assert.rejects(upload([existing]), /status 503/)
    service.getModelScopeFileMetadata = async () => { throw missingMirror }
  }
  publishedConfig = null
  await assert.rejects(upload([legacy]), /non-existent ModelScope file/)
  service.getModelScopeFileMetadata = goodModelScopeMetadata
  calls.length = 0
  await assert.rejects(
    upload([model], { modelScopeOnly: 'true' }),
    /must be a boolean/
  )
  await assert.rejects(
    upload([model], { modelScopeOnly: false }),
    /Formal weights also require/
  )
  assert.ok(calls.every((call) => call.source === 'modelscope'))

  // Existing TMP uploads and default dual-source validation remain available.
  await upload(
    [
      {
        ...model,
        url: model.url.replace('/rwkv-weights/', '/rwkv-weights-tmp/')
      }
    ],
    { modelScopeOnly: false }
  )
  calls.length = 0
  await upload([legacy], { modelScopeOnly: false })
  assert.deepEqual(calls.map((call) => call.source).sort(), [
    'huggingface',
    'modelscope'
  ])
  service.getHuggingFaceFileMetadata = async () => ({
    ...metadata,
    sha256: 'd'.repeat(64)
  })
  await assert.rejects(
    upload([legacy], { modelScopeOnly: false }),
    /different SHA-256/
  )
  console.log(
    'ModelScope config checks passed; all provider responses were mocked, with no network or database writes.'
  )
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
