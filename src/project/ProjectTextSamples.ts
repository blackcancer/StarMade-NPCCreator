/** @fileoverview Versioned, first-party localized dialogue samples; no proprietary catalogue or per-player locale lookup. */
import { projectFromDialogue } from './NpcProject.js';
import type { ProjectIdFactory } from './NpcProject.js';
import type { NpcProject, ProjectTargets } from './ProjectTypes.js';
import { ProjectError } from './ProjectSchema.js';

export const LOCALIZED_DIALOGUE_SAMPLE = Object.freeze({ id: 'localized-welcome', version: '1.0.0', locales: ['en', 'fr', 'de', 'es', 'ru', 'ja'] as const });
export const LOCALIZED_DISPLAY_SAMPLE = Object.freeze({ id: 'localized-balance', version: '1.0.0', locales: LOCALIZED_DIALOGUE_SAMPLE.locales });
const translations = {
  en: ['Welcome, {name}. 100% ready.', 'Continue', 'You can ask another crew member.'],
  fr: ['Bienvenue, {name}. Prêt à 100%.', 'Continuer', 'Vous pouvez interroger un autre membre d’équipage.'],
  de: ['Willkommen, {name}. Zu 100% bereit.', 'Weiter', 'Du kannst ein anderes Besatzungsmitglied fragen.'],
  es: ['Bienvenido, {name}. Listo al 100%.', 'Continuar', 'Puedes preguntar a otro tripulante.'],
  ru: ['Добро пожаловать, {name}. Готово на 100%.', 'Продолжить', 'Можно спросить другого члена экипажа.'],
  ja: ['ようこそ、{name}。100%準備完了です。', '続ける', '別の乗組員にも尋ねられます。'],
};
const displayTranslations = {
  en: ['Account terminal', 'Read balance', 'Reading balance...', 'Balance: %s credits. 100%%', 'Continue', 'Balance read.'],
  fr: ['Terminal de compte', 'Consulter le solde', 'Lecture du solde…', 'Solde : %s crédits. 100%%', 'Continuer', 'Solde consulté.'],
  de: ['Kontoterminal', 'Kontostand anzeigen', 'Kontostand wird gelesen…', 'Kontostand: %s Credits. 100%%', 'Weiter', 'Kontostand gelesen.'],
  es: ['Terminal de cuenta', 'Consultar saldo', 'Consultando saldo…', 'Saldo: %s créditos. 100%%', 'Continuar', 'Saldo consultado.'],
  ru: ['Терминал счёта', 'Проверить баланс', 'Проверка баланса…', 'Баланс: %s кредитов. 100%%', 'Продолжить', 'Баланс проверен.'],
  ja: ['口座端末', '残高を確認', '残高を確認中…', '残高：%sクレジット。100%%', '続ける', '残高を確認しました。'],
};
/**
 * Build a complete sample with all six authored translations and explicit export locale.
 * Version metadata is recoverable presentation data, not an engine ABI or game asset.
 * @param targets Explicit project runtime target; never taken from installed Java.
 * @param allocate Caller-owned stable IDs.
 * @param locale One supported authored sample language, independent of interface locale.
 * @returns Detached version-one project, preserving all languages and typed native text.
 * @throws {ProjectError} Unknown sample language or invalid project target/IR.
 * @example const sample = createLocalizedDialogueSample(targets, allocate, 'fr');
 */
export function createLocalizedDialogueSample(targets: ProjectTargets, allocate: ProjectIdFactory, locale: string): NpcProject {
  if (!Object.hasOwn(translations, locale)) throw new ProjectError('PROJECT_SAMPLE_LOCALE');
  const project = projectFromDialogue({ version: 1, name: 'localized_welcome', root: 'welcome', nodes: [
    { id: 'welcome', kind: 'text', text: translations.en[0], duration: 0, choices: [{ label: translations.en[1], target: 'done' }] },
    { id: 'done', kind: 'text', text: translations.en[2], duration: 0, choices: [] },
  ] }, targets, allocate);
  return { ...project, semantics: { ...project.semantics, dialogueLocale: locale,
    texts: project.semantics.texts.map((text, index) => ({ ...text, key: LOCALIZED_DIALOGUE_SAMPLE.id + '.' + index,
      values: Object.fromEntries(Object.entries(translations).map(([language, values]) => [language, values[index]])),
      placeholders: index === 0 ? [{ name: 'name', type: 'text' as const }] : [] })) },
    presentation: { ...project.presentation, navigation: { sample: { id: LOCALIZED_DIALOGUE_SAMPLE.id, version: LOCALIZED_DIALOGUE_SAMPLE.version } } } };
}

/**
 * Build a versioned live credit observation with translated waiting/continuation controls.
 * The read uses the qualified native player port; continuing remains an explicit choice.
 * @param targets Explicit runtime target, independent of the installed reference sources.
 * @param allocate Caller-owned IDs, invoked only after locale admission.
 * @param locale Chosen authored language, never the interface locale.
 * @returns Complete project with six translations and a typed numeric observation placeholder.
 * @throws {ProjectError} Unknown language, target or malformed IR.
 * @example const sample = createLocalizedDisplaySample(targets, allocate, 'fr');
 */
export function createLocalizedDisplaySample(targets: ProjectTargets, allocate: ProjectIdFactory, locale: string): NpcProject {
  if (!Object.hasOwn(displayTranslations, locale)) throw new ProjectError('PROJECT_SAMPLE_LOCALE');
  const project = projectFromDialogue({ version: 1, name: 'localized_balance', root: 'menu', nodes: [
    { id: 'menu', kind: 'text', text: displayTranslations.en[0], duration: 0, choices: [{ label: displayTranslations.en[1], target: 'reading' }] },
    { id: 'reading', kind: 'text', text: 'Reading value...', duration: 0, choices: [],
      reactions: [{ code: 0, target: 'balance' }], display: { read: { kind: 'player-value', property: 'credits' }, transform: 'identity',
        target: 'balance', text: displayTranslations.en[3], duration: 0 } },
    { id: 'balance', kind: 'text', text: displayTranslations.en[3], duration: 0, choices: [{ label: 'Continue', target: 'done' }] },
    { id: 'done', kind: 'text', text: displayTranslations.en[5], duration: 0, choices: [] },
  ] }, targets, allocate);
  return { ...project, semantics: { ...project.semantics, dialogueLocale: locale,
    texts: project.semantics.texts.map((text, index) => ({ ...text, key: LOCALIZED_DISPLAY_SAMPLE.id + '.' + index,
      values: Object.fromEntries(Object.entries(displayTranslations).map(([language, values]) => [language, values[index]])),
      placeholders: index === 3 ? [{ name: 'value', type: 'number' as const }] : [] })) },
    presentation: { ...project.presentation, navigation: { sample: { id: LOCALIZED_DISPLAY_SAMPLE.id, version: LOCALIZED_DISPLAY_SAMPLE.version } } } };
}
