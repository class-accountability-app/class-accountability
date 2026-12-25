// Shared by the login stand-in, the runner and the tests. Everything here is
// made up and only ever used on 127.0.0.1.
export const APP_URL = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3222'
export const LOGIN_CODE = '246810'
