import { describe, it } from 'node:test';
import assert from 'node:assert';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { AdRepository } from '../repositories/ad.repository';
import { createAdRouter } from '../routes/ad.routes';
import { StorageService } from '../services/storage.service';
import { AuthService } from '../services/auth.service';
import { MemoryUserRepository } from '../repositories/user.repository';
import { EmailService } from '../services/email.service';
import { ENV } from '../config/env';

function makePngBuffer(width: number, height: number): Buffer {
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

describe('📢 RED PUBLICITARIA PROPIA v3 (CUENTAS ANUNCIANTE + SECCIONES + MEDIDAS + ADMIN)', () => {
  it('Permite registrar cuentas con rol advertiser y redirige a /publicitar?tab=panel', async () => {
    const authService = new AuthService(new MemoryUserRepository(), new EmailService());
    const reg = await authService.register({
      role: 'advertiser',
      email: 'marketing@botinessur.com',
      password: 'Password123',
      organizationName: 'Botines Sur Oficial',
    });

    assert.strictEqual(reg.user.role, 'advertiser');
    assert.strictEqual(reg.user.organization_name, 'Botines Sur Oficial');
    assert.strictEqual(reg.redirectTo, '/publicitar?tab=panel');
  });

  it('Devuelve planes diferenciados por sección (1 sección vs 4 secciones), cupos y métricas', async () => {
    const repo = new AdRepository();
    const app = express();
    app.use(express.json());
    app.use('/api/ads', createAdRouter({ repo }));

    const res = await request(app).get('/api/ads/plans');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.plans.length, 4);
    assert.strictEqual(res.body.data.plans[0].pricesArs.feed_native, 15000);
    assert.strictEqual(res.body.data.plans[0].pricesArs.feed_native_all, 25000);
    assert.strictEqual(res.body.data.plans[0].pricesArs.banner_premium, 35000);
    assert.ok(res.body.data.placements.feed_native.bySection.empleos);
  });

  it('Segmenta campañas por sección (/empleos vs /jugadores), valida medidas exactas y gestiona my-campaigns', async () => {
    const repo = new AdRepository();
    const storage = new StorageService();
    const app = express();
    app.use(express.json());
    app.use('/api/ads', createAdRouter({ repo, storage }));

    const adminToken = jwt.sign(
      { id: 'admin-1', email: 'admin@jugadorlibre.com', role: 'admin' },
      ENV.JWT_SECRET
    );
    const advertiserToken = jwt.sign(
      { id: 'adv-1', email: 'botines@marca.com', role: 'advertiser' },
      ENV.JWT_SECRET
    );

    // 1. Alta manual para sección específica 'empleos' (Convocatorias, 90 días = $38.000)
    const manualRes = await request(app)
      .post('/api/ads/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        advertiserEmail: 'botines@marca.com',
        advertiserName: 'Botines Sur',
        placementTier: 'feed_native',
        targetSection: 'empleos',
        planId: '90d',
      });
    assert.strictEqual(manualRes.status, 201);
    const { id: campaignId } = manualRes.body.data;
    assert.strictEqual(manualRes.body.data.targetSection, 'empleos');
    assert.strictEqual(manualRes.body.data.amountArs, 38000);

    // 2. El anunciante ve su campaña automáticamente en /my-campaigns
    const myBefore = await request(app)
      .get('/api/ads/my-campaigns')
      .set('Authorization', `Bearer ${advertiserToken}`);
    assert.strictEqual(myBefore.status, 200);
    assert.strictEqual(myBefore.body.data.campaigns.length, 1);

    // 3. Rechaza medida incorrecta (500x500) y acepta 300x250 vía endpoint autenticado
    const badUpload = await request(app)
      .post(`/api/ads/my-campaigns/${campaignId}/creative`)
      .set('Authorization', `Bearer ${advertiserToken}`)
      .field('adTitle', 'Botines Pro')
      .field('adDescription', 'Descuento exclusivo para pruebas en clubes.')
      .field('adCtaLabel', 'Ver catálogo')
      .field('adTargetUrl', 'https://botinessur.com')
      .attach('imageDesktop', makePngBuffer(500, 500), {
        filename: 'wrong.png',
        contentType: 'image/png',
      });
    assert.strictEqual(badUpload.status, 400);

    const okUpload = await request(app)
      .post(`/api/ads/my-campaigns/${campaignId}/creative`)
      .set('Authorization', `Bearer ${advertiserToken}`)
      .field('adTitle', 'Botines Pro')
      .field('adDescription', 'Descuento exclusivo para pruebas en clubes.')
      .field('adCtaLabel', 'Ver catálogo')
      .field('adTargetUrl', 'https://botinessur.com')
      .attach('imageDesktop', makePngBuffer(300, 250), {
        filename: 'ok.png',
        contentType: 'image/png',
      });
    assert.strictEqual(okUpload.status, 200);
    assert.strictEqual(okUpload.body.data.status, 'pending_approval');

    // 4. Admin aprueba -> aparece en /serve?section=empleos pero NO en /serve?section=jugadores
    await request(app)
      .patch(`/api/ads/admin/${campaignId}/moderate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'approve' });

    const serveEmpleos = await request(app).get('/api/ads/serve?section=empleos');
    assert.strictEqual(serveEmpleos.body.data.feed_native.length, 1);

    const serveJugadores = await request(app).get('/api/ads/serve?section=jugadores');
    assert.strictEqual(serveJugadores.body.data.feed_native.length, 0);

    // 5. Métricas agregadas en /my-campaigns
    await request(app).post(`/api/ads/${campaignId}/impression`);
    await request(app).post(`/api/ads/${campaignId}/impression`);
    await request(app).post(`/api/ads/${campaignId}/click`);

    const myAfter = await request(app)
      .get('/api/ads/my-campaigns')
      .set('Authorization', `Bearer ${advertiserToken}`);
    assert.strictEqual(myAfter.body.data.summary.totalImpressions, 2);
    assert.strictEqual(myAfter.body.data.summary.totalClicks, 1);
    assert.strictEqual(myAfter.body.data.summary.ctr, 50);
  });
});
