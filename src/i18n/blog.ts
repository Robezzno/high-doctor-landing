import type { NewsCategory, NewsLang } from '../lib/news/schema';

/**
 * Textos del blog en los 8 idiomas de la web. Viven aquí y no en
 * `src/i18n/*.json` porque son un bloque propio del blog (con las categorías);
 * TypeScript exige los 8 idiomas con todos los campos.
 */
export interface BlogStrings {
  /** Título del listado. */
  newsTitle: string;
  /** Entradilla del listado. */
  newsLead: string;
  /** Etiqueta del post destacado. */
  featuredLabel: string;
  /** Enlace "leer" de cada tarjeta. */
  readPost: string;
  /** Filtro: todas las categorías. */
  allCategories: string;
  /** Etiqueta accesible del filtro. */
  filterLabel: string;
  /** Caja de fuente original. */
  sourceTitle: string;
  sourceHint: string;
  /** Aviso fijo en los posts de salud. */
  healthNotice: string;
  /** Rótulo de la lista de la misma noticia en los otros idiomas. */
  otherLanguages: string;
  /** Pie de la foto de portada. */
  photo: string;
  /** Posts relacionados. */
  relatedTitle: string;
  relatedFallbackTitle: string;
  /** Compartir sin JS de terceros. */
  shareTitle: string;
  /** Autoría. */
  byTeam: string;
  byBot: string;
  /** Estado vacío. */
  emptyList: string;
  emptyCategory: string;
  /** Paginación. */
  paginationPrev: string;
  paginationNext: string;
  /** Migas y navegación. */
  backToBlog: string;
  /** Llamada final de cada noticia. */
  ctaTitle: string;
  ctaText: string;
  ctaJoin: string;
  ctaEvidence: string;
  rssLabel: string;
  /** Nombre de cada categoría. */
  categories: Record<NewsCategory, string>;
}

const es: BlogStrings = {
  newsTitle: 'Noticias',
  newsLead:
    'Novedades de la fundación, contexto sobre investigación y herramientas para leer la actualidad del cannabis con criterio.',
  featuredLabel: 'Destacado',
  readPost: 'Leer',
  allCategories: 'Todas',
  filterLabel: 'Filtrar por categoría',
  sourceTitle: 'Fuente original',
  sourceHint: 'Enlazamos siempre el origen de la información para que puedas comprobarla.',
  healthNotice: 'Contenido informativo, no sustituye consejo médico.',
  otherLanguages: 'Leer en otro idioma',
  photo: 'Foto',
  relatedTitle: 'Noticias relacionadas',
  relatedFallbackTitle: 'También te puede interesar',
  shareTitle: 'Compartir',
  byTeam: 'Equipo',
  byBot: 'Redacción',
  emptyList: 'Todavía no hay noticias publicadas.',
  emptyCategory: 'Todavía no hay noticias en esta categoría.',
  paginationPrev: 'Anterior',
  paginationNext: 'Siguiente',
  backToBlog: 'Todas las noticias',
  ctaTitle: 'Cannabis explicado con ciencia, sin humo',
  ctaText: 'Somos una fundación independiente: no vendemos nada. Únete a la red y sigue la evidencia con nosotros.',
  ctaJoin: 'Únete a la red',
  ctaEvidence: 'Ver qué dice la evidencia, tema a tema',
  rssLabel: 'RSS',
  categories: {
    investigacion: 'Investigación',
    salud: 'Salud',
    legislacion: 'Legislación',
    cultura: 'Cultura',
    fundacion: 'Fundación',
    eventos: 'Eventos',
  },
};

const en: BlogStrings = {
  newsTitle: 'News',
  newsLead:
    'Foundation updates, research context and tools to read cannabis coverage with a critical eye.',
  featuredLabel: 'Featured',
  readPost: 'Read',
  allCategories: 'All',
  filterLabel: 'Filter by category',
  sourceTitle: 'Original source',
  sourceHint: 'We always link the origin of the information so you can check it.',
  healthNotice: 'Informational content. This does not replace medical advice.',
  otherLanguages: 'Read in another language',
  photo: 'Photo',
  relatedTitle: 'Related news',
  relatedFallbackTitle: 'You may also like',
  shareTitle: 'Share',
  byTeam: 'Team',
  byBot: 'Newsroom',
  emptyList: 'No news published yet.',
  emptyCategory: 'No news in this category yet.',
  paginationPrev: 'Previous',
  paginationNext: 'Next',
  backToBlog: 'All news',
  ctaTitle: 'Cannabis explained with science, no smoke',
  ctaText: 'We are an independent foundation: we sell nothing. Join the network and follow the evidence with us.',
  ctaJoin: 'Join the network',
  ctaEvidence: 'See what the evidence says, topic by topic',
  rssLabel: 'RSS',
  categories: {
    investigacion: 'Research',
    salud: 'Health',
    legislacion: 'Legislation',
    cultura: 'Culture',
    fundacion: 'Foundation',
    eventos: 'Events',
  },
};

const de: BlogStrings = {
  newsTitle: 'Nachrichten',
  newsLead:
    'Neues aus der Stiftung, Hintergründe zur Forschung und Werkzeuge, um Cannabis-Nachrichten kritisch zu lesen.',
  featuredLabel: 'Hervorgehoben',
  readPost: 'Lesen',
  allCategories: 'Alle',
  filterLabel: 'Nach Kategorie filtern',
  sourceTitle: 'Originalquelle',
  sourceHint: 'Wir verlinken immer den Ursprung der Information, damit du sie überprüfen kannst.',
  healthNotice: 'Informativer Inhalt, ersetzt keine ärztliche Beratung.',
  otherLanguages: 'In einer anderen Sprache lesen',
  photo: 'Foto',
  relatedTitle: 'Ähnliche Nachrichten',
  relatedFallbackTitle: 'Das könnte dich auch interessieren',
  shareTitle: 'Teilen',
  byTeam: 'Team',
  byBot: 'Redaktion',
  emptyList: 'Noch keine Nachrichten veröffentlicht.',
  emptyCategory: 'In dieser Kategorie gibt es noch keine Nachrichten.',
  paginationPrev: 'Zurück',
  paginationNext: 'Weiter',
  backToBlog: 'Alle Nachrichten',
  rssLabel: 'RSS',
  ctaTitle: 'Cannabis wissenschaftlich erklärt, ohne Rauch',
  ctaText:
    'Wir sind eine unabhängige Stiftung: Wir verkaufen nichts. Tritt dem Netzwerk bei und verfolge mit uns die Evidenz.',
  ctaJoin: 'Dem Netzwerk beitreten',
  ctaEvidence: 'Sieh dir an, was die Evidenz sagt, Thema für Thema',
  categories: {
    investigacion: 'Forschung',
    salud: 'Gesundheit',
    legislacion: 'Gesetzgebung',
    cultura: 'Kultur',
    fundacion: 'Stiftung',
    eventos: 'Veranstaltungen',
  },
};

const fr: BlogStrings = {
  newsTitle: 'Actualités',
  newsLead:
    'Les nouvelles de la fondation, le contexte de la recherche et des outils pour lire l’actualité du cannabis avec un regard critique.',
  featuredLabel: 'À la une',
  readPost: 'Lire',
  allCategories: 'Toutes',
  filterLabel: 'Filtrer par catégorie',
  sourceTitle: 'Source originale',
  sourceHint: 'Nous citons toujours l’origine de l’information pour que vous puissiez la vérifier.',
  healthNotice: 'Contenu informatif, ne remplace pas un avis médical.',
  otherLanguages: 'Lire dans une autre langue',
  photo: 'Photo',
  relatedTitle: 'Actualités liées',
  relatedFallbackTitle: 'À lire aussi',
  shareTitle: 'Partager',
  byTeam: 'Équipe',
  byBot: 'Rédaction',
  emptyList: 'Aucune actualité publiée pour le moment.',
  emptyCategory: 'Aucune actualité dans cette catégorie pour le moment.',
  paginationPrev: 'Précédent',
  paginationNext: 'Suivant',
  backToBlog: 'Toutes les actualités',
  rssLabel: 'RSS',
  ctaTitle: 'Le cannabis expliqué par la science, sans fumée',
  ctaText:
    'Nous sommes une fondation indépendante : nous ne vendons rien. Rejoignez le réseau et suivez les preuves avec nous.',
  ctaJoin: 'Rejoindre le réseau',
  ctaEvidence: 'Voir ce que disent les preuves, sujet par sujet',
  categories: {
    investigacion: 'Recherche',
    salud: 'Santé',
    legislacion: 'Législation',
    cultura: 'Culture',
    fundacion: 'Fondation',
    eventos: 'Événements',
  },
};

const it: BlogStrings = {
  newsTitle: 'Notizie',
  newsLead:
    'Novità della fondazione, contesto sulla ricerca e strumenti per leggere l’attualità sulla cannabis con spirito critico.',
  featuredLabel: 'In evidenza',
  readPost: 'Leggi',
  allCategories: 'Tutte',
  filterLabel: 'Filtra per categoria',
  sourceTitle: 'Fonte originale',
  sourceHint: 'Indichiamo sempre l’origine dell’informazione, così puoi verificarla.',
  healthNotice: 'Contenuto informativo, non sostituisce il parere medico.',
  otherLanguages: 'Leggi in un’altra lingua',
  photo: 'Foto',
  relatedTitle: 'Notizie correlate',
  relatedFallbackTitle: 'Potrebbe interessarti anche',
  shareTitle: 'Condividi',
  byTeam: 'Team',
  byBot: 'Redazione',
  emptyList: 'Non ci sono ancora notizie pubblicate.',
  emptyCategory: 'Non ci sono ancora notizie in questa categoria.',
  paginationPrev: 'Precedente',
  paginationNext: 'Successiva',
  backToBlog: 'Tutte le notizie',
  rssLabel: 'RSS',
  ctaTitle: 'La cannabis spiegata con la scienza, senza fumo',
  ctaText:
    'Siamo una fondazione indipendente: non vendiamo nulla. Unisciti alla rete e segui le prove con noi.',
  ctaJoin: 'Unisciti alla rete',
  ctaEvidence: 'Scopri cosa dicono le prove, tema per tema',
  categories: {
    investigacion: 'Ricerca',
    salud: 'Salute',
    legislacion: 'Legislazione',
    cultura: 'Cultura',
    fundacion: 'Fondazione',
    eventos: 'Eventi',
  },
};

const pt: BlogStrings = {
  newsTitle: 'Notícias',
  newsLead:
    'Novidades da fundação, contexto sobre a investigação e ferramentas para ler a atualidade da canábis com espírito crítico.',
  featuredLabel: 'Destaque',
  readPost: 'Ler',
  allCategories: 'Todas',
  filterLabel: 'Filtrar por categoria',
  sourceTitle: 'Fonte original',
  sourceHint: 'Indicamos sempre a origem da informação para que a possa verificar.',
  healthNotice: 'Conteúdo informativo, não substitui aconselhamento médico.',
  otherLanguages: 'Ler noutra língua',
  photo: 'Foto',
  relatedTitle: 'Notícias relacionadas',
  relatedFallbackTitle: 'Também pode interessar-lhe',
  shareTitle: 'Partilhar',
  byTeam: 'Equipa',
  byBot: 'Redação',
  emptyList: 'Ainda não há notícias publicadas.',
  emptyCategory: 'Ainda não há notícias nesta categoria.',
  paginationPrev: 'Anterior',
  paginationNext: 'Seguinte',
  backToBlog: 'Todas as notícias',
  rssLabel: 'RSS',
  ctaTitle: 'A canábis explicada com ciência, sem fumo',
  ctaText:
    'Somos uma fundação independente: não vendemos nada. Junte-se à rede e acompanhe a evidência connosco.',
  ctaJoin: 'Junte-se à rede',
  ctaEvidence: 'Ver o que diz a evidência, tema a tema',
  categories: {
    investigacion: 'Investigação',
    salud: 'Saúde',
    legislacion: 'Legislação',
    cultura: 'Cultura',
    fundacion: 'Fundação',
    eventos: 'Eventos',
  },
};

const nl: BlogStrings = {
  newsTitle: 'Nieuws',
  newsLead:
    'Nieuws van de stichting, context bij onderzoek en hulpmiddelen om cannabisnieuws kritisch te lezen.',
  featuredLabel: 'Uitgelicht',
  readPost: 'Lezen',
  allCategories: 'Alle',
  filterLabel: 'Filteren op categorie',
  sourceTitle: 'Oorspronkelijke bron',
  sourceHint: 'We linken altijd naar de herkomst van de informatie, zodat je die kunt controleren.',
  healthNotice: 'Informatieve inhoud, geen vervanging voor medisch advies.',
  otherLanguages: 'Lezen in een andere taal',
  photo: 'Foto',
  relatedTitle: 'Gerelateerd nieuws',
  relatedFallbackTitle: 'Misschien ook interessant',
  shareTitle: 'Delen',
  byTeam: 'Team',
  byBot: 'Redactie',
  emptyList: 'Er is nog geen nieuws gepubliceerd.',
  emptyCategory: 'Er is nog geen nieuws in deze categorie.',
  paginationPrev: 'Vorige',
  paginationNext: 'Volgende',
  backToBlog: 'Al het nieuws',
  rssLabel: 'RSS',
  ctaTitle: 'Cannabis uitgelegd met wetenschap, zonder rook',
  ctaText:
    'We zijn een onafhankelijke stichting: we verkopen niets. Word lid van het netwerk en volg het bewijs met ons.',
  ctaJoin: 'Word lid van het netwerk',
  ctaEvidence: 'Bekijk wat het bewijs zegt, onderwerp per onderwerp',
  categories: {
    investigacion: 'Onderzoek',
    salud: 'Gezondheid',
    legislacion: 'Wetgeving',
    cultura: 'Cultuur',
    fundacion: 'Stichting',
    eventos: 'Evenementen',
  },
};

const pl: BlogStrings = {
  newsTitle: 'Aktualności',
  newsLead:
    'Wiadomości z fundacji, kontekst badań i narzędzia do krytycznego czytania doniesień o konopiach.',
  featuredLabel: 'Wyróżnione',
  readPost: 'Czytaj',
  allCategories: 'Wszystkie',
  filterLabel: 'Filtruj według kategorii',
  sourceTitle: 'Źródło',
  sourceHint: 'Zawsze podajemy źródło informacji, żebyś mógł je sprawdzić.',
  healthNotice: 'Treść informacyjna, nie zastępuje porady lekarskiej.',
  otherLanguages: 'Czytaj w innym języku',
  photo: 'Zdjęcie',
  relatedTitle: 'Powiązane wiadomości',
  relatedFallbackTitle: 'Może cię też zainteresować',
  shareTitle: 'Udostępnij',
  byTeam: 'Zespół',
  byBot: 'Redakcja',
  emptyList: 'Nie opublikowano jeszcze żadnych wiadomości.',
  emptyCategory: 'W tej kategorii nie ma jeszcze wiadomości.',
  paginationPrev: 'Poprzednia',
  paginationNext: 'Następna',
  backToBlog: 'Wszystkie wiadomości',
  rssLabel: 'RSS',
  ctaTitle: 'Konopie wyjaśnione nauką, bez dymu',
  ctaText:
    'Jesteśmy niezależną fundacją: niczego nie sprzedajemy. Dołącz do sieci i śledź z nami dowody naukowe.',
  ctaJoin: 'Dołącz do sieci',
  ctaEvidence: 'Zobacz, co mówią dowody, temat po temacie',
  categories: {
    investigacion: 'Badania',
    salud: 'Zdrowie',
    legislacion: 'Prawo',
    cultura: 'Kultura',
    fundacion: 'Fundacja',
    eventos: 'Wydarzenia',
  },
};

const blogStrings: Record<NewsLang, BlogStrings> = { en, es, de, fr, it, pt, nl, pl };

/** Textos del blog para un idioma. */
export function blogT(lang: NewsLang): BlogStrings {
  return blogStrings[lang];
}
