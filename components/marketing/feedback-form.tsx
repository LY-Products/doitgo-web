'use client'

import { useState } from 'react'
import type { Locale } from '@/lib/i18n'
import { SOURCE_URL } from '@/lib/site/links'

const EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL
const FORM_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL

const TEXT = {
  ko: { heading: '의견 보내기', device: '기기와 브라우저', task: '하려던 작업', result: '어떤 일이 있었나요', mail: '이메일로 보내기', copy: '내용 복사', copied: '복사했습니다.', failed: '복사하지 못했습니다. 직접 선택해 복사해 주세요.', pending: '내용을 복사한 뒤 GitHub에 붙여 넣어 주세요. GitHub 계정이 필요하고, 적은 내용은 누구나 볼 수 있으니 이름이나 연락처, 문서 내용은 쓰지 마세요.', issues: 'GitHub에 남기기', form: '온라인 설문 열기' },
  en: { heading: 'Feedback form', device: 'Device and browser', task: 'What you tried to do', result: 'What happened', mail: 'Send by email', copy: 'Copy text', copied: 'Copied.', failed: "Couldn't copy. Please select and copy the text.", pending: 'Copy your text and paste it on GitHub. You need a GitHub account, and anyone can read what you post, so leave out names, contact details and document contents.', issues: 'Post on GitHub', form: 'Open the online form' },
}

export function FeedbackForm({ locale }: { locale: Locale }) {
  const t = TEXT[locale]
  const [values, setValues] = useState({ device: '', task: '', result: '' })
  const [status, setStatus] = useState('')
  const body = (['device', 'task', 'result'] as const).map((key) => `${t[key]}:\n${values[key]}`).join('\n\n')
  const button = 'inline-flex h-11 items-center rounded-[3px] border border-foreground px-4 text-[14px] font-semibold'

  return (
    <form className="mt-8 space-y-4" onSubmit={(e) => e.preventDefault()}>
      <h2 className="text-[18px] font-bold">{t.heading}</h2>
      {(['device', 'task', 'result'] as const).map((key) => (
        <label key={key} className="block text-[14px] font-semibold">
          {t[key]}
          <textarea
            rows={key === 'result' ? 4 : 2}
            maxLength={800}
            value={values[key]}
            onChange={(e) => setValues({ ...values, [key]: e.target.value })}
            className="mt-1.5 block w-full rounded-[3px] border border-input bg-background p-2.5 text-[14px] font-normal"
          />
        </label>
      ))}
      <div className="flex flex-wrap gap-2">
        {EMAIL ? (
          <a className={button} href={`mailto:${EMAIL}?subject=DOITGO%20feedback&body=${encodeURIComponent(body)}`}>{t.mail}</a>
        ) : null}
        <button
          type="button"
          className={button}
          onClick={() =>
            navigator.clipboard.writeText(body).then(
              () => setStatus(t.copied),
              () => setStatus(t.failed),
            )
          }
        >
          {t.copy}
        </button>
        {FORM_URL ? <a className={button} href={FORM_URL} rel="noopener noreferrer" target="_blank">{t.form}</a> : null}
        {!EMAIL && !FORM_URL ? <a className={button} href={`${SOURCE_URL}/issues/new`} rel="noopener noreferrer" target="_blank">{t.issues}</a> : null}
      </div>
      {!EMAIL && !FORM_URL ? <p className="text-[14px] text-muted-foreground">{t.pending}</p> : null}
      <p role="status" className="text-[14px]">{status}</p>
    </form>
  )
}
