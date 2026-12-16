'use client'

import React from 'react'
import { MessagesSquare, Play } from 'lucide-react'
import { useSpeakingStore } from '@/store/useSpeakingStore'

interface SpeakingLaunchButtonProps {
  scenarioId?: string
  label: string
  variant?: 'primary' | 'subtle'
  className?: string
}

export function SpeakingLaunchButton({
  scenarioId,
  label,
  variant = 'primary',
  className = '',
}: SpeakingLaunchButtonProps) {
  const open = useSpeakingStore((s) => s.open)
  const setScenario = useSpeakingStore((s) => s.setScenario)
  const backToSetup = useSpeakingStore((s) => s.backToSetup)

  const handleClick = () => {
    if (scenarioId) {
      setScenario(scenarioId)
      backToSetup()
    }
    open()
  }

  if (variant === 'subtle') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-primary/50 hover:text-primary cursor-pointer ${className}`}
      >
        <Play className="size-3.5" />
        <span>{label}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90 cursor-pointer ${className}`}
    >
      <MessagesSquare className="size-4" />
      <span>{label}</span>
    </button>
  )
}

