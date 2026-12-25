import {
  DEFAULT_CRYPTO_PAIRS,
  type AssetCatalogItem,
  type DynamicTickerItem,
  type FiatRates,
  type Ticker,
} from '@nextrate/shared';

const PRIMARY_FIAT_RATES_CDN =
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json';
const FALLBACK_FIAT_RATES_CDN =
  'https://latest.currency-api.pages.dev/v1/currencies/usd.json';

const PRIMARY_FIAT_NAMES_CDN =
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies.json';
const FALLBACK_FIAT_NAMES_CDN =
  'https://latest.currency-api.pages.dev/v1/currencies.json';

interface RawCurrencyApiResponse {
  date?: string;
  usd?: Record<string, number>;
}

// 160+ active ISO-4217 world fiat currencies with symbols, flags, and search aliases
const WORLD_FIAT_META: Record<
  string,
  { name: string; symbolChar: string; flag: string; aliases: string }
> = {
  USD: { name: 'US Dollar', symbolChar: '$', flag: '🇺🇸', aliases: 'united states america dollar' },
  INR: { name: 'Indian Rupee', symbolChar: '₹', flag: '🇮🇳', aliases: 'india bharat rupee' },
  EUR: { name: 'Euro', symbolChar: '€', flag: '🇪🇺', aliases: 'europe eurozone germany france' },
  GBP: { name: 'British Pound', symbolChar: '£', flag: '🇬🇧', aliases: 'uk united kingdom sterling pound' },
  JPY: { name: 'Japanese Yen', symbolChar: '¥', flag: '🇯🇵', aliases: 'japan yen tokyo' },
  AED: { name: 'UAE Dirham', symbolChar: 'د.إ', flag: '🇦🇪', aliases: 'dubai uae emirates dirham' },
  SGD: { name: 'Singapore Dollar', symbolChar: 'S$', flag: '🇸🇬', aliases: 'singapore dollar' },
  CAD: { name: 'Canadian Dollar', symbolChar: 'C$', flag: '🇨🇦', aliases: 'canada loonie dollar' },
  AUD: { name: 'Australian Dollar', symbolChar: 'A$', flag: '🇦🇺', aliases: 'australia aussie dollar' },
  CHF: { name: 'Swiss Franc', symbolChar: 'CHF', flag: '🇨🇭', aliases: 'switzerland swiss franc' },
  CNY: { name: 'Chinese Yuan', symbolChar: '¥', flag: '🇨🇳', aliases: 'china renminbi yuan' },
  CNH: { name: 'Chinese Yuan Offshore', symbolChar: '¥', flag: '🇨🇳', aliases: 'china offshore yuan' },
  HKD: { name: 'Hong Kong Dollar', symbolChar: 'HK$', flag: '🇭🇰', aliases: 'hong kong dollar' },
  SAR: { name: 'Saudi Riyal', symbolChar: '﷼', flag: '🇸🇦', aliases: 'saudi arabia riyal' },
  QAR: { name: 'Qatari Riyal', symbolChar: '﷼', flag: '🇶🇦', aliases: 'qatar doha riyal' },
  KWD: { name: 'Kuwaiti Dinar', symbolChar: 'د.ك', flag: '🇰🇼', aliases: 'kuwait dinar' },
  BHD: { name: 'Bahraini Dinar', symbolChar: '.د.ب', flag: '🇧🇭', aliases: 'bahrain dinar' },
  OMR: { name: 'Omani Rial', symbolChar: '﷼', flag: '🇴🇲', aliases: 'oman rial' },
  KRW: { name: 'South Korean Won', symbolChar: '₩', flag: '🇰🇷', aliases: 'korea seoul won' },
  NZD: { name: 'New Zealand Dollar', symbolChar: 'NZ$', flag: '🇳🇿', aliases: 'new zealand kiwi dollar' },
  SEK: { name: 'Swedish Krona', symbolChar: 'kr', flag: '🇸🇪', aliases: 'sweden krona' },
  NOK: { name: 'Norwegian Krone', symbolChar: 'kr', flag: '🇳🇴', aliases: 'norway krone' },
  DKK: { name: 'Danish Krone', symbolChar: 'kr', flag: '🇩🇰', aliases: 'denmark krone' },
  PLN: { name: 'Polish Zloty', symbolChar: 'zł', flag: '🇵🇱', aliases: 'poland zloty' },
  CZK: { name: 'Czech Koruna', symbolChar: 'Kč', flag: '🇨🇿', aliases: 'czechia koruna' },
  HUF: { name: 'Hungarian Forint', symbolChar: 'Ft', flag: '🇭🇺', aliases: 'hungary forint' },
  RON: { name: 'Romanian Leu', symbolChar: 'lei', flag: '🇷🇴', aliases: 'romania leu' },
  BGN: { name: 'Bulgarian Lev', symbolChar: 'лв', flag: '🇧🇬', aliases: 'bulgaria lev' },
  TRY: { name: 'Turkish Lira', symbolChar: '₺', flag: '🇹🇷', aliases: 'turkey turkiye lira' },
  RUB: { name: 'Russian Ruble', symbolChar: '₽', flag: '🇷🇺', aliases: 'russia ruble' },
  UAH: { name: 'Ukrainian Hryvnia', symbolChar: '₴', flag: '🇺🇦', aliases: 'ukraine hryvnia' },
  ZAR: { name: 'South African Rand', symbolChar: 'R', flag: '🇿🇦', aliases: 'south africa rand' },
  BRL: { name: 'Brazilian Real', symbolChar: 'R$', flag: '🇧🇷', aliases: 'brazil real' },
  MXN: { name: 'Mexican Peso', symbolChar: '$', flag: '🇲🇽', aliases: 'mexico peso' },
  ARS: { name: 'Argentine Peso', symbolChar: '$', flag: '🇦🇷', aliases: 'argentina peso' },
  CLP: { name: 'Chilean Peso', symbolChar: '$', flag: '🇨🇱', aliases: 'chile peso' },
  COP: { name: 'Colombian Peso', symbolChar: '$', flag: '🇨🇴', aliases: 'colombia peso' },
  PEN: { name: 'Peruvian Sol', symbolChar: 'S/', flag: '🇵🇪', aliases: 'peru sol' },
  UYU: { name: 'Uruguayan Peso', symbolChar: '$U', flag: '🇺🇾', aliases: 'uruguay peso' },
  IDR: { name: 'Indonesian Rupiah', symbolChar: 'Rp', flag: '🇮🇩', aliases: 'indonesia rupiah' },
  MYR: { name: 'Malaysian Ringgit', symbolChar: 'RM', flag: '🇲🇾', aliases: 'malaysia ringgit' },
  THB: { name: 'Thai Baht', symbolChar: '฿', flag: '🇹🇭', aliases: 'thailand baht' },
  VND: { name: 'Vietnamese Dong', symbolChar: '₫', flag: '🇻🇳', aliases: 'vietnam dong' },
  PHP: { name: 'Philippine Peso', symbolChar: '₱', flag: '🇵🇭', aliases: 'philippines peso' },
  TWD: { name: 'New Taiwan Dollar', symbolChar: 'NT$', flag: '🇹🇼', aliases: 'taiwan dollar' },
  PKR: { name: 'Pakistani Rupee', symbolChar: '₨', flag: '🇵🇰', aliases: 'pakistan rupee' },
  BDT: { name: 'Bangladeshi Taka', symbolChar: '৳', flag: '🇧🇩', aliases: 'bangladesh taka' },
  LKR: { name: 'Sri Lankan Rupee', symbolChar: 'Rs', flag: '🇱🇰', aliases: 'sri lanka rupee' },
  NPR: { name: 'Nepalese Rupee', symbolChar: 'Rs', flag: '🇳🇵', aliases: 'nepal rupee' },
  EGP: { name: 'Egyptian Pound', symbolChar: 'E£', flag: '🇪🇬', aliases: 'egypt pound' },
  NGN: { name: 'Nigerian Naira', symbolChar: '₦', flag: '🇳🇬', aliases: 'nigeria naira' },
  KES: { name: 'Kenyan Shilling', symbolChar: 'KSh', flag: '🇰🇪', aliases: 'kenya shilling' },
  GHS: { name: 'Ghanaian Cedi', symbolChar: '₵', flag: '🇬🇭', aliases: 'ghana cedi' },
  MAD: { name: 'Moroccan Dirham', symbolChar: 'MAD', flag: '🇲🇦', aliases: 'morocco dirham' },
  TND: { name: 'Tunisian Dinar', symbolChar: 'DT', flag: '🇹🇳', aliases: 'tunisia dinar' },
  DZD: { name: 'Algerian Dinar', symbolChar: 'DA', flag: '🇩🇿', aliases: 'algeria dinar' },
  ILS: { name: 'Israeli New Shekel', symbolChar: '₪', flag: '🇮🇱', aliases: 'israel shekel' },
  JOD: { name: 'Jordanian Dinar', symbolChar: 'JD', flag: '🇯🇴', aliases: 'jordan dinar' },
  LBP: { name: 'Lebanese Pound', symbolChar: 'L£', flag: '🇱🇧', aliases: 'lebanon pound' },
  IQD: { name: 'Iraqi Dinar', symbolChar: 'IQD', flag: '🇮🇶', aliases: 'iraq dinar' },
  IRR: { name: 'Iranian Rial', symbolChar: 'IRR', flag: '🇮🇷', aliases: 'iran rial' },
  AFN: { name: 'Afghan Afghani', symbolChar: '؋', flag: '🇦🇫', aliases: 'afghanistan afghani' },
  ALL: { name: 'Albanian Lek', symbolChar: 'L', flag: '🇦🇱', aliases: 'albania lek' },
  AMD: { name: 'Armenian Dram', symbolChar: '֏', flag: '🇦🇲', aliases: 'armenia dram' },
  AOA: { name: 'Angolan Kwanza', symbolChar: 'Kz', flag: '🇦🇴', aliases: 'angola kwanza' },
  AWG: { name: 'Aruban Florin', symbolChar: 'ƒ', flag: '🇦🇼', aliases: 'aruba florin' },
  AZN: { name: 'Azerbaijani Manat', symbolChar: '₼', flag: '🇦🇿', aliases: 'azerbaijan manat' },
  BAM: { name: 'Bosnia Convertible Mark', symbolChar: 'KM', flag: '🇧🇦', aliases: 'bosnia mark' },
  BBD: { name: 'Barbadian Dollar', symbolChar: 'Bds$', flag: '🇧🇧', aliases: 'barbados dollar' },
  BIF: { name: 'Burundian Franc', symbolChar: 'FBu', flag: '🇧🇮', aliases: 'burundi franc' },
  BMD: { name: 'Bermudian Dollar', symbolChar: '$', flag: '🇧🇲', aliases: 'bermuda dollar' },
  BND: { name: 'Brunei Dollar', symbolChar: 'B$', flag: '🇧🇳', aliases: 'brunei dollar' },
  BOB: { name: 'Bolivian Boliviano', symbolChar: 'Bs', flag: '🇧🇴', aliases: 'bolivia boliviano' },
  BSD: { name: 'Bahamian Dollar', symbolChar: 'B$', flag: '🇧🇸', aliases: 'bahamas dollar' },
  BTN: { name: 'Bhutanese Ngultrum', symbolChar: 'Nu', flag: '🇧🇹', aliases: 'bhutan ngultrum' },
  BWP: { name: 'Botswana Pula', symbolChar: 'P', flag: '🇧🇼', aliases: 'botswana pula' },
  BYN: { name: 'Belarusian Ruble', symbolChar: 'Br', flag: '🇧🇾', aliases: 'belarus ruble' },
  BZD: { name: 'Belize Dollar', symbolChar: 'BZ$', flag: '🇧🇿', aliases: 'belize dollar' },
  CDF: { name: 'Congolese Franc', symbolChar: 'FC', flag: '🇨🇩', aliases: 'congo franc' },
  CRC: { name: 'Costa Rican Colon', symbolChar: '₡', flag: '🇨🇷', aliases: 'costa rica colon' },
  CUP: { name: 'Cuban Peso', symbolChar: '$', flag: '🇨🇺', aliases: 'cuba peso' },
  CVE: { name: 'Cape Verdean Escudo', symbolChar: 'Esc', flag: '🇨🇻', aliases: 'cabo verde escudo' },
  DJF: { name: 'Djiboutian Franc', symbolChar: 'Fdj', flag: '🇩🇯', aliases: 'djibouti franc' },
  DOP: { name: 'Dominican Peso', symbolChar: 'RD$', flag: '🇩🇴', aliases: 'dominican republic peso' },
  ERN: { name: 'Eritrean Nakfa', symbolChar: 'Nfk', flag: '🇪🇷', aliases: 'eritrea nakfa' },
  ETB: { name: 'Ethiopian Birr', symbolChar: 'Br', flag: '🇪🇹', aliases: 'ethiopia birr' },
  FJD: { name: 'Fijian Dollar', symbolChar: 'FJ$', flag: '🇫🇯', aliases: 'fiji dollar' },
  FKP: { name: 'Falkland Islands Pound', symbolChar: '£', flag: '🇫🇰', aliases: 'falkland pound' },
  GEL: { name: 'Georgian Lari', symbolChar: '₾', flag: '🇬🇪', aliases: 'georgia lari' },
  GIP: { name: 'Gibraltar Pound', symbolChar: '£', flag: '🇬🇮', aliases: 'gibraltar pound' },
  GMD: { name: 'Gambian Dalasi', symbolChar: 'D', flag: '🇬🇲', aliases: 'gambia dalasi' },
  GNF: { name: 'Guinean Franc', symbolChar: 'FG', flag: '🇬🇳', aliases: 'guinea franc' },
  GTQ: { name: 'Guatemalan Quetzal', symbolChar: 'Q', flag: '🇬🇹', aliases: 'guatemala quetzal' },
  GYD: { name: 'Guyanaese Dollar', symbolChar: 'G$', flag: '🇬🇾', aliases: 'guyana dollar' },
  HNL: { name: 'Honduran Lempira', symbolChar: 'L', flag: '🇭🇳', aliases: 'honduras lempira' },
  HTG: { name: 'Haitian Gourde', symbolChar: 'G', flag: '🇭🇹', aliases: 'haiti gourde' },
  ISK: { name: 'Icelandic Krona', symbolChar: 'kr', flag: '🇮🇸', aliases: 'iceland krona' },
  JMD: { name: 'Jamaican Dollar', symbolChar: 'J$', flag: '🇯🇲', aliases: 'jamaica dollar' },
  KGS: { name: 'Kyrgystani Som', symbolChar: 'с', flag: '🇰🇬', aliases: 'kyrgyzstan som' },
  KHR: { name: 'Cambodian Riel', symbolChar: '៛', flag: '🇰🇭', aliases: 'cambodia riel' },
  KMF: { name: 'Comorian Franc', symbolChar: 'CF', flag: '🇰🇲', aliases: 'comoros franc' },
  KYD: { name: 'Cayman Islands Dollar', symbolChar: 'CI$', flag: '🇰🇾', aliases: 'cayman dollar' },
  KZT: { name: 'Kazakhstani Tenge', symbolChar: '₸', flag: '🇰🇿', aliases: 'kazakhstan tenge' },
  LAK: { name: 'Laotian Kip', symbolChar: '₭', flag: '🇱🇦', aliases: 'laos kip' },
  LRD: { name: 'Liberian Dollar', symbolChar: 'L$', flag: '🇱🇷', aliases: 'liberia dollar' },
  LSL: { name: 'Lesotho Loti', symbolChar: 'L', flag: '🇱🇸', aliases: 'lesotho loti' },
  LYD: { name: 'Libyan Dinar', symbolChar: 'LD', flag: '🇱🇾', aliases: 'libya dinar' },
  MDL: { name: 'Moldovan Leu', symbolChar: 'L', flag: '🇲🇩', aliases: 'moldova leu' },
  MGA: { name: 'Malagasy Ariary', symbolChar: 'Ar', flag: '🇲🇬', aliases: 'madagascar ariary' },
  MKD: { name: 'Macedonian Denar', symbolChar: 'ден', flag: '🇲🇰', aliases: 'north macedonia denar' },
  MMK: { name: 'Myanmar Kyat', symbolChar: 'K', flag: '🇲🇲', aliases: 'myanmar burma kyat' },
  MNT: { name: 'Mongolian Tugrik', symbolChar: '₮', flag: '🇲🇳', aliases: 'mongolia tugrik' },
  MOP: { name: 'Macanese Pataca', symbolChar: 'MOP$', flag: '🇲🇴', aliases: 'macau pataca' },
  MRU: { name: 'Mauritanian Ouguiya', symbolChar: 'UM', flag: '🇲🇷', aliases: 'mauritania ouguiya' },
  MUR: { name: 'Mauritian Rupee', symbolChar: '₨', flag: '🇲🇺', aliases: 'mauritius rupee' },
  MVR: { name: 'Maldivian Rufiyaa', symbolChar: 'Rf', flag: '🇲🇻', aliases: 'maldives rufiyaa' },
  MWK: { name: 'Malawian Kwacha', symbolChar: 'MK', flag: '🇲🇼', aliases: 'malawi kwacha' },
  MZN: { name: 'Mozambican Metical', symbolChar: 'MT', flag: '🇲🇿', aliases: 'mozambique metical' },
  NAD: { name: 'Namibian Dollar', symbolChar: 'N$', flag: '🇳🇦', aliases: 'namibia dollar' },
  NIO: { name: 'Nicaraguan Cordoba', symbolChar: 'C$', flag: '🇳🇮', aliases: 'nicaragua cordoba' },
  PAB: { name: 'Panamanian Balboa', symbolChar: 'B/.', flag: '🇵🇦', aliases: 'panama balboa' },
  PGK: { name: 'Papua New Guinean Kina', symbolChar: 'K', flag: '🇵🇬', aliases: 'papua new guinea kina' },
  PYG: { name: 'Paraguayan Guarani', symbolChar: '₲', flag: '🇵🇾', aliases: 'paraguay guarani' },
  RSD: { name: 'Serbian Dinar', symbolChar: 'дин', flag: '🇷🇸', aliases: 'serbia dinar' },
  RWF: { name: 'Rwandan Franc', symbolChar: 'FRw', flag: '🇷🇼', aliases: 'rwanda franc' },
  SBD: { name: 'Solomon Islands Dollar', symbolChar: 'SI$', flag: '🇸🇧', aliases: 'solomon islands dollar' },
  SCR: { name: 'Seychellois Rupee', symbolChar: '₨', flag: '🇸🇨', aliases: 'seychelles rupee' },
  SDG: { name: 'Sudanese Pound', symbolChar: 'SDG', flag: '🇸🇩', aliases: 'sudan pound' },
  SHP: { name: 'Saint Helena Pound', symbolChar: '£', flag: '🇸🇭', aliases: 'saint helena pound' },
  SLE: { name: 'Sierra Leonean Leone', symbolChar: 'Le', flag: '🇸🇱', aliases: 'sierra leone' },
  SOS: { name: 'Somali Shilling', symbolChar: 'Sh', flag: '🇸🇴', aliases: 'somalia shilling' },
  SRD: { name: 'Surinamese Dollar', symbolChar: '$', flag: '🇸🇷', aliases: 'suriname dollar' },
  SSP: { name: 'South Sudanese Pound', symbolChar: '£', flag: '🇸🇸', aliases: 'south sudan pound' },
  STN: { name: 'Sao Tome Dobra', symbolChar: 'Db', flag: '🇸🇹', aliases: 'sao tome dobra' },
  SVC: { name: 'Salvadoran Colon', symbolChar: '$', flag: '🇸🇻', aliases: 'el salvador colon' },
  SYP: { name: 'Syrian Pound', symbolChar: '£', flag: '🇸🇾', aliases: 'syria pound' },
  SZL: { name: 'Swazi Lilangeni', symbolChar: 'L', flag: '🇸🇿', aliases: 'eswatini swaziland lilangeni' },
  TJS: { name: 'Tajikistani Somoni', symbolChar: 'SM', flag: '🇹🇯', aliases: 'tajikistan somoni' },
  TMT: { name: 'Turkmenistani Manat', symbolChar: 'T', flag: '🇹🇲', aliases: 'turkmenistan manat' },
  TOP: { name: 'Tongan Paanga', symbolChar: 'T$', flag: '🇹🇴', aliases: 'tonga paanga' },
  TTD: { name: 'Trinidad & Tobago Dollar', symbolChar: 'TT$', flag: '🇹🇹', aliases: 'trinidad tobago dollar' },
  TZS: { name: 'Tanzanian Shilling', symbolChar: 'TSh', flag: '🇹🇿', aliases: 'tanzania shilling' },
  UGX: { name: 'Ugandan Shilling', symbolChar: 'USh', flag: '🇺🇬', aliases: 'uganda shilling' },
  UZS: { name: 'Uzbekistan Som', symbolChar: 'soʻm', flag: '🇺🇿', aliases: 'uzbekistan som' },
  VES: { name: 'Venezuelan Bolivar', symbolChar: 'Bs', flag: '🇻🇪', aliases: 'venezuela bolivar' },
  VUV: { name: 'Vanuatu Vatu', symbolChar: 'VT', flag: '🇻🇺', aliases: 'vanuatu vatu' },
  WST: { name: 'Samoan Tala', symbolChar: 'WS$', flag: '🇼🇸', aliases: 'samoa tala' },
  XAF: { name: 'Central African CFA Franc', symbolChar: 'FCFA', flag: '🇨🇲', aliases: 'cfa central africa franc' },
  XCD: { name: 'East Caribbean Dollar', symbolChar: 'EC$', flag: '🇱🇨', aliases: 'caribbean dollar' },
  XOF: { name: 'West African CFA Franc', symbolChar: 'CFA', flag: '🇸🇳', aliases: 'cfa west africa franc' },
  XPF: { name: 'CFP Franc', symbolChar: '₣', flag: '🇵🇫', aliases: 'pacific polynesia franc' },
  YER: { name: 'Yemeni Rial', symbolChar: '﷼', flag: '🇾🇪', aliases: 'yemen rial' },
  ZMW: { name: 'Zambian Kwacha', symbolChar: 'ZK', flag: '🇿🇲', aliases: 'zambia kwacha' },
  ZWL: { name: 'Zimbabwean Dollar', symbolChar: 'Z$', flag: '🇿🇼', aliases: 'zimbabwe dollar' },
  ANG: { name: 'Netherlands Antillean Guilder', symbolChar: 'ƒ', flag: '🇨🇼', aliases: 'curacao sint maarten guilder' },
  CUC: { name: 'Cuban Convertible Peso', symbolChar: 'CUC$', flag: '🇨🇺', aliases: 'cuba convertible peso' },
  GGP: { name: 'Guernsey Pound', symbolChar: '£', flag: '🇬🇬', aliases: 'guernsey channel islands pound' },
  HRK: { name: 'Croatian Kuna', symbolChar: 'kn', flag: '🇭🇷', aliases: 'croatia kuna' },
  IMP: { name: 'Isle of Man Pound', symbolChar: '£', flag: '🇮🇲', aliases: 'isle of man manx pound' },
  JEP: { name: 'Jersey Pound', symbolChar: '£', flag: '🇯🇪', aliases: 'jersey channel islands pound' },
  KPW: { name: 'North Korean Won', symbolChar: '₩', flag: '🇰🇵', aliases: 'north korea won' },
  TVD: { name: 'Tuvaluan Dollar', symbolChar: 'TV$', flag: '🇹🇻', aliases: 'tuvalu dollar' },
  XCG: { name: 'Caribbean Guilder', symbolChar: 'Cg', flag: '🇸🇽', aliases: 'caribbean curacao sint maarten guilder' },
  XDR: { name: 'IMF Special Drawing Rights', symbolChar: 'SDR', flag: '🌐', aliases: 'imf special drawing rights reserve' },
  ZWG: { name: 'Zimbabwe Gold', symbolChar: 'ZiG', flag: '🇿🇼', aliases: 'zimbabwe gold zig' },
};

const METAL_META: Record<
  string,
  { name: string; symbolChar: string; flag: string; aliases: string }
> = {
  XAU: { name: 'Gold Ounce', symbolChar: 'Au', flag: '🥇', aliases: 'gold bullion precious metal troy oz xau' },
  XAG: { name: 'Silver Ounce', symbolChar: 'Ag', flag: '🥈', aliases: 'silver bullion precious metal troy oz xag' },
  XPT: { name: 'Platinum Ounce', symbolChar: 'Pt', flag: '🪙', aliases: 'platinum bullion precious metal troy oz xpt' },
  XPD: { name: 'Palladium Ounce', symbolChar: 'Pd', flag: '🪙', aliases: 'palladium bullion precious metal troy oz xpd' },
};

async function fetchWithUrls<T>(
  urls: Array<{ url: string; source: 'jsdelivr' | 'pages.dev' }>,
): Promise<{ data: T; source: 'jsdelivr' | 'pages.dev' }> {
  for (const entry of urls) {
    try {
      const res = await fetch(entry.url, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) continue;
      return { data: (await res.json()) as T, source: entry.source };
    } catch {
      // Try next fallback URL
    }
  }
  throw new Error('FIAT_CDN_UNAVAILABLE');
}

export async function fetchFiatRates(): Promise<FiatRates> {
  const todayUtc = new Date().toISOString().slice(0, 10);

  const [ratesRes, namesRes] = await Promise.all([
    fetchWithUrls<RawCurrencyApiResponse>([
      {
        url: `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${todayUtc}/v1/currencies/usd.json`,
        source: 'jsdelivr',
      },
      { url: PRIMARY_FIAT_RATES_CDN, source: 'jsdelivr' },
      { url: FALLBACK_FIAT_RATES_CDN, source: 'pages.dev' },
    ]),
    fetchWithUrls<Record<string, string>>([
      { url: PRIMARY_FIAT_NAMES_CDN, source: 'jsdelivr' },
      { url: FALLBACK_FIAT_NAMES_CDN, source: 'pages.dev' },
    ]).catch(() => ({
      data: {} as Record<string, string>,
      source: 'jsdelivr' as const,
    })),
  ]);

  if (!ratesRes.data.usd || typeof ratesRes.data.usd !== 'object') {
    throw new Error('FIAT_RATES_INVALID');
  }

  const rates: Record<string, number> = { usd: 1 };
  for (const [k, v] of Object.entries(ratesRes.data.usd)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      rates[k.toLowerCase()] = v;
    }
  }

  return {
    base: 'USD',
    date: ratesRes.data.date ?? new Date().toISOString().slice(0, 10),
    rates,
    names: namesRes.data,
    source: ratesRes.source,
    fetchedAt: Date.now(),
  };
}

export function buildAssetCatalog(params: {
  tickers: Record<string, Ticker>;
  cryptoCatalog: DynamicTickerItem[];
  fiatRates: FiatRates | null;
}): AssetCatalogItem[] {
  const items: AssetCatalogItem[] = [];
  const seenCodes = new Set<string>();

  // 1. Dynamic 250+ Crypto Coins (with fallback to default starter pairs before HTTP finishes)
  const cryptoSource: Array<{
    symbol: string;
    code: string;
    name: string;
    priceUsd: number | null;
    change24h: number | null;
    volume24h?: number;
  }> =
    params.cryptoCatalog.length > 0
      ? params.cryptoCatalog.map((c) => {
          const live = params.tickers[c.symbol];
          return {
            symbol: c.symbol,
            code: c.code,
            name: c.name,
            priceUsd: live?.price ?? c.priceUsd,
            change24h: live?.changePercent24h ?? c.change24hPercent,
            volume24h: live?.quoteVolume24h ?? c.quoteVolume24h,
          };
        })
      : DEFAULT_CRYPTO_PAIRS.map((p) => {
          const live = params.tickers[p.symbol];
          const fiatFallback = params.fiatRates?.rates[p.base.toLowerCase()];
          return {
            symbol: p.symbol,
            code: p.base,
            name: p.name,
            priceUsd:
              live?.price ??
              (fiatFallback && fiatFallback > 0 ? 1 / fiatFallback : null),
            change24h: live?.changePercent24h ?? null,
            volume24h: live?.quoteVolume24h,
          };
        });

  for (const c of cryptoSource) {
    const code = c.code.toUpperCase();
    if (seenCodes.has(code)) continue;
    seenCodes.add(code);
    items.push({
      code,
      name: c.name,
      category: 'crypto',
      symbolChar: code === 'BTC' ? '₿' : code === 'ETH' ? 'Ξ' : code.slice(0, 3),
      priceUsd: c.priceUsd,
      change24h: c.change24h,
      volume24h: c.volume24h,
      keywords: `${code.toLowerCase()} ${c.name.toLowerCase()} crypto coin token`,
    });
  }

  // 2. Precious Metals (XAU, XAG, XPT, XPD)
  for (const [code, meta] of Object.entries(METAL_META)) {
    seenCodes.add(code);
    const ratePerUsd = params.fiatRates?.rates[code.toLowerCase()];
    const officialName =
      params.fiatRates?.names?.[code.toLowerCase()]?.trim() || meta.name;
    items.push({
      code,
      name: officialName,
      category: 'metal',
      symbolChar: meta.symbolChar,
      countryFlag: meta.flag,
      priceUsd: ratePerUsd && ratePerUsd > 0 ? 1 / ratePerUsd : null,
      change24h: null,
      keywords: `${code.toLowerCase()} ${officialName.toLowerCase()} ${meta.aliases}`,
    });
  }

  // 3. Full 160+ World Fiat Currencies
  for (const [code, meta] of Object.entries(WORLD_FIAT_META)) {
    if (seenCodes.has(code)) continue;
    const ratePerUsd = params.fiatRates?.rates[code.toLowerCase()];
    if (params.fiatRates && !ratePerUsd && code !== 'USD') {
      continue;
    }
    seenCodes.add(code);
    const officialName =
      params.fiatRates?.names?.[code.toLowerCase()]?.trim() || meta.name;

    items.push({
      code,
      name: officialName,
      category: 'fiat',
      symbolChar: meta.symbolChar,
      countryFlag: meta.flag,
      priceUsd: code === 'USD' ? 1 : ratePerUsd ? 1 / ratePerUsd : null,
      change24h: null,
      keywords: `${code.toLowerCase()} ${officialName.toLowerCase()} ${meta.aliases}`,
    });
  }

  return items;
}

export function getUsdPriceForAsset(
  code: string,
  tickers: Record<string, Ticker>,
  fiatRates: FiatRates | null,
): number | null {
  const upper = code.toUpperCase();
  if (upper === 'USD' || upper === 'USDT') return 1;

  const liveUsdt = tickers[`${upper}USDT`];
  if (liveUsdt && liveUsdt.price > 0) {
    return liveUsdt.price;
  }

  const ratePerUsd = fiatRates?.rates[upper.toLowerCase()];
  if (ratePerUsd && ratePerUsd > 0) {
    return 1 / ratePerUsd;
  }

  return null;
}

export function convertUniversalAmount(params: {
  amount: number;
  fromCode: string;
  toCode: string;
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
}): { output: number | null; unitRate: number | null } {
  if (!Number.isFinite(params.amount) || params.amount < 0) {
    return { output: null, unitRate: null };
  }

  const fromUsd = getUsdPriceForAsset(
    params.fromCode,
    params.tickers,
    params.fiatRates,
  );
  const toUsd = getUsdPriceForAsset(
    params.toCode,
    params.tickers,
    params.fiatRates,
  );

  if (!fromUsd || !toUsd || toUsd <= 0) {
    return { output: null, unitRate: null };
  }

  const unitRate = fromUsd / toUsd;
  return {
    output: params.amount * unitRate,
    unitRate,
  };
}
