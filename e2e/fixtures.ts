/**
 * Fixture compartida de los tests e2e.
 *
 * La web carga Umami autoalojado en churflix (tailnet):
 * `<script defer src="https://churflix.tailfab51b.ts.net/script.js">`.
 * Ese servicio externo hacía inestable la suite e2e: si respondía tarde, el
 * tailnet fallaba o el servicio caía, `waitUntil: 'networkidle'` se quedaba
 * esperando y los tests fallaban con errores ajenos al código probado
 * (p. ej. `Failed to load resource: net::ERR_NETWORK_CHANGED` o timeout).
 *
 * Aquí se intercepta ese host y se responde en local con un stub no-op: la
 * página se comporta igual (`umami.track` existe y no revienta los
 * manejadores inline), pero ningún test depende de que el servicio externo
 * esté arriba. Mismo patrón que ya usa contact-form.e2e.ts con Web3Forms.
 */
import { test as base, expect } from '@playwright/test';

const UMAMI_HOST = 'churflix.tailfab51b.ts.net';

type Fixtures = {
  /** Stub local de la analítica externa; siempre activo (auto). */
  analiticaExternaStub: void;
};

export const test = base.extend<Fixtures>({
  // auto: se aplica a todos los tests sin tocar sus cuerpos.
  analiticaExternaStub: [
    async ({ page }, use) => {
      await page.route(`**${UMAMI_HOST}/**`, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/javascript; charset=utf-8',
          body: 'window.umami=window.umami||{track:function(){}};',
        }),
      );
      await use();
    },
    { auto: true },
  ],
});

export { expect };