import { describe, it } from 'node:test';
import assert from 'node:assert';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { AdRepository } from '../repositories/ad.repository';
import { createAdRouter } from '../routes/ad.routes';
import { StorageService } from '../services/storage.service';
import { ENV } from '../config/env';

function makePngBuffer(width: number, height: number): Buffer {
  // Mínimo buffer PNG con header IHDR válido (bytes 16..23 contienen width y height BE)
  const buf = Buffer.alloc(32);
  buf.writeUInt8(0x89, 0);
  buf.write('PNG\r\n\x1a\n', 1, 'binary');
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf.writeUInt8(8, 24);
  buf.writeUInt8(2, 25);
  return buf;
}

describe('📢 RED PUBLICITARIA PROPIA (MERCADO PAGO + MEDIDAS + ADMIN)', () => {
  it('Devuelve los 4 planes (30, 90, 180 y 365 días), 2 packs diferenciados y métricas de audiencia', async () => {
    const repo = new AdRepository();
    const app = express();
    app.use(express.json());
    app.use('/api/ads', createAdRouter({ repo }));

    const res = await request(app).get('/api/ads/plans');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.plans.length, 4);
    assert.deepStrictEqual(
      res.body.data.plans.map((p: any) => p.durationDays),
      [30, 90, 180, 365]
    );
    assert.strictEqual(res.body.data.placements.banner_premium.maxSlots, 2);
    assert.strictEqual(res.body.data.placements.feed_native.maxSlots, 4);
    assert.ok(res.body.data.audienceStats.totalPlayers >= 0);
  });

  it('Valida medidas exactas (rechaza 500x500 y acepta 300x250), requiere aprobación manual en /admin y sirve en /serve', async () => {
    const repo = new AdRepository();
    const storage = new StorageService();
    const app = express();
    app.use(express.json());
    app.use('/api/ads', createAdRouter({ repo, storage }));

    const adminToken = jwt.sign(
      { id: 'admin-1', email: 'admin@jugadorlibre.com', role: 'admin' },
      ENV.JWT_SECRET
    );

    // 1. Alta manual (simula pago aprobado) para Pack B (feed_native, 180 días)
    const manualRes = await request(app)
      .post('/api/ads/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        advertiserEmail: 'botines@marca.com',
        advertiserName: 'Botines Sur',
        placementTier: 'feed_native',
        planId: '180d',
      });
    assert.strictEqual(manualRes.status, 201);
    const { accessCode, id: campaignId } = manualRes.body.data;
    assert.ok(accessCode.startsWith('JL-AD-'));
    assert.strictEqual(manualRes.body.data.amountArs, 68000);

    // 2. Rechaza imagen con medida incorrecta (500x500 en vez de 300x250)
    const wrongImgRes = await request(app)
      .post('/api/ads/portal/creative')
      .field('code', accessCode)
      .field('email', 'botines@marca.com')
      .field('adTitle', 'Botines Pro')
      .field('adDescription', 'Envíos a todo el país con 20% OFF para jugadores.')
      .field('adCtaLabel', 'Ver catálogo')
      .field('adTargetUrl', 'https://botinessur.com')
      .attach('imageDesktop', makePngBuffer(500, 500), {
        filename: 'wrong.png',
        contentType: 'image/png',
      });
    assert.strictEqual(wrongImgRes.status, 400);
    assert.ok(wrongImgRes.body.message.includes('300 x 250'));

    // 3. Acepta medida exacta 300x250 -> pasa a pending_approval (todavía NO sale al aire)
    const okImgRes = await request(app)
      .post('/api/ads/portal/creative')
      .field('code', accessCode)
      .field('email', 'botines@marca.com')
      .field('adTitle', 'Botines Pro')
      .field('adDescription', 'Envíos a todo el país con 20% OFF para jugadores.')
      .field('adCtaLabel', 'Ver catálogo')
      .field('adTargetUrl', 'https://botinessur.com')
      .attach('imageDesktop', makePngBuffer(300, 250), {
        filename: 'ok.png',
        contentType: 'image/png',
      });
    assert.strictEqual(okImgRes.status, 200);
    assert.strictEqual(okImgRes.body.data.status, 'pending_approval');

    const serveBefore = await request(app).get('/api/ads/serve');
    assert.strictEqual(serveBefore.body.data.feed_native.length, 0);

    // 4. Admin aprueba -> pasa a active con startsAt y expiresAt (+180 días) y aparece en /serve
    const approveRes = await request(app)
      .patch(`/api/ads/admin/${campaignId}/moderate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'approve' });
    assert.strictEqual(approveRes.status, 200);
    assert.strictEqual(approveRes.body.data.status, 'active');
    assert.ok(approveRes.body.data.expiresAt);

    const serveAfter = await request(app).get('/api/ads/serve');
    assert.strictEqual(serveAfter.body.data.feed_native.length, 1);
    assert.strictEqual(serveAfter.body.data.feed_native[0].adTitle, 'Botines Pro');

    // 5. Tracking de impresiones y clics
    await request(app).post(`/api/ads/${campaignId}/impression`);
    await request(app).post(`/api/ads/${campaignId}/click`);

    const portalRes = await request(app).get(
      `/api/ads/portal?code=${accessCode}&email=botines@marca.com`
    );
    assert.strictEqual(portalRes.status, 200);
    assert.strictEqual(portalRes.body.data.campaign.impressionsCount, 1);
    assert.strictEqual(portalRes.body.data.campaign.clicksCount, 1);
  });
});
