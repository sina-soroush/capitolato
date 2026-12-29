import { Link } from 'react-router'
import Conversation from '../components/Conversation'
import { useLanguage } from '../language'

export default function Ask() {
  const { t } = useLanguage()
  return (
    <>
      <title>{`${t.ask.title} | Capitolato`}</title>
      <section className="cols pb-16">
        <div className="col-start-2 px-4 pt-6 md:px-6 md:pt-10">
          <Link to="/" className="link inline-block py-2">
            {t.detail.back}
          </Link>
          <h1 className="mt-4 mb-6 text-2xl/8 font-bold [font-stretch:92%] md:text-4xl/11">
            {t.ask.title}
          </h1>
          <Conversation examples={t.ask.questions} />
        </div>
      </section>
    </>
  )
}
