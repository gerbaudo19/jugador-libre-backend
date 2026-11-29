import { Router, Request, Response } from 'express';
import { MercadoPagoConfig, Preference } from 'mercadopago';
import { ENV } from '../config/env';

export const donationRouter = Router();

donationRouter.get('/info', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      titular: 'Jugador Libre',
      isCheckoutEnabled: Boolean(ENV.MERCADOPAGO_ACCESS_TOKEN),
      suggestedAmounts: [
        { amount: 1000, label: 'Un café para el servidor', emoji: '☕' },
        { amount: 2500, label: 'Mantenimiento mensual', emoji: '⚽' },
        { amount: 5000, label: 'Apoyo a visorías y scouting', emoji: '⭐' },
        { amount: 10000, label: 'Sponsor comunitario', emoji: '🏆' }
      ]
    }
  });
});

donationRouter.post('/create-preference', async (req: Request, res: Response) => {
  try {
    const { amount, title } = req.body;
    const numericAmount = Number(amount);

    if (!numericAmount || numericAmount < 100) {
      return res.status(400).json({
        success: false,
        message: 'El monto mínimo de donación es de $100 ARS'
      });
    }

    if (!ENV.MERCADOPAGO_ACCESS_TOKEN) {
      return res.status(503).json({
        success: false,
        message: 'El servicio de donaciones con Mercado Pago no está disponible en este momento.'
      });
    }

    const client = new MercadoPagoConfig({ accessToken: ENV.MERCADOPAGO_ACCESS_TOKEN });
    const preference = new Preference(client);

    const baseUrl = ENV.FRONTEND_URL && !ENV.FRONTEND_URL.includes('localhost')
      ? ENV.FRONTEND_URL
      : 'https://jugadorlibre.com';

    const preferenceResult = await preference.create({
      body: {
        items: [
          {
            id: 'donacion-jugadorlibre',
            title: title || 'Donación y Aporte Comunitario a Jugador Libre',
            description: 'Contribución para el mantenimiento de servidores y acceso gratuito para futbolistas',
            quantity: 1,
            unit_price: numericAmount,
            currency_id: 'ARS'
          }
        ],
        back_urls: {
          success: `${baseUrl}/donar?status=success`,
          failure: `${baseUrl}/donar?status=failure`,
          pending: `${baseUrl}/donar?status=pending`
        },
        auto_return: 'approved'
      }
    });

    return res.json({
      success: true,
      init_point: preferenceResult.init_point,
      sandbox_init_point: preferenceResult.sandbox_init_point
    });
  } catch (err: any) {
    console.error('Error al crear preferencia de Mercado Pago:', err);
    return res.status(500).json({
      success: false,
      message: 'No se pudo generar la preferencia de Mercado Pago',
      error: err.message
    });
  }
});
