/** English source messages. Keys are the contract; `bn` must provide every key. */
export const en = {
  'brand.name': 'AjkerHisab',
  'brand.tagline': 'Today’s accounts, tomorrow’s savings.',
  'common.comingSoon': 'Coming Soon',
  'common.language': 'Language',
  'common.theme.light': 'Light',
  'common.theme.dark': 'Dark',
  'common.theme.toggle': 'Toggle theme',
  'nav.dashboard': 'Dashboard',
  'nav.transactions': 'Transactions',
  'nav.accounts': 'Accounts',
  'nav.budgets': 'Budgets',
  'nav.goals': 'Savings goals',
  'nav.bills': 'Bills & subscriptions',
  'nav.debt': 'Debt & lending',
  'nav.reports': 'Reports',
  'nav.calculators': 'Calculators',
  'nav.aiConnect': 'AI Connect',
  'nav.exploreFeatures': 'Explore Features',
  'nav.settings': 'Settings',
} as const;

export type MessageKey = keyof typeof en;
