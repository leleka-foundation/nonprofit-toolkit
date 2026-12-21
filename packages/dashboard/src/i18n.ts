/**
 * English and Ukrainian text for the dashboard and its Slack previews.
 */
import type {
  Compare,
  Dimension,
  Granularity,
  Lang,
  Measure,
  Period,
} from './state'

export interface Messages {
  title: string
  subtitle: string
  periodLabel: string
  periods: Record<Period, string>
  from: string
  to: string
  apply: string
  granularityLabel: string
  granularities: Record<Granularity, string>
  compareLabel: string
  compares: Record<Compare, string>
  measureLabel: string
  measures: Record<Measure, string>
  dimensionLabel: string
  dimensions: Record<Dimension, string>
  sourcesLabel: string
  allSources: string
  sourcesSelected: (n: number) => string
  clear: string
  kpiRaised: Record<Measure, string>
  kpiGifts: string
  kpiDonors: string
  kpiAverage: string
  kpiRecurring: string
  donorsHint: string
  vs: (label: string) => string
  previousPeriod: string
  sameTimeLastYear: string
  noComparison: string
  overTime: string
  breakdownTitle: (dimension: string) => string
  share: string
  amount: string
  gifts: string
  change: string
  other: string
  none: string
  showAll: (n: number) => string
  showFewer: string
  monthsTitle: string
  monthsHint: string
  yearsTitle: string
  yearsHint: string
  month: string
  year: string
  vsPriorMonth: string
  vsLastYear: string
  vsPriorYear: string
  soFar: string
  dataTitle: string
  dataHint: string
  source: string
  loading: string
  status: string
  automatic: string
  manual: string
  current: string
  stale: string
  lastDonation: string
  lastLoaded: string
  quiet: string
  pipelineOk: (when: string) => string
  pipelineFailed: (when: string) => string
  pipelineNone: string
  unconverted: (list: string) => string
  fxFailed: string
  copyLink: string
  copied: string
  share_: string
  theme: string
  themes: { system: string; light: string; dark: string }
  language: string
  chartTable: string
  chartView: string
  tableView: string
  total: string
  noData: string
  error: string
  retry: string
  updated: (when: string) => string
  signOut: string
  sources: Record<string, string>
  channels: Record<string, string>
  recurringKinds: Record<string, string>
  sizes: Record<string, string>
  slackRaised: (amount: string) => string
}

const SOURCES_EN: Record<string, string> = {
  benevity: 'Benevity',
  check_deposits: 'Checks',
  funraise: 'Funraise',
  givebutter: 'Givebutter',
  mercury: 'Mercury (bank)',
  patreon: 'Patreon',
  paypal: 'PayPal',
  venmo: 'Venmo',
  wise: 'Wise',
}

const en: Messages = {
  title: 'Donations',
  subtitle: 'All sources, in US dollars',
  periodLabel: 'Period',
  periods: {
    last7: 'Last 7 days',
    last30: 'Last 30 days',
    last90: 'Last 90 days',
    mtd: 'Month to date',
    qtd: 'Quarter to date',
    ytd: 'Year to date',
    lastMonth: 'Last month',
    lastQuarter: 'Last quarter',
    lastYear: 'Last year',
    last12m: 'Last 12 months',
    all: 'All time',
    custom: 'Custom range',
  },
  from: 'From',
  to: 'To',
  apply: 'Apply',
  granularityLabel: 'Group by',
  granularities: {
    auto: 'Auto',
    day: 'Day',
    week: 'Week',
    month: 'Month',
    quarter: 'Quarter',
    year: 'Year',
  },
  compareLabel: 'Compare with',
  compares: {
    yoy: 'Same time last year',
    prev: 'Previous period',
    none: 'No comparison',
  },
  measureLabel: 'Amount',
  measures: { gross: 'Gross', net: 'After fees' },
  dimensionLabel: 'Break down by',
  dimensions: {
    source: 'Source',
    channel: 'Payment method',
    campaign: 'Campaign',
    recurring: 'Recurring or one-time',
    size: 'Gift size',
    currency: 'Currency',
  },
  sourcesLabel: 'Sources',
  allSources: 'All sources',
  sourcesSelected: (n) => (n === 1 ? '1 source' : `${n} sources`),
  clear: 'Show all',
  kpiRaised: { gross: 'Raised', net: 'Raised after fees' },
  kpiGifts: 'Gifts',
  kpiDonors: 'Donors',
  kpiAverage: 'Average gift',
  kpiRecurring: 'From recurring gifts',
  donorsHint: 'Counted where the source identifies the donor',
  vs: (label) => `vs ${label}`,
  previousPeriod: 'previous period',
  sameTimeLastYear: 'same time last year',
  noComparison: 'No comparison',
  overTime: 'Over time',
  breakdownTitle: (dimension) => `By ${dimension.toLowerCase()}`,
  share: 'Share',
  amount: 'Amount',
  gifts: 'Gifts',
  change: 'Change',
  other: 'Other',
  none: 'Not set',
  showAll: (n) => `Show all ${n}`,
  showFewer: 'Show fewer',
  monthsTitle: 'Month by month',
  monthsHint:
    'Each month against the month before and the same month last year, over the same days',
  yearsTitle: 'Year by year',
  yearsHint: 'This year so far is compared with the same dates last year',
  month: 'Month',
  year: 'Year',
  vsPriorMonth: 'vs prior month',
  vsLastYear: 'vs last year',
  vsPriorYear: 'vs prior year',
  soFar: 'so far',
  dataTitle: 'Data sources',
  dataHint:
    'Automatic sources load every day. Manual ones are uploaded by hand.',
  source: 'Source',
  loading: 'How it loads',
  status: 'Status',
  automatic: 'Automatic',
  manual: 'Manual',
  current: 'Up to date',
  stale: 'Out of date',
  lastDonation: 'Latest donation',
  lastLoaded: 'Last loaded',
  quiet: 'No recent donations',
  pipelineOk: (when) => `Daily load succeeded ${when}`,
  pipelineFailed: (when) => `Daily load failed ${when}`,
  pipelineNone: 'No daily load in the last 30 days',
  unconverted: (list) => `Left out, no exchange rate: ${list}`,
  fxFailed:
    'Exchange rates are unavailable, so only US dollar gifts are counted right now.',
  copyLink: 'Copy link',
  copied: 'Link copied',
  share_: 'Share',
  theme: 'Theme',
  themes: { system: 'System', light: 'Light', dark: 'Dark' },
  language: 'Language',
  chartTable: 'Chart data',
  chartView: 'Chart',
  tableView: 'Table',
  total: 'Total',
  noData: 'No donations in this period',
  error: 'The dashboard could not load its data.',
  retry: 'Try again',
  updated: (when) => `Data as of ${when}`,
  signOut: 'Sign out',
  sources: SOURCES_EN,
  channels: {
    card: 'Card',
    paypal: 'PayPal',
    venmo: 'Venmo',
    bank_transfer: 'Bank transfer',
    check: 'Check',
    cash: 'Cash',
    payroll: 'Payroll giving',
    rewards: 'Workplace rewards',
    volunteer: 'Volunteer grant',
    corporate_grant: 'Corporate grant',
    corporate_direct_donation: 'Corporate donation',
    patreon: 'Patreon',
    other_method: 'Other method',
    none: 'Not reported',
  },
  recurringKinds: {
    recurring: 'Recurring',
    one_time: 'One-time',
    unknown: 'Not reported',
  },
  sizes: {
    lt100: 'Under $100',
    '100_500': '$100 to $499',
    '500_1k': '$500 to $999',
    '1k_10k': '$1,000 to $9,999',
    '10k_plus': '$10,000 and up',
  },
  slackRaised: (amount) => `${amount} raised`,
}

const uk: Messages = {
  title: 'Пожертви',
  subtitle: 'Усі джерела, у доларах США',
  periodLabel: 'Період',
  periods: {
    last7: 'Останні 7 днів',
    last30: 'Останні 30 днів',
    last90: 'Останні 90 днів',
    mtd: 'Цей місяць',
    qtd: 'Цей квартал',
    ytd: 'Цей рік',
    lastMonth: 'Минулий місяць',
    lastQuarter: 'Минулий квартал',
    lastYear: 'Минулий рік',
    last12m: 'Останні 12 місяців',
    all: 'Увесь час',
    custom: 'Свої дати',
  },
  from: 'З',
  to: 'По',
  apply: 'Застосувати',
  granularityLabel: 'Групувати за',
  granularities: {
    auto: 'Авто',
    day: 'Днями',
    week: 'Тижнями',
    month: 'Місяцями',
    quarter: 'Кварталами',
    year: 'Роками',
  },
  compareLabel: 'Порівняти з',
  compares: {
    yoy: 'Тим самим часом торік',
    prev: 'Попереднім періодом',
    none: 'Без порівняння',
  },
  measureLabel: 'Сума',
  measures: { gross: 'Брутто', net: 'Після комісій' },
  dimensionLabel: 'Розбити за',
  dimensions: {
    source: 'Джерело',
    channel: 'Спосіб оплати',
    campaign: 'Кампанія',
    recurring: 'Регулярні чи разові',
    size: 'Розмір пожертви',
    currency: 'Валюта',
  },
  sourcesLabel: 'Джерела',
  allSources: 'Усі джерела',
  sourcesSelected: (n) => `Джерел: ${n}`,
  clear: 'Показати всі',
  kpiRaised: { gross: 'Зібрано', net: 'Зібрано після комісій' },
  kpiGifts: 'Пожертв',
  kpiDonors: 'Донорів',
  kpiAverage: 'Середня пожертва',
  kpiRecurring: 'Від регулярних пожертв',
  donorsHint: 'Враховано там, де джерело вказує донора',
  vs: (label) => `порівняно з: ${label}`,
  previousPeriod: 'попередній період',
  sameTimeLastYear: 'той самий час торік',
  noComparison: 'Без порівняння',
  overTime: 'У часі',
  breakdownTitle: (dimension) => dimension,
  share: 'Частка',
  amount: 'Сума',
  gifts: 'Пожертв',
  change: 'Зміна',
  other: 'Інше',
  none: 'Не вказано',
  showAll: (n) => `Показати всі (${n})`,
  showFewer: 'Згорнути',
  monthsTitle: 'По місяцях',
  monthsHint:
    'Кожен місяць порівняно з попереднім і з тим самим місяцем торік, за ті самі дні',
  yearsTitle: 'По роках',
  yearsHint: 'Цей рік досі порівняно з тими самими датами торік',
  month: 'Місяць',
  year: 'Рік',
  vsPriorMonth: 'до попер. місяця',
  vsLastYear: 'до торішнього',
  vsPriorYear: 'до попер. року',
  soFar: 'досі',
  dataTitle: 'Джерела даних',
  dataHint:
    'Автоматичні джерела завантажуються щодня. Ручні завантажують вручну.',
  source: 'Джерело',
  loading: 'Як завантажується',
  status: 'Стан',
  automatic: 'Автоматично',
  manual: 'Вручну',
  current: 'Актуальні',
  stale: 'Застарілі',
  lastDonation: 'Остання пожертва',
  lastLoaded: 'Завантажено',
  quiet: 'Давно немає пожертв',
  pipelineOk: (when) => `Щоденне завантаження успішне, ${when}`,
  pipelineFailed: (when) => `Щоденне завантаження не вдалося, ${when}`,
  pipelineNone: 'За останні 30 днів щоденних завантажень не було',
  unconverted: (list) => `Не враховано, немає курсу: ${list}`,
  fxFailed:
    'Курси валют недоступні, тому зараз враховано лише пожертви в доларах США.',
  copyLink: 'Копіювати посилання',
  copied: 'Посилання скопійовано',
  share_: 'Поділитися',
  theme: 'Тема',
  themes: { system: 'Системна', light: 'Світла', dark: 'Темна' },
  language: 'Мова',
  chartTable: 'Дані графіка',
  chartView: 'Графік',
  tableView: 'Таблиця',
  total: 'Разом',
  noData: 'За цей період пожертв немає',
  error: 'Не вдалося завантажити дані.',
  retry: 'Спробувати ще',
  updated: (when) => `Дані станом на ${when}`,
  signOut: 'Вийти',
  sources: { ...SOURCES_EN, check_deposits: 'Чеки', mercury: 'Mercury (банк)' },
  channels: {
    card: 'Картка',
    paypal: 'PayPal',
    venmo: 'Venmo',
    bank_transfer: 'Банківський переказ',
    check: 'Чек',
    cash: 'Готівка',
    payroll: 'Із зарплати',
    rewards: 'Корпоративні бонуси',
    volunteer: 'Грант за волонтерство',
    corporate_grant: 'Корпоративний грант',
    corporate_direct_donation: 'Корпоративна пожертва',
    patreon: 'Patreon',
    other_method: 'Інший спосіб',
    none: 'Не вказано',
  },
  recurringKinds: {
    recurring: 'Регулярні',
    one_time: 'Разові',
    unknown: 'Не вказано',
  },
  sizes: {
    lt100: 'До 100 $',
    '100_500': '100–499 $',
    '500_1k': '500–999 $',
    '1k_10k': '1 000–9 999 $',
    '10k_plus': '10 000 $ і більше',
  },
  slackRaised: (amount) => `Зібрано ${amount}`,
}

export const MESSAGES: Record<Lang, Messages> = { en, uk }

/** Pick a language from a browser language list, defaulting to English. */
export function detectLang(languages: readonly string[]): Lang {
  return languages.some((l) => l.toLowerCase().startsWith('uk')) ? 'uk' : 'en'
}

/** Human label for one key of a dimension. */
export function keyLabel(
  m: Messages,
  dimension: Dimension,
  key: string,
): string {
  if (key === 'other') return m.other
  switch (dimension) {
    case 'source':
      return m.sources[key] ?? titleCase(key)
    case 'channel':
      return m.channels[key] ?? titleCase(key)
    case 'campaign':
      return key === 'none' ? m.none : key
    case 'recurring':
      return m.recurringKinds[key] ?? key
    case 'size':
      return m.sizes[key] ?? key
    case 'currency':
      return key
  }
}

/** "check_deposits" -> "Check deposits". */
export function titleCase(key: string): string {
  const words = key.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
