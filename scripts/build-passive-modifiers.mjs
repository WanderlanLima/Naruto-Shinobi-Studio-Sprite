// Gera src/data/passiveModifiers.ts a partir de dados extraídos do backup do jogo.
//
// Uso:
//   node scripts/build-passive-modifiers.mjs <combate_e_habilidades.json> <tabela FightingEffectConfig.json>
//
// Fase 1 (ver ETAPA0_SEMANTICA_EFEITOS.txt no projeto):
//   - Só entram efeitos ExertBuff cujo atributo é attack_rate_up, hp_rate_up ou crit_up.
//   - Só alvos MYSELF e FRIEND (na prática, o próprio ninja: as descrições do jogo dizem "próprio").
//   - Só sem condição e com factor1 de dois valores.
//   - Usa factor1[0] como intensidade. factor1[1] (crescimento) fica para a fase 2.
//   - Só os efeitos citados por passivas são gravados.
//
// Não importa o pacote de dados em tempo de execução: o resultado é um arquivo TypeScript estático.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// defense_rate_up fica FORA: o motor de batalha do app não usa defesa, então o efeito não existiria.
const F1_ATTRS = new Set(['attack_rate_up', 'hp_rate_up', 'crit_up']);
const F1_TARGETS = new Set(['MYSELF', 'FRIEND']);

const [, , combatePath, tabelaPath] = process.argv;
if (!combatePath || !tabelaPath) {
  console.error('Uso: node scripts/build-passive-modifiers.mjs <combate.json> <tabela.json>');
  process.exit(1);
}

const combate = JSON.parse(readFileSync(combatePath, 'utf8'));
const tabela = JSON.parse(readFileSync(tabelaPath, 'utf8'));

const usados = new Set();
for (const ninja of Object.values(combate.ninjas ?? {})) {
  for (const p of ninja.passives ?? []) {
    for (const id of p.effectIds ?? []) usados.add(id);
  }
}

const entries = [];
for (const id of [...usados].sort()) {
  const e = tabela[id];
  if (!e) continue;
  if (e.name !== 'ExertBuff') continue;
  if (!F1_ATTRS.has(e.type)) continue;
  if (!Array.isArray(e.targets) || e.targets.length !== 1 || !F1_TARGETS.has(e.targets[0])) continue;
  if (e.condition) continue;
  if (!Array.isArray(e.factor1) || e.factor1.length !== 2) continue;
  entries.push({ id, attr: e.type, valor: Number(e.factor1[0]) });
}

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '..', 'src', 'data', 'passiveModifiers.ts');

const linhas = entries.map(
  (e) => `  '${e.id}': { attr: '${e.attr}', valor: ${e.valor} },`
);

const conteudo = `// GERADO por scripts/build-passive-modifiers.mjs. Não editar à mão.
// Fonte: backup do jogo (combate_e_habilidades.json + tabela FightingEffectConfig).
// Fase 1: attack_rate_up, hp_rate_up e crit_up, com valor factor1[0].

export type PassiveModifierAttr = 'attack_rate_up' | 'hp_rate_up' | 'crit_up';

export interface PassiveModifierEntry {
  attr: PassiveModifierAttr;
  valor: number;
}

export const PASSIVE_MODIFIERS: Readonly<Record<string, PassiveModifierEntry>> = {
${linhas.join('\n')}
};
`;

writeFileSync(out, conteudo, 'utf8');
console.log(`Gravado ${out} com ${entries.length} efeitos.`);
