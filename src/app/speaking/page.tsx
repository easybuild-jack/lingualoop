import React from 'react'
import Link from 'next/link'
import { Mic, Sparkles, ShieldCheck, BookOpen, ArrowRight, Globe2 } from 'lucide-react'
import { SPEAKING_SCENARIOS, type SpeakingScenario } from '@/lib/speaking/scenarios'
import { SpeakingLaunchButton } from '@/components/speaking/SpeakingLaunchButton'
import { breadcrumbJsonLd } from '@/lib/seo'

const GROUPS: Array<SpeakingScenario['group']> = ['日常', '旅行', '职场', '考试']

const SPEAKING_FAQS = [
  {
    q: '林瓜鲁普（LinguaLoop）的 AI 英语口语陪练免费吗？',
    a: '网站本身的 AI 口语陪练功能完全免费开放，无需购买会员。你只需在设置中填入自己的大模型 / TTS / ASR API Key（BYOK 模式），即可无限次练习。',
  },
  {
    q: '支持哪些英语口语练习场景？',
    a: '内置日常闲聊、咖啡点单、问路、机场值机、酒店入住、餐厅点餐、英文面试、项目汇报、海外电话会议以及雅思口语 Part 1 / Part 2 / Part 3 等真实场景，并支持自由输入自定义话题。',
  },
  {
    q: '开口说错了会得到语法纠正和生词积累吗？',
    a: '会。每轮对话均可开启实时语法与地道表达纠正，指出原句问题并给出更自然的母语表达；对话中遇到的高频生词支持一键收藏进生词本，回到背单词与默写闭环继续巩固。',
  },
  {
    q: '我的语音和 API Key 隐私安全吗？',
    a: '所有 API Key 仅加密保存在你本地浏览器中，服务端为无状态代理、不留存任何用户密钥与对话记录。',
  },
]

const speakingFaqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: SPEAKING_FAQS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.a,
    },
  })),
}

export default function SpeakingPage() {
  const breadcrumb = breadcrumbJsonLd([
    { name: '首页', path: '/' },
    { name: 'AI 英语口语陪练', path: '/speaking' },
  ])

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-10 md:px-8 md:py-12 space-y-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(speakingFaqJsonLd).replace(/</g, '\\u003c') }}
      />

      {/* Hero */}
      <section className="rounded-2xl border border-border/70 bg-card/70 p-6 md:p-10 space-y-5">
        <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          <Mic className="size-3.5" />
          <span>AI 英语口语陪练 · 实时语音角色扮演</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground md:text-4xl">
          AI 英语口语陪练与真实场景对话
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground md:text-base">
          在林瓜鲁普（LinguaLoop），不用找外教、不怕开口尴尬。随时进入日常、旅行、英文面试、职场汇报或雅思口语真实场景，
          与 AI 口语搭子连续语音对话，获得即时语法纠错与地道表达建议，并把对话中的生词一键收入你的背单词闭环。
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <SpeakingLaunchButton label="立即打开 AI 口语陪练" />
          <Link
            href="/phonetics/learn"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-3 text-sm font-medium text-foreground transition hover:border-primary/40 hover:text-primary"
          >
            <span>先练 48 个国际音标</span>
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* Core Highlights */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-border/70 bg-card/50 p-5 space-y-2">
          <Sparkles className="size-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">即时语法纠错与润色</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            针对你说的每一句英语给出更地道的母语表达和纠错原因，告别中式英语，边聊边纠偏。
          </p>
        </div>
        <div className="rounded-xl border border-border/70 bg-card/50 p-5 space-y-2">
          <BookOpen className="size-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">生词一键融入学习闭环</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            对话中遇到的实用短语和生词可一键加入生词本，无缝衔接到自然拼读背单词与盲打默写。
          </p>
        </div>
        <div className="rounded-xl border border-border/70 bg-card/50 p-5 space-y-2">
          <ShieldCheck className="size-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">免会员 · 本地隐私优先</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            支持自定义接入主流大模型与语音引擎（BYOK），密钥仅加密保存在浏览器本地，无服务端留存。
          </p>
        </div>
      </section>

      {/* Scenarios Catalog */}
      <section className="space-y-6">
        <div className="flex items-center gap-2">
          <Globe2 className="size-5 text-primary" />
          <h2 className="text-xl font-bold text-foreground">内置口语练习场景（点击即练）</h2>
        </div>
        <div className="space-y-6">
          {GROUPS.map((group) => {
            const items = SPEAKING_SCENARIOS.filter((s) => s.group === group)
            if (items.length === 0) return null
            return (
              <div key={group} className="space-y-3">
                <h3 className="text-sm font-semibold text-muted-foreground">{group}场景</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-card/50 p-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{item.title}</span>
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                            {item.role} · {item.roleName}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{item.greeting.join(' ')}</p>
                        <p className="text-xs text-muted-foreground/80">{item.greetingZh}</p>
                      </div>
                      <div>
                        <SpeakingLaunchButton
                          scenarioId={item.id}
                          label="进入该场景对话"
                          variant="subtle"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* FAQ */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-foreground">关于 AI 练口语的常见问题</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {SPEAKING_FAQS.map((item) => (
            <div key={item.q} className="rounded-xl border border-border/70 bg-card/50 p-5 space-y-2">
              <h3 className="text-sm font-semibold text-foreground">{item.q}</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Internal Links */}
      <section className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-6 text-xs text-muted-foreground">
        <span>搭配练习效果更好：</span>
        <Link href="/learn" className="text-primary hover:underline">
          在线背单词与自然拼读
        </Link>
        <span>·</span>
        <Link href="/radio" className="text-primary hover:underline">
          英语听力磨耳朵
        </Link>
        <span>·</span>
        <Link href="/translate" className="text-primary hover:underline">
          英语句子翻译
        </Link>
        <span>·</span>
        <Link href="/dictionary" className="text-primary hover:underline">
          离线英语词典
        </Link>
      </section>
    </div>
  )
}

