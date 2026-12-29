import type { Kind } from './api'

const it = {
  title: 'Gare informatiche aperte in Italia',
  skip: 'Vai alle gare',
  otherLanguage: 'English',
  toDark: 'Passa al tema scuro',
  toLight: 'Passa al tema chiaro',

  form: {
    label: 'Che gara cerchi?',
    lead: 'Cerco gare di',
    mention: 'che parlano di',
    kind: 'Tipo di lavoro',
    region: 'Regione',
    max: 'Importo',
    days: 'Tempo rimasto',
    words: 'Parole da cercare',
    anyWords: 'qualsiasi cosa',
    anyKind: 'informatica',
    anyRegion: 'in tutta Italia',
    anyValue: 'di qualsiasi importo',
    anyTime: 'con qualsiasi scadenza',
    kinds: {
      development: 'sviluppo software',
      support: 'assistenza e manutenzione',
      consulting: 'consulenza informatica',
      software: 'licenze software e SaaS',
      systems: 'server e reti',
      data: 'dati e digitalizzazione',
      services: 'servizi informatici vari',
    } satisfies Record<Kind, string>,
    inRegion: (name: string) =>
      name === 'Marche' ? 'nelle Marche' : name === 'Lazio' ? 'nel Lazio' : `in ${name}`,
    upTo: (money: string) => `fino a ${money}`,
    atLeast: (days: number) =>
      days === 7
        ? 'con almeno una settimana di tempo'
        : days < 30
          ? `con almeno ${days / 7} settimane di tempo`
          : `con almeno ${days} giorni di tempo`,
    clear: 'Ricomincia',
  },

  list: {
    loading: 'Carico le gare',
    open: (count: string) => (count === '1' ? '1 gara aperta' : `${count} gare aperte`),
    found: (count: string) => (count === '1' ? '1 gara trovata' : `${count} gare trovate`),
    updated: (date: string) => `Aggiornato il ${date}`,
    lots: (count: number) => `${count} lotti`,
    noValue: 'Importo non indicato',
    withoutValue: (count: number) =>
      count === 1
        ? 'Un’altra gara corrisponde, ma non indica l’importo.'
        : `Altre ${count} gare corrispondono, ma non indicano l’importo.`,
    anyValue: 'Mostra tutti gli importi',
    more: 'Mostra altre gare',
    nothing: 'Nessuna gara aperta corrisponde a questa ricerca.',
    nothingYet: 'Non ci sono ancora gare. Compariranno dopo la prima importazione.',
    problem: 'Le gare non si sono caricate. Controlla la connessione e riprova.',
    retry: 'Riprova',
  },

  detail: {
    back: 'Tutte le gare',
    closes: 'Scadenza',
    at: (time: string) => `ore ${time}`,
    closed: 'Chiusa',
    official: 'Titolo ufficiale',
    description: 'Descrizione',
    lots: 'Lotti',
    lot: (number: number) => `Lotto ${number}`,
    facts: 'In breve',
    place: 'Luogo',
    placeUnknown: 'Non indicato',
    kind: 'Tipo di lavoro',
    procedure: 'Procedura',
    procedures: {
      open: 'Aperta',
      restricted: 'Ristretta',
      'neg-w-call': 'Negoziata con bando',
      'neg-wo-call': 'Negoziata senza bando',
      'comp-dial': 'Dialogo competitivo',
      innovation: 'Partenariato per l’innovazione',
      'oth-single': 'Altra, a fase unica',
      'oth-mult': 'Altra, a più fasi',
    } as Record<string, string>,
    cpv: 'Codici CPV',
    published: 'Pubblicata',
    notice: 'Bando',
    value: 'Importo stimato, IVA esclusa',
    documents: 'Apri i documenti di gara',
    submission: 'Vai alla presentazione delle offerte',
    ted: 'Leggi il bando su TED',
    noDocuments: 'Il bando non dice dove sono i documenti. Cercali sul sito dell’ente.',
    notFound: 'Questa gara non c’è. Forse il link è incompleto.',
    problem: 'La gara non si è caricata. Controlla la connessione e riprova.',
  },

  kinds: {
    development: 'Sviluppo software',
    support: 'Assistenza e manutenzione',
    consulting: 'Consulenza',
    software: 'Licenze software e SaaS',
    systems: 'Server e reti',
    data: 'Dati e digitalizzazione',
    services: 'Servizi informatici',
  } satisfies Record<Kind, string>,

  regions: {
    ITC1: 'Piemonte',
    ITC2: 'Valle d’Aosta',
    ITC3: 'Liguria',
    ITC4: 'Lombardia',
    ITH1: 'provincia di Bolzano',
    ITH2: 'provincia di Trento',
    ITH3: 'Veneto',
    ITH4: 'Friuli-Venezia Giulia',
    ITH5: 'Emilia-Romagna',
    ITI1: 'Toscana',
    ITI2: 'Umbria',
    ITI3: 'Marche',
    ITI4: 'Lazio',
    ITF1: 'Abruzzo',
    ITF2: 'Molise',
    ITF3: 'Campania',
    ITF4: 'Puglia',
    ITF5: 'Basilicata',
    ITF6: 'Calabria',
    ITG1: 'Sicilia',
    ITG2: 'Sardegna',
  } as Record<string, string>,

  footer: {
    before: 'I bandi vengono da ',
    source: 'TED',
    after:
      ', © Unione europea. Capitolato non è un servizio ufficiale: fa fede il bando originale.',
    code: 'Codice su GitHub',
  },
}

export type Text = typeof it

const en: Text = {
  title: 'Open IT tenders in Italy',
  skip: 'Skip to the tenders',
  otherLanguage: 'Italiano',
  toDark: 'Switch to dark',
  toLight: 'Switch to light',

  form: {
    label: 'Which tender are you looking for?',
    lead: 'I’m looking for',
    mention: 'that mention',
    kind: 'Kind of work',
    region: 'Region',
    max: 'Value',
    days: 'Time left',
    words: 'Words to look for',
    anyWords: 'anything',
    anyKind: 'all IT tenders',
    anyRegion: 'in all of Italy',
    anyValue: 'of any value',
    anyTime: 'with any deadline',
    kinds: {
      development: 'software development tenders',
      support: 'support and maintenance tenders',
      consulting: 'IT consulting tenders',
      software: 'software licence and SaaS tenders',
      systems: 'server and network tenders',
      data: 'data and digitisation tenders',
      services: 'general IT service tenders',
    },
    inRegion: (name) => (/^(?:province|Aosta)/.test(name) ? `in the ${name}` : `in ${name}`),
    upTo: (money) => `worth up to ${money}`,
    atLeast: (days) =>
      days === 7
        ? 'with at least a week left'
        : days < 30
          ? `with at least ${days / 7} weeks left`
          : `with at least ${days} days left`,
    clear: 'Start again',
  },

  list: {
    loading: 'Loading the tenders',
    open: (count) => (count === '1' ? '1 open tender' : `${count} open tenders`),
    found: (count) => (count === '1' ? '1 tender found' : `${count} tenders found`),
    updated: (date) => `Updated ${date}`,
    lots: (count) => `${count} lots`,
    noValue: 'Value not stated',
    withoutValue: (count) =>
      count === 1
        ? 'One more tender matches but does not state its value.'
        : `${count} more tenders match but do not state their value.`,
    anyValue: 'Show every value',
    more: 'Show more tenders',
    nothing: 'No open tender matches this search.',
    nothingYet: 'There are no tenders yet. They appear after the first import.',
    problem: 'The tenders did not load. Check your connection and try again.',
    retry: 'Try again',
  },

  detail: {
    back: 'All tenders',
    closes: 'Closes',
    at: (time) => `at ${time}`,
    closed: 'Closed',
    official: 'Official title',
    description: 'Description',
    lots: 'Lots',
    lot: (number) => `Lot ${number}`,
    facts: 'At a glance',
    place: 'Place',
    placeUnknown: 'Not stated',
    kind: 'Kind of work',
    procedure: 'Procedure',
    procedures: {
      open: 'Open',
      restricted: 'Restricted',
      'neg-w-call': 'Negotiated, with a call',
      'neg-wo-call': 'Negotiated, without a call',
      'comp-dial': 'Competitive dialogue',
      innovation: 'Innovation partnership',
      'oth-single': 'Other, single stage',
      'oth-mult': 'Other, several stages',
    },
    cpv: 'CPV codes',
    published: 'Published',
    notice: 'Notice',
    value: 'Estimated value, without VAT',
    documents: 'Open the tender documents',
    submission: 'Go to where bids are sent',
    ted: 'Read the notice on TED',
    noDocuments: 'The notice does not say where the documents are. Look on the buyer’s website.',
    notFound: 'There is no such tender. The link may be incomplete.',
    problem: 'The tender did not load. Check your connection and try again.',
  },

  kinds: {
    development: 'Software development',
    support: 'Support and maintenance',
    consulting: 'Consulting',
    software: 'Software licences and SaaS',
    systems: 'Servers and networks',
    data: 'Data and digitisation',
    services: 'IT services',
  },

  regions: {
    ...it.regions,
    ITC1: 'Piedmont',
    ITC2: 'Aosta Valley',
    ITC4: 'Lombardy',
    ITH1: 'province of Bolzano',
    ITH2: 'province of Trento',
    ITI1: 'Tuscany',
    ITF4: 'Apulia',
    ITG1: 'Sicily',
    ITG2: 'Sardinia',
  },

  footer: {
    before: 'Notices come from ',
    source: 'TED',
    after:
      ', © European Union. Capitolato is not an official service: only the original notice counts.',
    code: 'Code on GitHub',
  },
}

export const text = { it, en }
export type Language = keyof typeof text
