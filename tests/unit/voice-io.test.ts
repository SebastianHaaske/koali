import { describe, expect, test } from 'vitest';
import type { Client } from '../../scripts/voice/client.ts';
import { confirmModel } from '../../scripts/voice/io.ts';

function clientMit(models: unknown): Client {
  return { listModels: async () => models, listVoices: async () => [], textToSpeech: async () => new Uint8Array() } as unknown as Client;
}

describe('confirmModel', () => {
  test('bekanntes Modell: kein Fehler', async () => {
    await expect(confirmModel(clientMit([{ model_id: 'eleven_v4' }]), 'eleven_v4')).resolves.toBeUndefined();
  });
  test('unbekanntes Modell: Meldung nennt die vorhandenen IDs', async () => {
    await expect(confirmModel(clientMit([{ model_id: 'eleven_v3' }]), 'eleven_v4')).rejects.toThrow(/eleven_v3/);
  });
  test('Antwort ohne Liste: klare Meldung statt "models.some is not a function"', async () => {
    await expect(confirmModel(clientMit({ detail: 'x' }), 'eleven_v4')).rejects.toThrow(/keine Modellliste/);
  });
});
