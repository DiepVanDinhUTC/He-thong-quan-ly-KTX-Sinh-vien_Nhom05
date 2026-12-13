import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Languages } from 'lucide-react';
import { languageLocale, STUDENT_LANGUAGE_KEY, supportedLanguages, translateStudentText } from './translate';

const StudentLanguageContext = createContext({ language: 'vi', locale: 'vi-VN', t: (source, values) => translateStudentText(source, 'vi', values) });

export function StudentLanguageProvider({ children }) {
  const [language, setLanguage] = useState(() => {
    try {
      const saved = localStorage.getItem(STUDENT_LANGUAGE_KEY);
      return supportedLanguages.includes(saved) ? saved : 'vi';
    } catch { return 'vi'; }
  });
  const changeLanguage = useCallback((next) => {
    if (!supportedLanguages.includes(next)) return;
    setLanguage(next);
    try { localStorage.setItem(STUDENT_LANGUAGE_KEY, next); } catch { /* Preference remains available for this session. */ }
  }, []);
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = language;
    return () => { document.documentElement.lang = previous; };
  }, [language]);
  useEffect(() => {
    const syncLanguage = (event) => {
      if (event.key === STUDENT_LANGUAGE_KEY) setLanguage(supportedLanguages.includes(event.newValue) ? event.newValue : 'vi');
    };
    window.addEventListener('storage', syncLanguage);
    return () => window.removeEventListener('storage', syncLanguage);
  }, []);
  const t = useCallback((source, values) => translateStudentText(source, language, values), [language]);
  const value = useMemo(() => ({ language, locale: languageLocale(language), setLanguage: changeLanguage, t }), [language, changeLanguage, t]);
  return <StudentLanguageContext.Provider value={value}>{children}</StudentLanguageContext.Provider>;
}

export const useStudentLanguage = () => useContext(StudentLanguageContext);

export function StudentLanguageSelect() {
  const { language, setLanguage } = useStudentLanguage();
  return <label className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-700">
    <Languages className="h-4 w-4" aria-hidden="true" />
    <span className="sr-only">Ngôn ngữ / Language</span>
    <select aria-label="Ngôn ngữ / Language" value={language} onChange={(event) => setLanguage(event.target.value)} className="min-w-0 max-w-28 bg-transparent text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
      <option value="vi" lang="vi">Tiếng Việt</option>
      <option value="en" lang="en">English</option>
    </select>
  </label>;
}
