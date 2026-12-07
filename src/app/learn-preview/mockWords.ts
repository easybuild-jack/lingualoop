export interface MockSegment {
  t: string
  k: 'c' | 'v' | 'combo'
}

export interface MockWord {
  id: string
  name: string
  syllables: string[]
  segments: MockSegment[]
  us: string
  uk: string
  pos: string
  meaning: string
  examples: { en: string; cn: string }[]
  phrases: { en: string; cn: string }[]
  morphemes: { text: string; meaning: string; role: 'root' | 'affix' }[]
  derivation: string
}

export const MOCK_WORDS: MockWord[] = [
  {
    id: 'luminescent',
    name: 'luminescent',
    syllables: ['lu', 'mi', 'nes', 'cent'],
    segments: [
      { t: 'l', k: 'c' },
      { t: 'u', k: 'v' },
      { t: 'm', k: 'c' },
      { t: 'i', k: 'v' },
      { t: 'n', k: 'c' },
      { t: 'e', k: 'v' },
      { t: 's', k: 'c' },
      { t: 'c', k: 'c' },
      { t: 'ent', k: 'combo' },
    ],
    us: '/ˌluːmɪˈnesnt/',
    uk: '/ˌluːmɪˈnesənt/',
    pos: 'adj.',
    meaning: '发冷光的；微光的；莹莹发亮的',
    examples: [
      {
        en: 'Tiny luminescent droplets clung to the frosted window at dawn.',
        cn: '黎明时分，细小微光的水珠附着在磨砂玻璃窗上。',
      },
      {
        en: 'The shoreline glowed with a soft luminescent blue under the moonlight.',
        cn: '月光下，海岸线泛着柔和而晶莹的蓝色微光。',
      },
    ],
    phrases: [
      { en: 'luminescent glow', cn: '冷光微芒' },
      { en: 'luminescent surface', cn: '微光表面' },
      { en: 'softly luminescent', cn: '柔和发光的' },
      { en: 'luminescent algae', cn: '发光藻类' },
    ],
    morphemes: [
      { text: 'lumin', meaning: '光，明亮', role: 'root' },
      { text: 'esc', meaning: '开始，逐渐', role: 'affix' },
      { text: 'ent', meaning: '…的', role: 'affix' },
    ],
    derivation:
      '拉丁词根 lumin-（光）+ 渐进后缀 -esc- + 形容词后缀 -ent → 逐渐泛出柔和微光的。',
  },
  {
    id: 'serendipity',
    name: 'serendipity',
    syllables: ['ser', 'en', 'dip', 'i', 'ty'],
    segments: [
      { t: 's', k: 'c' },
      { t: 'er', k: 'combo' },
      { t: 'e', k: 'v' },
      { t: 'n', k: 'c' },
      { t: 'd', k: 'c' },
      { t: 'i', k: 'v' },
      { t: 'p', k: 'c' },
      { t: 'i', k: 'v' },
      { t: 'ty', k: 'combo' },
    ],
    us: '/ˌserənˈdɪpəti/',
    uk: '/ˌserənˈdɪpɪti/',
    pos: 'n.',
    meaning: '意外发现珍奇事物的运气；机缘巧合；不期而遇的美好',
    examples: [
      {
        en: 'Finding that quiet café in the rain felt like pure serendipity.',
        cn: '雨中偶然邂逅那家安静的咖啡馆，宛如纯粹的机缘巧合。',
      },
      {
        en: 'Great breakthroughs often come from preparation meeting serendipity.',
        cn: '伟大的突破往往源于充分准备与不期而遇的灵感。',
      },
    ],
    phrases: [
      { en: 'pure serendipity', cn: '纯粹的机缘巧合' },
      { en: 'a moment of serendipity', cn: '意外之喜的瞬间' },
      { en: 'by serendipity', cn: '凑巧地；机缘巧合地' },
      { en: 'happy serendipity', cn: '美妙的巧合' },
    ],
    morphemes: [
      { text: 'Serendip', meaning: '锡兰古名', role: 'root' },
      { text: 'ity', meaning: '性质 / 状态', role: 'affix' },
    ],
    derivation:
      '源自波斯童话《锡兰三王子》，三位王子总能凭智慧与巧合意外发现未曾寻找的珍宝。',
  },
  {
    id: 'ephemeral',
    name: 'ephemeral',
    syllables: ['e', 'phem', 'er', 'al'],
    segments: [
      { t: 'e', k: 'v' },
      { t: 'ph', k: 'combo' },
      { t: 'e', k: 'v' },
      { t: 'm', k: 'c' },
      { t: 'er', k: 'combo' },
      { t: 'al', k: 'combo' },
    ],
    us: '/ɪˈfemərəl/',
    uk: '/ɪˈfemərəl/',
    pos: 'adj.',
    meaning: '短暂的；转瞬即逝的；朝生暮死的',
    examples: [
      {
        en: 'Morning dew is ephemeral, vanishing as soon as the sun warms the glass.',
        cn: '晨露转瞬即逝，阳光一暖玻璃便悄然消散。',
      },
      {
        en: 'She tried to capture the ephemeral colors of dusk in watercolors.',
        cn: '她试着用水彩留住黄昏转瞬即逝的色彩。',
      },
    ],
    phrases: [
      { en: 'ephemeral beauty', cn: '转瞬即逝的美' },
      { en: 'ephemeral moment', cn: '短暂的瞬间' },
      { en: 'ephemeral trend', cn: '昙花一现的潮流' },
      { en: 'ephemeral light', cn: '微瞬之光' },
    ],
    morphemes: [
      { text: 'epi', meaning: '在…之上', role: 'affix' },
      { text: 'hemera', meaning: '一天', role: 'root' },
      { text: 'al', meaning: '…的', role: 'affix' },
    ],
    derivation:
      '希腊语 epi-（在…期间）+ hemera（一天）→ 仅持续一天的，引申为短暂而珍贵的。',
  },
  {
    id: 'tranquility',
    name: 'tranquility',
    syllables: ['tran', 'quil', 'i', 'ty'],
    segments: [
      { t: 't', k: 'c' },
      { t: 'r', k: 'c' },
      { t: 'a', k: 'v' },
      { t: 'n', k: 'c' },
      { t: 'qu', k: 'combo' },
      { t: 'i', k: 'v' },
      { t: 'l', k: 'c' },
      { t: 'i', k: 'v' },
      { t: 'ty', k: 'combo' },
    ],
    us: '/træŋˈkwɪləti/',
    uk: '/træŋˈkwɪlɪti/',
    pos: 'n.',
    meaning: '宁静；安详；心境平和',
    examples: [
      {
        en: 'Soft glass textures and calm colors bring tranquility to daily study.',
        cn: '柔和的玻璃质感与沉静配色为日常学习带来宁静感。',
      },
      {
        en: 'The lake lay in absolute tranquility before the breeze arrived.',
        cn: '微风拂来之前，湖面一片绝对的宁静。',
      },
    ],
    phrases: [
      { en: 'inner tranquility', cn: '内心的宁静' },
      { en: 'sense of tranquility', cn: '宁静感' },
      { en: 'peace and tranquility', cn: '安宁祥和' },
      { en: 'disturb the tranquility', cn: '打破宁静' },
    ],
    morphemes: [
      { text: 'trans', meaning: '完全，彻底', role: 'affix' },
      { text: 'quies', meaning: '安静，休息', role: 'root' },
      { text: 'ity', meaning: '状态（名词）', role: 'affix' },
    ],
    derivation: '与 quiet（安静）同源，强调由内而外的彻底平和与沉静状态。',
  },
  {
    id: 'resonance',
    name: 'resonance',
    syllables: ['res', 'o', 'nance'],
    segments: [
      { t: 'r', k: 'c' },
      { t: 'e', k: 'v' },
      { t: 's', k: 'c' },
      { t: 'o', k: 'v' },
      { t: 'n', k: 'c' },
      { t: 'a', k: 'v' },
      { t: 'n', k: 'c' },
      { t: 'ce', k: 'combo' },
    ],
    us: '/ˈrezənəns/',
    uk: '/ˈrezənəns/',
    pos: 'n.',
    meaning: '共鸣；回响；共振',
    examples: [
      {
        en: 'Her quiet story had a deep emotional resonance with everyone in the room.',
        cn: '她轻声讲述的故事在房间里的每个人心中都激起了深沉的情感共鸣。',
      },
      {
        en: 'The cello note lingered with warm resonance across the wooden hall.',
        cn: '大提琴的音符带着温暖的回响在木质大厅中久久萦绕。',
      },
    ],
    phrases: [
      { en: 'emotional resonance', cn: '情感共鸣' },
      { en: 'cultural resonance', cn: '文化共鸣' },
      { en: 'deep resonance', cn: '深沉的回响' },
      { en: 'in resonance with', cn: '与…产生共振' },
    ],
    morphemes: [
      { text: 're', meaning: '回，再一次', role: 'affix' },
      { text: 'son', meaning: '声音', role: 'root' },
      { text: 'ance', meaning: '状态 / 性质', role: 'affix' },
    ],
    derivation:
      '拉丁词根 re-（回）+ sonare（发声）→ 声音反复回荡，引申为物理共振与心灵共鸣。',
  },
]

