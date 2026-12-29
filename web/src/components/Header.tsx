import { useState } from 'react'
import { Link } from 'react-router'
import { useLanguage } from '../language'
import { remember } from '../storage'

const button = 'h-11 px-3 font-medium text-pencil underline-offset-4 hover:underline'

export default function Header() {
  const { t, language, switchLanguage } = useLanguage()
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))

  const switchTheme = () => {
    document.documentElement.classList.toggle('dark', !dark)
    remember('theme', dark ? 'light' : 'dark')
    setDark(!dark)
  }

  return (
    <header className="cols">
      <div className="col-start-2 flex items-center justify-between pt-3 pl-4 md:col-end-4 md:pt-5 md:pl-6">
        <Link to="/" className="text-2xl font-extrabold [font-stretch:75%]">
          Capitolato
        </Link>
        <div className="flex pr-1 md:pr-3">
          <button
            type="button"
            lang={language === 'it' ? 'en' : 'it'}
            onClick={switchLanguage}
            className={button}
          >
            {t.otherLanguage}
          </button>
          <button
            type="button"
            onClick={switchTheme}
            aria-label={dark ? t.toLight : t.toDark}
            className={button}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
              <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2v14a7 7 0 1 1 0-14Z" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  )
}
