# Student portal languages

The student portal, sign-in and password recovery screens use `StudentLanguageProvider`.
Other screens keep Vietnamese by default. `useStudentLanguage()` exposes `t`, `locale`,
`language` and `setLanguage`. Switching languages updates the mounted screens without
resetting form state. The preference is saved in `localStorage` under
`ktx.student.language` (`vi` or `en`).

Add Vietnamese UI text and its English translation to `studentEnglish.json`, then render
it with `t('Vietnamese source text')`. Use numbered placeholders for variable text:
`t('Phòng {0} · {1}', { 0: roomNumber, 1: buildingName })`.

Translate status and catalog labels when displaying them. Keep API codes, identifiers,
names, user input and staff-authored content unchanged. Unknown server text falls back
to its original content; add a catalog entry for server-generated messages that need
an English version. Dates and numbers use the selected locale; currency remains VND.

Run the rendering and translation checks from the repository root:

```sh
node --test frontend/test/studentLanguage.test.cjs
```
