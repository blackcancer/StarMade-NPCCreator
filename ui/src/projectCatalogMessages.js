/** Catalogue chrome, not authored dialogue strings. Every supported UI locale is explicit. */
import { getLocale } from './i18n.js';
import { catalogTranslations } from './projectCatalogTranslations.js';

export const catalogEnglish = Object.freeze({
  title: 'Private item catalogue', importTitle: 'Import authorized local configuration',
  notice: 'Only derived names, numeric IDs and availability are retained privately. No source configuration, texture, Java or game asset is stored or packaged.',
  id: 'New catalogue ID', resourceId: 'New resource ID', path: 'Private resource path', name: 'Display name',
  build: 'Exact target game build', config: 'Authorized BlockConfig.xml', types: 'Authorized BlockTypes.properties',
  setTarget: 'Explicitly set this project’s engine build to the imported target', import: 'Import private catalogue',
  catalogue: 'Catalogue', choose: 'Choose…', query: 'Search by name, key or exact numeric ID', shop: 'Require an item available in the shop',
  selected: 'Verified numeric ID — copy this value', use: 'Select this ID',
  present: 'Present', deprecated: 'Deprecated', removed: 'Removed', unknown: 'Unknown availability',
  mismatch: 'Target build differs from this project. Selection is refused; no target was silently changed.',
  untrusted: 'Searchable saved data, not independently verified here. Reimport the authorized configuration before selecting an ID.',
  trusted: 'Verified against an independent local configuration import.',
  count: 'Matches (at most 100 displayed)', refused: 'Catalogue action refused', imported: 'Private catalogue imported and stored locally.',
  staged: 'Catalogue is staged, not applied. Keep the JSON draft and use Apply edited project JSON to retry.',
  privateExport: 'This backup contains private derived catalogue data/resources. Export these bytes for your own authorized use? This is not permission to redistribute them.',
  privateImport: 'This backup contains private resources. Retain these bytes locally for your authorized use? Import does not verify catalogue provenance.',
});
export function catalogMessage(key) {
  if (!Object.hasOwn(catalogEnglish, key)) throw new Error('CATALOG_UNKNOWN_MESSAGE');
  return catalogTranslations[getLocale()]?.[key] ?? catalogEnglish[key];
}
