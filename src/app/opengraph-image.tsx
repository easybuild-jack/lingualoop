import { ImageResponse } from 'next/og'

export const alt = 'LinguaLoop — Open-Source, Local-First English Learning Loop'
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = 'image/png'

const MODULES = ['Phonetics', 'Vocabulary', 'Grammar', 'Listening', 'Reading', 'AI Speaking']

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #0E1216 0%, #131B24 60%, #0E181A 100%)',
          color: '#F3F4F6',
          fontFamily: 'sans-serif',
          position: 'relative',
        }}
      >
        {/* Top badge */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
            }}
          >
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                background: 'rgba(94, 234, 212, 0.14)',
                border: '1px solid rgba(94, 234, 212, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#5EEAD4',
                fontSize: '24px',
                fontWeight: 700,
              }}
            >
              L
            </div>
            <span style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.02em' }}>
              LinguaLoop
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '8px 18px',
              borderRadius: '999px',
              border: '1px solid rgba(94, 234, 212, 0.35)',
              background: 'rgba(94, 234, 212, 0.1)',
              color: '#5EEAD4',
              fontSize: '18px',
              fontWeight: 600,
            }}
          >
            Open-Source · Local-First
          </div>
        </div>

        {/* Center headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '960px' }}>
          <div
            style={{
              fontSize: '64px',
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
              color: '#FFFFFF',
            }}
          >
            Your Personal English Learning Loop
          </div>
          <div
            style={{
              fontSize: '26px',
              lineHeight: 1.45,
              color: '#94A3B8',
            }}
          >
            From 48 IPA phonetics and syllable spelling to bilingual reading, listening, and AI speaking.
          </div>
        </div>

        {/* Bottom module pills + domain */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {MODULES.map((label) => (
              <div
                key={label}
                style={{
                  padding: '8px 16px',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#E2E8F0',
                  fontSize: '17px',
                  fontWeight: 500,
                }}
              >
                {label}
              </div>
            ))}
          </div>

          <div style={{ fontSize: '20px', color: '#5EEAD4', fontWeight: 600 }}>
            lingualoop.com.cn
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  )
}

