import { Link, useLocation } from 'react-router'
import type { Tender } from '../api'
import { money } from '../format'
import { useLanguage } from '../language'

export default function TenderRow({ tender }: { tender: Tender }) {
  const { t, language } = useLanguage()
  const { search } = useLocation()
  const { title, buyer, city, kind, value, currency, lot_count } = tender
  return (
    <li className="relative grid border-t border-rule first:border-t-0 hover:bg-tint md:grid-cols-[minmax(0,1fr)_var(--right)]">
      <div className="px-4 pt-4 md:px-6 md:pb-5">
        <h3 className="line-clamp-4 max-w-[62ch] text-[1.0625rem]/6 font-semibold xl:text-lg/6 text-pretty">
          <Link
            to={`/tender/${tender.id}`}
            state={{ search }}
            className="after:absolute after:inset-0"
          >
            {title}
          </Link>
        </h3>
        <p className="mt-1 max-w-[62ch] text-[0.9375rem]/5 text-soft">{withCity(buyer, city)}</p>
      </div>
      <div className="flex flex-wrap gap-x-4 px-4 pt-2 pb-4 text-[0.9375rem]/6 md:block md:pt-4 md:pr-5 md:text-right">
        <p className="font-semibold tabular-nums">
          {value ? (
            money(value, currency, language)
          ) : (
            <span className="font-normal text-soft">{t.list.noValue}</span>
          )}
        </p>
        {lot_count > 1 && <p className="text-soft">{t.list.lots(lot_count)}</p>}
        <p className="text-soft">{t.kinds[kind]}</p>
      </div>
    </li>
  )
}

export const withCity = (buyer: string, city: string | null) =>
  !city || buyer.toLowerCase().includes(city.toLowerCase()) ? buyer : `${buyer}, ${city}`
