'use client'

import React, { useSyncExternalStore } from 'react'
import Link from 'next/link'
import {
  type RadioItem,
  type PlayMode,
} from '@/resources/radioData'
import { useTranslateStore } from '@/store/useTranslateStore'
import { isCloudMode, subscribeCloudMode } from '@/core/cloud/config'
import { hasLocalReadingArticle } from '@/lib/readingStorage'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Repeat1,
  Shuffle,
  ArrowRight,
  Volume2,
  VolumeX,
  Maximize2,
  Disc3,
  Languages,
  BookOpen,
} from 'lucide-react'

import { RadioStudioVisualizer } from './RadioStudioVisualizer'

interface RadioMainPlayerProps {
  item: RadioItem | null
  isPlaying: boolean
  onTogglePlay: () => void
  onPrev: () => void
  onNext: () => void
  currentTime: number
  duration: number
  onSeek: (time: number) => void
  playbackRate: number
  onChangePlaybackRate: (rate: number) => void
  playMode: PlayMode
  onChangePlayMode: (mode: PlayMode) => void
  volume: number
  onChangeVolume: (vol: number) => void
  videoRef: React.RefObject<HTMLVideoElement | null>
  audioRef?: React.RefObject<HTMLAudioElement | null>
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export function RadioMainPlayer({
  item,
  isPlaying,
  onTogglePlay,
  onPrev,
  onNext,
  currentTime,
  duration,
  onSeek,
  playbackRate,
  onChangePlaybackRate,
  playMode,
  onChangePlayMode,
  volume,
  onChangeVolume,
  videoRef,
  audioRef,
}: RadioMainPlayerProps) {
  const cloudMode = useSyncExternalStore(subscribeCloudMode, isCloudMode, () => false)
  const linkedBookId = item?.translationBookId
  const hasLinkedBook = useTranslateStore((s) =>
    Boolean(linkedBookId && s.books.some((b) => b.id === linkedBookId))
  )
  const linkedArticleId = item?.readingArticleId
  const hasLinkedArticle = Boolean(
    linkedArticleId && (cloudMode || hasLocalReadingArticle(linkedArticleId))
  )

  if (!item) {
    return (
      <div className="h-96 rounded-lg border border-dashed border-border flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
        <Disc3 className="size-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm font-medium text-foreground">暂无选中的电台片段</p>
        <p className="text-xs text-muted-foreground mt-1">回到片段列表选择一个开始播放</p>
      </div>
    )
  }

  const isVideo = item.type === 'video'
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0

  const handleProgressChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newPercent = parseFloat(e.target.value)
    onSeek((newPercent / 100) * duration)
  }

  // 循环模式切换：列表循环 -> 单曲循环 -> 随机播放 -> 顺序播放
  const cyclePlayMode = () => {
    if (playMode === 'list-loop') onChangePlayMode('single-loop')
    else if (playMode === 'single-loop') onChangePlayMode('shuffle')
    else if (playMode === 'shuffle') onChangePlayMode('sequential')
    else onChangePlayMode('list-loop')
  }

  const getModeInfo = () => {
    switch (playMode) {
      case 'single-loop':
        return { icon: Repeat1, label: '单曲循环' }
      case 'list-loop':
        return { icon: Repeat, label: '列表循环' }
      case 'shuffle':
        return { icon: Shuffle, label: '随机播放' }
      case 'sequential':
        return { icon: ArrowRight, label: '顺序播放' }
    }
  }

  const modeInfo = getModeInfo()
  const ModeIcon = modeInfo.icon

  const handleToggleFullscreen = () => {
    if (videoRef.current) {
      if (document.fullscreenElement) {
        document.exitFullscreen()
      } else {
        videoRef.current.requestFullscreen?.()
      }
    }
  }

  return (
    <div className="relative space-y-4 w-full max-w-[1138px] mx-auto">
      {/* 标题 */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground leading-snug">
            {item.title}
          </h2>
          {item.isOfficial && item.description && (
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{item.description}</p>
          )}
        </div>
        {((item.translationBookId && hasLinkedBook) || (item.readingArticleId && hasLinkedArticle)) && (
          <div className="shrink-0 self-start flex items-center gap-2">
            {item.readingArticleId && hasLinkedArticle && (
              <Link
                href={`/reading?article=${encodeURIComponent(item.readingArticleId)}`}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-[14px] font-medium transition-colors"
              >
                <BookOpen className="size-4" />
                去读文章
              </Link>
            )}
            {item.translationBookId && hasLinkedBook && (
              <Link
                href={`/translate?book=${encodeURIComponent(item.translationBookId)}`}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground text-[14px] font-medium transition-colors"
              >
                <Languages className="size-4" />
                去练翻译
              </Link>
            )}
          </div>
        )}
      </div>

      {/* 超大影音主视听视窗 (Enlarged Player Screen)
          整体限宽 1138px（= 640px × 16/9）而不是给画面限高：
          aspect-video 一旦被 max-h 压扁，16:9 的视频左右就会露出黑边。
          纯音频的示波器面板不吃比例，小屏下保留最小高度。 */}
      <div className={`relative w-full aspect-video rounded-lg ${isVideo ? 'bg-black' : 'bg-card min-h-[360px] md:min-h-[460px] lg:min-h-[540px]'} border border-border overflow-hidden flex items-center justify-center group`}>
        {isVideo ? (
          /* 大屏视频播放器视图 */
          <div className="relative size-full flex items-center justify-center bg-black">
            <video
              ref={videoRef}
              src={item.src}
              poster={item.poster}
              playsInline
              onClick={onTogglePlay}
              className="size-full object-contain cursor-pointer"
            />

            {/* 视频中心播放/暂停大悬浮遮罩 */}
            <button
              onClick={onTogglePlay}
              className={`absolute size-16 rounded-full bg-black/55 text-white flex items-center justify-center transition-opacity duration-300 hover:bg-black/75 cursor-pointer ${
                isPlaying ? 'opacity-0 group-hover:opacity-100' : 'opacity-100 scale-100'
              }`}
            >
              {isPlaying ? <Pause className="size-7" /> : <Play className="size-7 ml-1 fill-current" />}
            </button>

            {/* 全屏按钮 */}
            <button
              onClick={handleToggleFullscreen}
              className="absolute right-3 bottom-3 p-2 rounded-md bg-black/55 hover:bg-black/80 text-white/90 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              title="全屏播放"
            >
              <Maximize2 className="size-5" />
            </button>
          </div>
        ) : (
          /* 纯音频模式：专业级 60FPS 电台演播室视听控制台 (Canvas 流体示波器 + 机械双针 VU 表 + 驻留峰值声谱) */
          <RadioStudioVisualizer
            item={item}
            isPlaying={isPlaying}
            onTogglePlay={onTogglePlay}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            playbackRate={playbackRate}
            audioRef={audioRef}
          />
        )}
      </div>

      {/* 底部控制中枢 (Integrated Bottom Control Deck) */}
      <div className="pt-1 space-y-3 select-none">
        {/* 1. 进度拖拽寻道条 */}
        <div className="flex items-center gap-3">
          <span className="w-11 text-right text-xs font-mono text-muted-foreground tabular-nums shrink-0">
            {formatTime(currentTime)}
          </span>
          <div className="relative flex-1 flex items-center group cursor-pointer py-1">
            <input
              type="range"
              min="0"
              max="100"
              step="0.1"
              value={progressPercent}
              onChange={handleProgressChange}
              className="w-full h-1 bg-muted rounded-full appearance-none cursor-pointer accent-primary"
            />
          </div>
          <span className="w-11 text-xs font-mono text-muted-foreground tabular-nums shrink-0">
            {formatTime(duration)}
          </span>
        </div>

        {/* 2. 核心控制按钮群落 (3列等宽网格，保证主播放大按键严格水平绝对居中) */}
        <div className="grid grid-cols-3 items-center w-full gap-2 sm:gap-4">
          {/* 左侧：播放模式与语速 */}
          <div className="flex items-center justify-start gap-2 sm:gap-2.5 min-w-0">
            <button
              onClick={cyclePlayMode}
              title={`当前模式: ${modeInfo.label}（点击切换）`}
              className={`flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs transition-colors cursor-pointer shrink-0 ${
                playMode === 'single-loop'
                  ? 'text-primary bg-primary/10'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <ModeIcon className="size-4" />
              <span className="font-medium text-xs hidden sm:inline">{modeInfo.label}</span>
            </button>

            {/* 语速微调选择 */}
            <div className="hidden md:flex items-center gap-0.5 text-xs font-mono ml-1 pl-2.5 border-l border-border">
              {[0.75, 1.0, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  onClick={() => onChangePlaybackRate(rate)}
                  className={`h-7 px-1.5 rounded-md text-[12px] font-mono transition-colors cursor-pointer ${
                    playbackRate === rate
                      ? 'bg-muted text-foreground font-medium'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          {/* 中间：主播放与切曲控制器群 (严格居中于播放器卡片正中 50% 轴线) */}
          <div className="flex items-center justify-center gap-2.5 sm:gap-3 shrink-0">
            {/* 上一首 */}
            <button
              onClick={onPrev}
              title="上一片段 ([ 键)"
              className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
            >
              <SkipBack className="size-5" />
            </button>

            {/* 播放 / 暂停 大按钮 */}
            <button
              id="radio-main-play-btn"
              onClick={onTogglePlay}
              title={isPlaying ? '暂停 (空格键)' : '播放 (空格键)'}
              className="size-11 sm:size-12 rounded-full bg-primary hover:bg-primary/90 text-primary-foreground flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {isPlaying ? (
                <Pause className="size-5 sm:size-6" />
              ) : (
                <Play className="size-5 sm:size-6 ml-0.5 fill-current" />
              )}
            </button>

            {/* 下一首 */}
            <button
              onClick={onNext}
              title="下一片段 (] 键)"
              className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
            >
              <SkipForward className="size-5" />
            </button>
          </div>

          {/* 右侧：音量调节与移动端语速 */}
          <div className="flex items-center justify-end gap-2 min-w-0">
            <button
              onClick={() => onChangeVolume(volume > 0 ? 0 : 0.8)}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
              title={volume === 0 ? '静音中，点击恢复' : '点击静音'}
            >
              {volume === 0 ? <VolumeX className="size-4 text-muted-foreground/60" /> : <Volume2 className="size-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
              className="w-14 sm:w-20 lg:w-24 h-1 bg-muted rounded-full appearance-none cursor-pointer accent-primary"
              title={`音量: ${Math.round(volume * 100)}%`}
            />
            {/* 移动端语速快速切换按钮 */}
            <button
              onClick={() => {
                const nextRate = playbackRate === 1.0 ? 1.25 : playbackRate === 1.25 ? 1.5 : playbackRate === 1.5 ? 0.75 : 1.0
                onChangePlaybackRate(nextRate)
              }}
              className="md:hidden px-2 py-0.5 rounded bg-muted/60 text-xs font-mono text-muted-foreground hover:text-foreground shrink-0"
            >
              {playbackRate}x
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
