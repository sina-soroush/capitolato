import { createContext, type ReactNode, use, useEffect, useState } from 'react'
import { type Language, type Text, text } from './text'
import { remember, remembered } from './storage'

type Value = { language: Language; t: Text; switchLanguage: () => void }

const LanguageContext = createContext<Value | null>(null)

function firstLanguage(): Language {
  const saved = remembered('language')
  if (saved === 'it' || saved === 'en') return saved
  return navigator.language.startsWith('it') ? 'it' : 'en'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(firstLanguage)

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const switchLanguage = () => {
    const next = language === 'it' ? 'en' : 'it'
    remember('language', next)
    setLanguage(next)
  }

  return (
    <LanguageContext value={{ language, t: text[language], switchLanguage }}>
      {children}
    </LanguageContext>
  )
}

export function useLanguage(): Value {
  const value = use(LanguageContext)
  if (!value) throw new Error('useLanguage needs a LanguageProvider')
  return value
}
