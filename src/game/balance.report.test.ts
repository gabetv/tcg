// Rapport d'équilibrage lisible : `npm run balance` → écrit refs/equilibrage.txt
// (ignoré par la suite de tests normale)
import { it } from 'vitest';
import { PROFILES, report, simulatePlayer } from './sim';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

it.runIf(env.BALANCE === '1')('rapport d’équilibrage (graine 1, jours 1-2-3-7-10-14)', async () => {
  const text = (['caisse', 'ventes'] as const)
    .flatMap((mode) =>
      PROFILES.map((p) => {
        const d = simulatePlayer(p, 14, 1, mode);
        const title = mode === 'caisse' ? 'boutique V2 : caisse qui se remplit' : 'boutique V3 : ventes aux clients, réassort à chaque passage';
        return `[${title}]\n${report(p, [d[0], d[1], d[2], d[6], d[9], d[13]])}`;
      }),
    )
    .join('\n\n');
  const fs = await import(/* @vite-ignore */ 'node:fs' as string);
  fs.writeFileSync('refs/equilibrage.txt', `${text}\n`);
});
