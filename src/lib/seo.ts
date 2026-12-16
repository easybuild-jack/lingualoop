/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

import type { Metadata, MetadataRoute } from 'next'

/** 规范域名：部署时可用 NEXT_PUBLIC_SITE_URL 覆盖，不带结尾斜杠 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.lingualoop.com.cn').replace(/\/+$/, '')

/** 稳定的站点内容最后更新日期，避免 sitemap 每次请求都返回 new Date() 导致搜索引擎忽略 lastmod */
export const SITE_LAST_MODIFIED = new Date(process.env.NEXT_PUBLIC_SITE_LAST_MODIFIED || '2026-12-16T00:00:00Z')

export const OG_IMAGE_URL = '/opengraph-image'

export const SITE_NAME = 'LinguaLoop'
/** 唯一的正式中文名；别名只用于 keywords 与 JSON-LD alternateName，不进标题 */
export const SITE_NAME_ZH = '林瓜鲁普'
export const SITE_BRAND = `${SITE_NAME_ZH} ${SITE_NAME}`
export const SITE_SEARCH_ALIASES = ['灵瓜鲁普', '林瓜路普', '林瓜卢普', 'Lingua Loop']
export const GITHUB_REPO_URL = 'https://github.com/easybuild-jack/lingualoop'

export const HOME_TITLE = `${SITE_BRAND} — 免费在线背单词、音标拼读与 AI 练口语网站`
export const HOME_DESCRIPTION =
  '林瓜鲁普（LinguaLoop）是源码公开、本地优先、离线可用的免费英语学习网站。主打个性化「想学什么你自己定」，内置 10,000+ 基础离线词条（持续扩充商务/外贸等词库）并支持自定义导入，把音标、自然拼读背单词、语法、听力、双语阅读、翻译与 AI 练口语连成完整闭环。'

export const SITE_KEYWORDS = [
  SITE_NAME,
  SITE_NAME_ZH,
  ...SITE_SEARCH_ALIASES,
  '免费英语学习网站',
  '在线背单词',
  '自然拼读背单词',
  'AI练口语',
  '英语口语陪练',
  '国际音标学习',
  '英语词根词缀',
  '四六级考研背单词',
  '程序员英语词库',
  '离线英语词典',
  '英语语法图解',
  '英语听力练习',
  '双语阅读',
  '句子翻译练习',
  '本地优先',
  '源码公开英语学习',
]

interface SeoRoute {
  /** 标题中的页面名，标题为 `{name} | 林瓜鲁普 LinguaLoop` */
  name: string
  description: string
  /** false：noindex，且不进 sitemap */
  index: boolean
  priority?: number
}

/** 有独立路由的页面配置 */
export const SEO_ROUTES: Record<string, SeoRoute> = {
  '/phonetics/learn': {
    name: '48个国际音标学习',
    description:
      '适合零基础与想纠正发音的英语学习者：系统学习 48 个国际音标与 42 组自然拼读组合，逐个点听元音与辅音的美英发音和例词，掌握见词能读的拼读规律。林瓜鲁普（LinguaLoop）免费开放，免登录、离线即可反复跟读练习。',
    index: true,
    priority: 0.8,
  },
  '/phonetics': {
    name: '音标与自然拼读练习',
    description:
      '适合已初学音标、想练出听辨反应的学习者：提供听音辨音、看词写音标等交互式训练，内置专用国际音标键盘，帮你把容易混淆的长短元音和辅音彻底练熟。全功能免费、免登录即可打开即练，本地离线流畅运行。',
    index: true,
    priority: 0.8,
  },
  '/books': {
    name: '英语词库与单词书',
    description:
      '主打个性化「想学什么你自己定」的英语词库中心：内置基础词、四六级、考研、核心 4000 及程序员 5 本基础词库（后续持续新增商务、外贸等方向），更支持 CSV/TXT/JSON 自由导入你的专属词表。免费离线可用，按单元灵活规划进度。',
    index: true,
    priority: 0.8,
  },
  '/learn': {
    name: '在线背单词与自然拼读',
    description:
      '适合想告别死记硬背的英语学习者：支持按音节拆分与逐音节美英发音、词根词缀解析及地道例句，边听边打字强化拼写记忆，并配有「连续 3 次盲打正确才算掌握」的抗遗忘机制。免费免登录、离线可用，让背过的词真正记住。',
    index: true,
    priority: 0.9,
  },
  '/dictation': {
    name: '英语单词听写与默写',
    description:
      '适合备考四六级、考研、雅思或日常巩固拼写的学习者：支持听美英发音或看中文释义盲打默写，搭配多款真实机械键盘音效提升专注度，拼错或偷看提示的词会自动进入错词本反复强化。完全免费、免登录且支持本地离线练习。',
    index: true,
    priority: 0.8,
  },
  '/roots': {
    name: '英语词根词缀图谱',
    description:
      '适合想成倍扩大词汇量的进阶学习者与备考人群：精选高频拉丁、希腊词根与常见前缀后缀，用可视化同源词家族图谱拆解构词逻辑，帮你看懂陌生词义、成串记忆单词，并可直接衔接默写巩固。免费免登录，离线即可随时查阅练习。',
    index: true,
    priority: 0.7,
  },
  '/grammar': {
    name: '可视化英语语法',
    description:
      '适合语法基础薄弱、读长难句或写句子容易卡壳的学习者：从词性、句子成分到 16 种时态与常用从句，通过清晰图解与句法推导拆解英语语序，配合典型例句一看就懂。林瓜鲁普（LinguaLoop）免费提供，免登录、离线即可系统查漏补缺。',
    index: true,
    priority: 0.7,
  },
  '/dictionary': {
    name: '离线英语词典查询',
    description:
      '适合日常查词、阅读与备考人群：内置 10,000+ 基础高频离线英语词条，秒查音标、音节拆分、美英发音、中文释义与例句，词库外生词支持 AI 深度补全并一键加入你的专属生词本。免费免登录、本地离线即可流畅查词。',
    index: true,
    priority: 0.8,
  },
  '/reading': {
    name: '中英双语阅读与音标对照',
    description:
      '适合想在真实语境中提升阅读与语感的英语学习者：支持音标、英文与中文三行对照精读，阅读时点任意单词即可查释义、听发音并收藏进生词本，还支持导入自己的英语文章。完全免费、免登录且支持本地离线阅读与积累。',
    index: true,
    priority: 0.7,
  },
  '/radio': {
    name: '英语听力与磨耳朵广场',
    description:
      '适合通勤、碎片时间想练听力的各阶段学习者：汇集高频口语短语、真实场景对话与英语电台视频，支持自由调节倍速、单句循环复读与中英双语字幕切换，边听边跟读培养语感。免费免登录打开即听，支持导入自定义听力素材。',
    index: true,
    priority: 0.7,
  },
  '/translate': {
    name: '英语句子翻译与写作练习',
    description:
      '适合想把词汇转化为书面表达与写作能力的学习者：采用「核心词热身 → 中译英整句拼写 → 逐词语法解析」三步闭环训练，帮你克服提笔忘词、中式语序等问题。免费免登录、本地离线即可练习，也支持导入自定义句子集。',
    index: true,
    priority: 0.7,
  },
  '/speaking': {
    name: 'AI 英语口语陪练与场景对话',
    description:
      '适合不敢开口、准备英文面试、职场汇报或雅思口语的学习者：内置日常闲聊、咖啡点单、旅行、面试与雅思等真实场景，支持连续语音对话、实时语法纠错与生词一键入本。功能免费免会员，自填 API Key 本地加密保存，隐私安全可控。',
    index: true,
    priority: 0.9,
  },
  '/login': {
    name: '登录',
    description: '登录林瓜鲁普（LinguaLoop）账号，在多台设备之间同步英语学习进度。',
    index: false,
  },
  '/errors': {
    name: '生错词本',
    description: '生词本与错词本：集中复习收藏的生词和默写出错的单词。',
    index: false,
  },
}

export function absoluteUrl(path: string): string {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`
}

/** 社交分享默认 1200×630 预览图 */
export const DEFAULT_OG_IMAGES = [
  {
    url: OG_IMAGE_URL,
    width: 1200,
    height: 630,
    alt: HOME_TITLE,
  },
]

/** 站长平台验证配置（通过环境变量按需注入，未配置时不输出空标签） */
export function buildVerificationMetadata(): Metadata['verification'] | undefined {
  const google = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim()
  const bing = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim()
  const baidu = process.env.NEXT_PUBLIC_BAIDU_SITE_VERIFICATION?.trim()
  const other: Record<string, string> = {}
  if (bing) other['msvalidate.01'] = bing
  if (baidu) other['baidu-site-verification'] = baidu
  if (!google && Object.keys(other).length === 0) return undefined
  return {
    ...(google ? { google } : {}),
    ...(Object.keys(other).length > 0 ? { other } : {}),
  }
}

/** 各路由 layout 用：子级的 openGraph / twitter 会整体覆盖父级，所以这里给出完整字段 */
export function buildPageMetadata(path: keyof typeof SEO_ROUTES): Metadata {
  const route = SEO_ROUTES[path]
  const fullTitle = `${route.name} | ${SITE_BRAND}`
  return {
    // 嵌套路由（如 /phonetics/learn）拿不到根 layout 的 template，统一写完整标题
    title: { absolute: fullTitle },
    description: route.description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      locale: 'zh_CN',
      siteName: SITE_BRAND,
      url: path,
      title: fullTitle,
      description: route.description,
      images: [{ url: OG_IMAGE_URL, width: 1200, height: 630, alt: fullTitle }],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: route.description,
      images: [OG_IMAGE_URL],
    },
    ...(route.index ? {} : { robots: { index: false, follow: false } }),
  }
}

export function sitemapEntries(lastModified: Date): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl('/'), lastModified, changeFrequency: 'weekly', priority: 1 },
    ...Object.entries(SEO_ROUTES)
      .filter(([, route]) => route.index)
      .map(([path, route]) => ({
        url: absoluteUrl(path),
        lastModified,
        changeFrequency: 'weekly' as const,
        priority: route.priority ?? 0.7,
      })),
  ]
}

/** 面包屑结构化数据（用于内容型二级页面） */
export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }
}

/** 首页与 GEO 常见问题清单（同时用于 JSON-LD FAQPage） */
export const HOME_FAQS = [
  {
    q: '林瓜鲁普（LinguaLoop）是免费英语学习网站吗？需要注册吗？',
    a: '免费。个人与家庭非商业学习完全免费，打开网站无需注册登录即可直接使用背单词、音标学习、离线词典、语法、听力、双语阅读与默写等全部本地核心功能。',
  },
  {
    q: '支持离线背单词和查词吗？有哪些内置词库？',
    a: '支持离线使用与 PWA 桌面安装。内置 5 本基础词库（合计 24,000+ 词目 / 10,000+ 去重离线词条，覆盖基础词、四六级、考研、核心 4000 词与程序员英语，后续将持续新增商务、外贸等基础词库）。林瓜鲁普主打个性化「想学什么你自己定」，支持自由导入 CSV/TXT/JSON 自定义词表、句子与文章，词库外生词也可通过 AI 查词补全。',
  },
  {
    q: '自然拼读背单词和传统背单词软件有什么区别？',
    a: '林瓜鲁普支持单词按音节拆分与美/英逐音节 IPA 对齐发音，结合词根词缀图谱与「连续 3 次盲打拼写正确才算掌握」的抗虚假记忆机制，拼错或偷看提示会自动进入错词本巩固。',
  },
  {
    q: '如何在林瓜鲁普免费练 AI 英语口语？',
    a: '进入 AI 口语陪练页面或点击全局口语浮窗，配置你自己的大模型与语音 API Key（BYOK 模式，密钥仅加密保存在本地浏览器），即可进行日常、旅行、英文面试、职场汇报与雅思口语等实时场景对话并获得即时语法纠错。',
  },
  {
    q: '项目源码公开吗？支持自己私有化部署或家庭共享吗？',
    a: '源码公开在 GitHub（PolyForm Noncommercial License 1.0.0），个人与家庭非商业用途可自由克隆和自部署，并可按需接入自有 Supabase 数据库实现跨设备同步与家庭/小组共享词库。',
  },
]

/** 首页结构化数据：WebSite + SoftwareApplication + FAQPage */
export function homeJsonLd() {
  const alternateName = [SITE_NAME_ZH, ...SITE_SEARCH_ALIASES]
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        alternateName,
        description: HOME_DESCRIPTION,
        inLanguage: 'zh-CN',
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE_URL}/#app`,
        name: SITE_NAME,
        alternateName,
        url: `${SITE_URL}/`,
        description: HOME_DESCRIPTION,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web, Windows, macOS, Linux, iOS, Android (PWA)',
        inLanguage: 'zh-CN',
        isAccessibleForFree: true,
        license: 'https://polyformproject.org/licenses/noncommercial/1.0.0',
        keywords: SITE_KEYWORDS.join(', '),
        author: {
          '@type': 'Person',
          name: 'easybuild-jack',
          url: 'https://github.com/easybuild-jack',
        },
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
        sameAs: [GITHUB_REPO_URL],
        featureList: [
          '48个国际音标与42组自然拼读学习',
          '音节拆分自然拼读在线背单词',
          '连续3次盲打抗虚假掌握默写练习',
          '10,000+基础离线英语词典查询与AI生词补全',
          '个性化自定义词库导入+内置基础/四六级/考研/程序员词库（持续扩展商务/外贸等）',
          '词根词缀同源词可视化图谱',
          '可视化英语语法与16种时态推导',
          '英语听力广场与双语字幕磨耳朵',
          '音标/英文/中文三行对照双语阅读',
          '中译英句子翻译与逐词语法解析',
          'AI场景英语口语陪练与实时语法纠错',
          'PWA离线使用与Supabase跨设备同步',
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': `${SITE_URL}/#faq`,
        mainEntity: HOME_FAQS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.a,
          },
        })),
      },
    ],
  }
}
