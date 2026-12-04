import {createHash} from 'node:crypto'
import type {Page} from '@playwright/test'

/**
 * Third-party services the app calls from the browser. Tests must never touch the real network, so each one is
 * answered locally. `stubExternalServices` is applied by the shared `mock-mode` fixture, so specs get it for free.
 *
 *  - Cloudflare Turnstile (sign-up CAPTCHA): the script is replaced by an instantly-solved stub.
 *  - Have I Been Pwned (password breach check on the sign-up password step): nothing is breached unless a test says so.
 */

/** Token the stub hands to the app; assert on it if a test needs to prove the CAPTCHA step ran. */
export const TURNSTILE_TEST_TOKEN = 'e2e-turnstile-token'

const TURNSTILE_STUB = `
(function () {
  var next = 0;
  window.turnstile = {
    render: function (_el, opts) {
      var id = 'e2e-widget-' + (next++);
      setTimeout(function () { opts && opts.callback && opts.callback('${TURNSTILE_TEST_TOKEN}'); }, 0);
      return id;
    },
    remove: function () {},
    reset: function () {},
    getResponse: function () { return '${TURNSTILE_TEST_TOKEN}'; },
  };
})();
`

const PWNED_RANGE = 'https://api.pwnedpasswords.com/range/**'

/** The k-anonymity API: GET /range/<first 5 SHA-1 chars> answers `<rest of hash>:<count>` lines. */
const sha1Upper = (value: string) => createHash('sha1').update(value).digest('hex').toUpperCase()

export async function stubExternalServices(page: Page) {
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({status: 200, contentType: 'application/javascript', body: TURNSTILE_STUB}),
  )
  await page.route(PWNED_RANGE, (route) => route.fulfill({status: 200, contentType: 'text/plain', body: ''}))
}

/** Makes the breach check report `password` as seen `count` times (the sign-up form then warns and blocks). */
export async function markPasswordBreached(page: Page, password: string, count = 1234) {
  const hash = sha1Upper(password)
  const prefix = hash.slice(0, 5)
  const suffix = hash.slice(5)
  // Later routes win, so this overrides the empty default for just this prefix.
  await page.route(`https://api.pwnedpasswords.com/range/${prefix}`, (route) =>
    route.fulfill({status: 200, contentType: 'text/plain', body: `${suffix}:${count}\r\n`}),
  )
}
