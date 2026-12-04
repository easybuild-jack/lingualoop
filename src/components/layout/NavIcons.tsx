import React from 'react'

/** 音标学习专属图标：/ə/ 国际音标符号（与 Lucide 线性风格保持一致） */
export function PhoneticLearnIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* 左斜杠 / */}
      <path d="M6.2 18.5 9 5.5" />
      {/* 经典音标符号 ə（schwa） */}
      <path d="M9.6 11.4c.2-1.4 1.2-2.4 2.6-2.4 1.5 0 2.5 1.1 2.5 2.7v.6H9.4c-.1 1.8.9 3.1 2.6 3.1 1.1 0 1.9-.5 2.4-1.3" />
      {/* 右斜杠 / */}
      <path d="M15.6 18.5 18.4 5.5" />
    </svg>
  )
}

/** 单词查询专属图标：厚词典 + 右下角放大镜，一眼见图知意「查词典」 */
export function DictionaryIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* 词典书脊与书页 */}
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H18a1 1 0 0 1 1 1v7.5" />
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H11" />
      <path d="M6.5 22H11" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22" />
      {/* 封面 A 字标 */}
      <path d="m8.8 11.5 2.2-5 2.2 5" />
      <path d="M9.5 10h3" />
      {/* 右下角查词放大镜 */}
      <circle cx="16.5" cy="16.5" r="3.2" />
      <path d="m21 21-2.1-2.1" />
    </svg>
  )
}
