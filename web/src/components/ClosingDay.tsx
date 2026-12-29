import { date, dayOf, daysUntil, inDays } from '../format'
import { useLanguage } from '../language'

/** The date in the margin. In red during the last week. */
export default function ClosingDay({ moment }: { moment: string }) {
  const { t, language } = useLanguage()
  const days = daysUntil(moment)
  const name = (options: Intl.DateTimeFormatOptions) => date(moment, language, options)
  return (
    <time
      dateTime={dayOf(moment)}
      className={`grid items-start gap-x-3 text-xs/4 md:grid-cols-[auto_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:text-sm/5 xl:grid-rows-[auto_auto_1fr] xl:gap-x-4 xl:text-base/6 ${days < 7 ? 'text-red' : ''}`}
    >
      <span className="numeral mb-2 text-[2.75rem] md:row-span-2 md:text-[4.25rem] xl:row-span-3 xl:mb-0 xl:text-[5.5rem]">
        {name({ day: 'numeric' })}
      </span>{' '}
      <span className="text-sm font-semibold xl:text-base/6">
        <span className="xl:hidden">{name({ month: 'short' })}</span>
        <span className="hidden xl:inline">{name({ month: 'long' })}</span>
      </span>{' '}
      <span className="hidden md:block">
        <span className="xl:hidden">{name({ weekday: 'short' })}</span>
        <span className="hidden xl:inline">{name({ weekday: 'long' })}</span>
      </span>{' '}
      <span className="md:col-span-2 xl:col-span-1">
        {days < 0 ? t.detail.closed : inDays(days, language)}
      </span>
    </time>
  )
}
