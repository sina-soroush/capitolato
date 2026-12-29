import { useLanguage } from '../language'

export default function Footer() {
  const { footer } = useLanguage().t
  return (
    <footer className="cols border-t border-rule text-sm text-soft">
      <div className="col-start-2 max-w-[70ch] px-4 py-8 md:px-6">
        <p>
          {footer.before}
          <a href="https://ted.europa.eu" className="text-pencil underline">
            {footer.source}
          </a>
          {footer.after}
        </p>
        <p className="mt-2">
          <a href="https://github.com/sina-soroush/capitolato" className="text-pencil underline">
            {footer.code}
          </a>
        </p>
      </div>
    </footer>
  )
}
