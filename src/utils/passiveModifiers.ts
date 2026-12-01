import { PASSIVE_MODIFIERS } from '../data/passiveModifiers';

export interface PassiveModifierExport {
  attr: string;
  valor: number;
}

export interface PassiveModifierFields {
  /** Modificadores de atributo da fase 1 (ver scripts/build-passive-modifiers.mjs). */
  modifiers: PassiveModifierExport[];
  /**
   * true só quando TODOS os efeitos da passiva estão na fase 1.
   * Passiva parcial não é aplicada no app: senão o efeito seria incompleto.
   */
  modifiersComplete: boolean;
}

/** Resolve os efeitos de uma passiva para a exportação. Efeitos fora da fase 1 deixam a passiva incompleta. */
export function resolvePassiveModifiers(effectIds: string[] | undefined): PassiveModifierFields {
  const ids = effectIds ?? [];
  const modifiers: PassiveModifierExport[] = [];
  let complete = ids.length > 0;
  for (const id of ids) {
    const entry = PASSIVE_MODIFIERS[id];
    if (entry) {
      modifiers.push({ attr: entry.attr, valor: entry.valor });
    } else {
      complete = false;
    }
  }
  return { modifiers, modifiersComplete: complete && modifiers.length > 0 };
}
