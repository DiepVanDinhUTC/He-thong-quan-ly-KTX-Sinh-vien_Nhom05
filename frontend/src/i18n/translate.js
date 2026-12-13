import english from './studentEnglish.json';

export const STUDENT_LANGUAGE_KEY = 'ktx.student.language';
export const supportedLanguages = ['vi', 'en'];
export const languageLocale = (language) => language === 'en' ? 'en-GB' : 'vi-VN';

// Match only catalogued UI templates, preserving interpolated identifiers and values.
const templates = Object.entries(english).filter(([source]) => /\{\d+\}/.test(source)).map(([source, target]) => {
  const names = [...source.matchAll(/\{(\d+)\}/g)].map((match) => match[1]);
  const pattern = source.split(/\{\d+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)');
  return { pattern: new RegExp(`^${pattern}$`, 's'), target, names };
});

export function translateStudentText(source, language = 'vi', values = {}) {
  if (typeof source !== 'string') return source;
  let result = source;
  if (language === 'en') {
    result = Object.hasOwn(english, source) ? english[source] : source;
    if (result === source) {
      for (const template of templates) {
        const match = source.match(template.pattern);
        if (match) {
          result = template.target.replace(/\{(\d+)\}/g, (token, key) => match[template.names.indexOf(key) + 1] ?? token);
          break;
        }
      }
    }
  }
  return result.replace(/\{(\d+)\}/g, (token, key) => values[key] ?? token);
}
