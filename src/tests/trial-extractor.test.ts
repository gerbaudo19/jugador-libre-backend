import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTrialDeterministically,
  extractTrialFromFlyerAndCaption,
} from '../services/trial-extractor.service';

describe('🤖 EXTRACTOR INTELIGENTE DE CONVOCATORIAS (INSTAGRAM FLYER + CAPTION)', () => {
  it('Extrae categorías por año, club, ubicación, WhatsApp y email desde una descripción de Instagram', () => {
    const caption = `Club Atlético Huracán abre prueba abierta de jugadores!
Categorías 2008 a 2011 en La Quemita, Buenos Aires.
Predio: Av. Mariano Acosta 1981, CABA.
WhatsApp: +54 9 11 5555-4433 | captacion@huracan.org.ar
Traer DNI y apto físico.`;

    const res = extractTrialDeterministically(caption, 'https://www.instagram.com/p/demo/');
    const currentYear = new Date().getFullYear();

    assert.equal(res.offerType, 'prueba');
    assert.equal(res.minAge, currentYear - 2011);
    assert.equal(res.maxAge, currentYear - 2008);
    assert.equal(res.locationCountry, 'Argentina');
    assert.equal(res.contactPhone, '+5491155554433');
    assert.equal(res.contactEmail, 'captacion@huracan.org.ar');
    assert.equal(res.applicationUrl, 'https://www.instagram.com/p/demo/');
    assert.match(res.title, /Huracán/i);
  });

  it('Detecta búsquedas de Staff Técnico y categorías Sub-XX', () => {
    const caption = `Buscamos Preparador Físico para división Sub-17 en Rosario. Contrato y viáticos.`;
    const res = extractTrialDeterministically(caption);

    assert.equal(res.offerType, 'staff');
    assert.equal(res.positionSought, 'Preparador Físico');
    assert.equal(res.locationCity, 'Rosario');
    assert.equal(res.minAge, 15);
    assert.equal(res.maxAge, 17);
  });

  it('Rechaza extracción vacía sin flyer ni texto', async () => {
    await assert.rejects(
      () => extractTrialFromFlyerAndCaption({ caption: '   ' }),
      /Debes adjuntar la imagen del flyer/
    );
  });
});
