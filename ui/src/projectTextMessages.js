/** @fileoverview Text-editor chrome is independent of authored dialogue/export locales. */
import { getLocale } from './i18n.js';

export const textEnglish = Object.freeze({
  title: 'Dialogue texts and translations', notice: 'Edit shared text once for every consumer. Interface language is separate from the exported dialogue language. No automatic fallback or per-player localization.',
  choose: 'Choose a text…', text: 'Central text', key: 'Stable text key', values: 'Translations (locale → text JSON)',
  placeholders: 'Typed placeholders (JSON)', locales: 'Report locales (comma-separated; empty means all saved locales)',
  apply: 'Apply central text', check: 'Check translations', report: 'Translation report', usages: 'Consumers',
  valid: 'No missing translation or placeholder defect in the requested locales.', refused: 'Text action refused',
  staged: 'Text remains staged in the project JSON. Retry Apply edited project JSON; no save is claimed.',
  applied: 'Central text applied. Every consumer keeps the same reference.',
});
export const textTranslations = Object.freeze({
  fr: ['Textes de dialogue et traductions', 'Modifiez un texte partagé pour tous ses utilisateurs. La langue de l’interface est distincte de celle du dialogue exporté. Aucun repli automatique ni traduction par joueur.',
    'Choisir un texte…', 'Texte central', 'Clé stable du texte', 'Traductions (langue → texte JSON)', 'Paramètres de substitution typés (JSON)',
    'Langues à vérifier (séparées par des virgules ; vide = toutes les langues enregistrées)', 'Appliquer le texte central', 'Vérifier les traductions', 'Rapport des traductions', 'Utilisateurs du texte',
    'Aucune traduction manquante ni erreur de substitution dans les langues demandées.', 'Action sur le texte refusée',
    'Le texte reste en brouillon dans le JSON du projet. Réessayez Appliquer le JSON modifié ; aucune sauvegarde n’est annoncée.', 'Texte central appliqué. Toutes les références restent identiques.'],
  de: ['Dialogtexte und Übersetzungen', 'Gemeinsame Texte für alle Verwendungen bearbeiten. Oberflächensprache und exportierte Dialogsprache sind getrennt. Kein automatischer Rückgriff und keine Übersetzung pro Spieler.',
    'Text auswählen…', 'Zentraler Text', 'Stabiler Textschlüssel', 'Übersetzungen (Sprache → Text als JSON)', 'Typisierte Platzhalter (JSON)',
    'Zu prüfende Sprachen (kommagetrennt; leer = alle gespeicherten Sprachen)', 'Zentralen Text anwenden', 'Übersetzungen prüfen', 'Übersetzungsbericht', 'Verwendungen',
    'Keine fehlende Übersetzung oder fehlerhaften Platzhalter in den angeforderten Sprachen.', 'Textaktion abgelehnt',
    'Der Text bleibt als Entwurf im Projekt-JSON. Bearbeitetes JSON erneut anwenden; keine Speicherung wird bestätigt.', 'Zentraler Text angewendet. Alle Verweise bleiben identisch.'],
  es: ['Textos de diálogo y traducciones', 'Edite el texto compartido para todos sus usos. El idioma de la interfaz es independiente del diálogo exportado. Sin sustitución automática ni traducción por jugador.',
    'Elegir un texto…', 'Texto central', 'Clave estable del texto', 'Traducciones (idioma → texto JSON)', 'Marcadores tipados (JSON)',
    'Idiomas que comprobar (separados por comas; vacío = todos los guardados)', 'Aplicar texto central', 'Comprobar traducciones', 'Informe de traducciones', 'Usos',
    'No faltan traducciones ni hay errores de marcadores en los idiomas solicitados.', 'Acción de texto rechazada',
    'El texto sigue como borrador en el JSON del proyecto. Reintente aplicar el JSON editado; no se confirma el guardado.', 'Texto central aplicado. Todas las referencias siguen iguales.'],
  ru: ['Тексты диалогов и переводы', 'Общий текст изменяется для всех использований. Язык интерфейса отделён от языка экспортируемого диалога. Нет автоматической подстановки языка или перевода для каждого игрока.',
    'Выберите текст…', 'Общий текст', 'Стабильный ключ текста', 'Переводы (язык → текст JSON)', 'Типизированные подстановки (JSON)',
    'Языки проверки (через запятую; пусто = все сохранённые)', 'Применить общий текст', 'Проверить переводы', 'Отчёт о переводах', 'Использования',
    'В запрошенных языках нет пропущенных переводов или ошибок подстановок.', 'Операция с текстом отклонена',
    'Текст остаётся черновиком в JSON проекта. Повторите применение изменённого JSON; сохранение не подтверждено.', 'Общий текст применён. Все ссылки сохранены.'],
  ja: ['会話テキストと翻訳', '共有テキストをすべての使用箇所に対して編集します。画面の言語と書き出す会話の言語は別です。自動フォールバックやプレイヤー別の翻訳はありません。',
    'テキストを選択…', '共有テキスト', '固定テキストキー', '翻訳（言語 → テキストのJSON）', '型付きプレースホルダー（JSON）',
    '確認する言語（カンマ区切り、空欄ですべての保存済み言語）', '共有テキストを適用', '翻訳を確認', '翻訳レポート', '使用箇所',
    '指定した言語に翻訳漏れやプレースホルダーの不備はありません。', 'テキスト操作が拒否されました',
    'テキストはプロジェクトJSONの下書きに残っています。編集済みJSONの適用を再試行してください。保存済みとは表示しません。', '共有テキストを適用しました。すべての参照は同じです。'],
});
export function textMessage(key) {
  if (!Object.hasOwn(textEnglish, key)) throw new Error('TEXT_UNKNOWN_MESSAGE');
  const translated = textTranslations[getLocale()];
  return translated ? translated[Object.keys(textEnglish).indexOf(key)] : textEnglish[key];
}
