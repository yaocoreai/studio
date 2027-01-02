import { useState, useEffect } from 'react'
import { useLabels } from '@studio/ui'
import { useStudio, useViewLifecycle } from '@studio/sdk/react'
import { dayNumber, message, nextGreetingDelay } from './greeting-model'

function Scene({ art }: { art: string }) {
  const night = art === 'night',
    sunset = art === 'evening',
    morning = art === 'morning'
  const sky = night ? '#344363' : sunset ? '#ffbc92' : morning ? '#ffe2ac' : '#c5e6ea'
  return (
    <svg
      viewBox="0 0 360 180"
      aria-hidden="true"
      className="h-full w-full"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M117 152V85a72 72 0 01144 0v67Z" fill={sky} />
      <circle cx={sunset ? 194 : 166} cy={sunset ? 108 : 58} r="23" fill="#fff3c3" />
      {night ? (
        <>
          <circle cx="176" cy="50" r="21" fill={sky} />
          <path stroke="#fff6d7" strokeWidth="3" d="M217 50h.1M143 90h.1M196 33h.1M234 79h.1" />
        </>
      ) : (
        <path stroke="white" strokeWidth="6" opacity=".75" d="M205 68h39m-23-6h9M127 80h32" />
      )}
      <path
        fill={night ? '#606d90' : sunset ? '#da8973' : '#91bcb3'}
        d="M117 112Q148 81 190 109T261 96v56H117Z"
      />
      <path fill={night ? '#485575' : '#62958b'} d="M117 132Q154 139 208 111T261 107v45H117Z" />
      <path stroke="#fff" strokeWidth="4" opacity=".65" d="M201 17v124M117 95h144" />
      <g stroke="#455453" strokeWidth="2">
        <path
          fill="#629a77"
          d="M85 124Q40 116 47 86Q73 86 85 124ZM86 122Q69 91 86 67Q103 84 86 122ZM88 123Q87 98 117 89Q118 115 88 123Z"
        />
        <path fill="#edab81" d="M63 120h46l-6 33H69Z" />
        <path d="M64 127h43" />
        <rect x="214" y="141" width="88" height="12" rx="4" fill="#ffcb75" />
        <rect x="225" y="129" width="72" height="12" rx="4" fill="#faf1dc" />
        <path d="M235 135h61m-72 12h64" />
        {night ? (
          <>
            <path d="M268 128l29-52-34-23" strokeWidth="4" />
            <path fill="#ffc368" d="M265 55q-13-20-35 5l32 20Z" />
            <circle cx="297" cy="76" r="5" fill="#fff" />
          </>
        ) : (
          <g transform="translate(247 93)">
            <circle cx="34" cy="16" r="10" fill="#fff5df" />
            <path fill="#fff5df" d="M0 4h34v20q0 12-17 12T0 24Z" />
            <path d="M10-4q-6-6 0-12m10 9q-6-6 0-12" />
          </g>
        )}
        {art === 'day' ? (
          <>
            <path fill="#dbe2e7" d="M125 146l-8-53q-1-5 5-5h83q5 0 5 5l-8 53Z" />
            <circle cx="164" cy="117" r="5" fill="#fff" />
            <rect x="122" y="146" width="102" height="7" rx="3" fill="#fff" />
          </>
        ) : (
          <path fill="#fff9e8" d="M112 149q24-16 53-5 24-11 50 5l-50 5Z" />
        )}
      </g>
      <path
        stroke="currentColor"
        opacity=".45"
        strokeWidth="2"
        d="M34 154h296M70 47v12m-6-6h12m221 53v10m-5-5h10"
      />
    </svg>
  )
}
export default function Greeting() {
  const { config, state, set } = useStudio()
  const visible = useViewLifecycle()
  const [now, tick] = useState(() => new Date())
  useEffect(() => {
    if (!visible) return
    let timer: number | undefined
    const refresh = () => {
      clearTimeout(timer)
      if (document.hidden) return
      const current = new Date()
      tick(current)
      timer = window.setTimeout(refresh, nextGreetingDelay(current))
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [visible])
  const day = dayNumber(now)
  const visit = state.greetingVisit
  const back = visit?.day === day ? visit.back : day - visit?.day >= 7
  useEffect(() => {
    if (visit?.day !== day) set('greetingVisit', { day, back })
  }, [day, visit?.day, back, set])
  const { title, line, date, weekday, art } = message(now, config, back, useLabels())
  const dark = config.theme === 'dark'
  const image = config[dark ? 'greetingDark' : 'greetingLight']
  const background =
    config.greetingBackground === 'plain'
      ? 'var(--surface)'
      : config.greetingBackground === 'sage'
        ? dark
          ? '#192e28'
          : '#eaf5ef'
        : dark
          ? '#27252b'
          : '#fff6e7'
  return (
    <div
      className="flex min-h-[180px] items-center justify-between gap-3 rounded-lg border border-[var(--line)] px-6 sm:px-8"
      style={{ background }}
    >
      <div className="min-w-0 py-6 [overflow-wrap:anywhere]">
        <p className="text-sm opacity-70">
          {date} · {weekday}
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h2>
        <p className="mt-3 text-sm leading-relaxed opacity-80">{line}</p>
      </div>
      <div className="hidden h-44 w-2/5 max-w-[360px] shrink-0 sm:block">
        {/^data:image\/webp;base64,/.test(image) ? (
          <img alt="" src={image} className="h-full w-full object-contain py-3" />
        ) : (
          <Scene
            art={config.greetingArt && config.greetingArt !== 'auto' ? config.greetingArt : art}
          />
        )}
      </div>
    </div>
  )
}
