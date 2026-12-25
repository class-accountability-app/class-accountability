// The words of app/global-error.tsx, copied from `errorPage` in messages/*.json
// (a test keeps them equal). That page is part of every page's JavaScript, so
// importing the message files there would send every student all of both.
export const GLOBAL_ERROR_TEXT = {
  ja: {
    title: 'うまく表示できませんでした',
    body: '一時的な問題かもしれません。通信の状態を確認して、もう一度お試しください。',
    retry: 'もう一度試す',
  },
  en: {
    title: "This page didn't load",
    body: 'It may be a temporary problem. Check your connection and try again.',
    retry: 'Try again',
  },
}
