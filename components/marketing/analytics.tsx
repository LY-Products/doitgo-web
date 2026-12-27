'use client'

import { useEffect } from 'react'

/** 문서를 다루는 화면. 방문 통계를 불러오지 않습니다(public/_headers의 보안 정책이 막습니다). */
export const WORK_PATH = /^\/(app|editor)(\/|$)/

/**
 * 방문 통계(Cloudflare Web Analytics)는 Cloudflare가 소개 페이지에 끼워 넣습니다. 여기서는 통계 코드를 넣지 않습니다.
 * 이미 불러온 통계 코드가 작업 화면까지 따라가지 않도록, 소개 페이지에서 작업 화면으로 갈 때는 문서를 새로 불러옵니다.
 */
export function LeaveAnalyticsBehind() {
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null
      // 화면 전환 코드보다 먼저 받아 멈추면 브라우저가 평범한 링크로 엽니다.
      if (link && link.origin === location.origin && WORK_PATH.test(link.pathname)) event.stopPropagation()
    }
    document.addEventListener('click', click, true)
    return () => document.removeEventListener('click', click, true)
  }, [])
  return null
}
