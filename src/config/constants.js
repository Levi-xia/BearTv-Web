/**
 * 站点信息与全局常量
 * 对应 LeviTV js/config.js 中的 SITE_CONFIG / PROXY_URL 等
 */
export const SITE_CONFIG = {
  name: '熊熊TV',
  shortName: 'BearTV',
  description: '免费在线视频搜索与观看平台 · 蜂蜜熊主题',
}

// 代理前缀：Cloudflare Pages Functions 用 functions/proxy/[[path]].js 直接命中 /proxy/*，
// Vercel 将 /proxy/:path* 转发到固定函数 /api/proxy?url=:path*。
export const PROXY_URL = '/proxy/'

export const STORAGE_PREFIX = 'beartv.'

export const STORAGE_KEYS = {
  selectedApis: `${STORAGE_PREFIX}selectedApis`,
  customApis: `${STORAGE_PREFIX}customApis`,
  searchHistory: `${STORAGE_PREFIX}searchHistory`,
  qualityMap: `${STORAGE_PREFIX}qualityMap`,
  viewingHistory: `${STORAGE_PREFIX}viewingHistory`,
  videoProgressPrefix: `${STORAGE_PREFIX}videoProgress_`,
  skipProfiles: `${STORAGE_PREFIX}skipProfiles`,
  danmuHosts: `${STORAGE_PREFIX}danmuHosts`,
  selectedDanmuHostId: `${STORAGE_PREFIX}selectedDanmuHostId`,
  yellowFilterEnabled: `${STORAGE_PREFIX}yellowFilterEnabled`,
  adFilteringEnabled: `${STORAGE_PREFIX}adFilteringEnabled`,
  autoplayEnabled: `${STORAGE_PREFIX}autoplayEnabled`,
  episodesReversed: `${STORAGE_PREFIX}episodesReversed`,
  skipEnabled: `${STORAGE_PREFIX}skipEnabled`,
  fullscreenCoverEnabled: `${STORAGE_PREFIX}fullscreenCoverEnabled`,
  danmakuPowerSaveEnabled: `${STORAGE_PREFIX}danmakuPowerSaveEnabled`,
  danmakuSampleThreshold: `${STORAGE_PREFIX}danmakuSampleThreshold`,
  danmakuSettings: `${STORAGE_PREFIX}danmakuSettings`,
  danmakuOffsets: `${STORAGE_PREFIX}danmakuOffsets`,
  playbackRates: `${STORAGE_PREFIX}playbackRates`,
  skipIntroDuration: `${STORAGE_PREFIX}skipIntroDuration`,
  skipEndingDuration: `${STORAGE_PREFIX}skipEndingDuration`,
  passwordVerified: `${STORAGE_PREFIX}passwordVerified`,
  proxyAuthHash: `${STORAGE_PREFIX}proxyAuthHash`,
  hasSeenDisclaimer: `${STORAGE_PREFIX}hasSeenDisclaimer`,
  hasInitializedDefaults: `${STORAGE_PREFIX}hasInitializedDefaults`,
  // 仅用于页面挂载前判断“上次登录过”，从而先按云端模式初始化，避免闪现游客记录
  lastAccountId: `${STORAGE_PREFIX}lastAccountId`,
  syncIntervalSeconds: `${STORAGE_PREFIX}syncIntervalSeconds`,
  historyClearedAt: `${STORAGE_PREFIX}historyClearedAt`,
  guestImported: `${STORAGE_PREFIX}guestImported`,
  importedConfig: `${STORAGE_PREFIX}importedConfig`,
  importedConfigMeta: `${STORAGE_PREFIX}importedConfigMeta`,
  localBackendUrl: `${STORAGE_PREFIX}localBackendUrl`,
  sourceSelectionCustomized: `${STORAGE_PREFIX}sourceSelectionCustomized`,
  danmuHostsCustomized: `${STORAGE_PREFIX}danmuHostsCustomized`,
}

export const SEARCH_HISTORY_MAX_ITEMS = 5
export const VIEWING_HISTORY_MAX_ITEMS = 50

/**
 * 云端同步配置。
 * 登录后播放记录只在云端读写；只同步最近 30 天的记录，避免首次登录时把历史全量拉下来。
 * 播放中的心跳默认 30 秒，用户可在账号面板里调整。
 */
export const SYNC_CONFIG = {
  retentionDays: 30,
  defaultIntervalSeconds: 30,
  intervalOptions: [15, 30, 60, 120],
  // 免费版 D1 单次调用查询数有限，单次请求控制在 15+15 条以内
  progressBatchSize: 15,
  historyBatchSize: 15,
  pullIntervalMs: 5 * 60 * 1000,
  pullMinIntervalMs: 60 * 1000,
  retryDelays: [5000, 15000, 60000, 300000],
  // 各类事件的合并延迟：暂停 1s、拖动 1.5s、清空 0.4s；
  // quiet 用于播放中的自动合并——timeupdate 频率高于它，播放期间不会触发推送
  pauseDebounceMs: 1000,
  seekDebounceMs: 1500,
  clearDebounceMs: 400,
  quietDebounceMs: 3000,
}

export const RETENTION_MS = SYNC_CONFIG.retentionDays * 24 * 60 * 60 * 1000

export const PASSWORD_CONFIG = {
  verificationTTL: 90 * 24 * 60 * 60 * 1000, // 90 天
  proxyAuthMaxAge: 10 * 60 * 1000, // 10 分钟，需与后端代理保持一致
}

export const M3U8_PATTERN = /\$https?:\/\/[^"'\s]+?\.m3u8/g

export const PLAYER_CONFIG = {
  autoPlayNext: true,
  filterAds: true,
  timeout: 15000,
}

export const CUSTOM_API_CONFIG = {
  maxSources: 5,
  testTimeout: 5000,
}

export const ERROR_MESSAGES = {
  NETWORK_ERROR: '网络连接错误，请检查网络设置',
  TIMEOUT_ERROR: '请求超时，服务器响应时间过长',
  API_ERROR: 'API接口返回错误，请尝试更换数据源',
  PLAYER_ERROR: '播放器加载失败，请尝试其他视频源',
  UNKNOWN_ERROR: '发生未知错误，请刷新页面重试',
}
