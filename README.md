# ⚽ Jugador Libre — Backend API

Repositorio del backend y API REST de **Jugador Libre**, la plataforma de empleo y reclutamiento deportivo.

Construido para operar con **costo $0 en infraestructura de almacenamiento (Cero S3/Blob Storage)** y persistencia 100% relacional en PostgreSQL.

---

## 🚀 Stack Tecnológico

- **Runtime:** Node.js / TypeScript
- **Framework API:** Express / Fastify o Route Handlers de Next.js
- **Base de Datos:** PostgreSQL (Neon / Supabase / Render Free Tier)
- **Cliente DB:** `pg` (node-postgres) o Drizzle ORM / Prisma
- **Validación de Datos:** Zod (Esquemas estrictos biométricos y de URLs)
- **Autenticación:** JWT / Sesiones seguras
- **Mensajería:** Integración de enlaces profundos WhatsApp (`wa.me`) con formato E.164

---

## 📂 Estructura del Repositorio

```text
backend/
├── skills/                           # Skills y guías de desarrollo backend
│   ├── zero-storage-cv-api/          # API de Ficha Técnica sin archivos
│   ├── video-url-validator/          # Sanitizador de enlaces de video
│   ├── open-graph-generator/         # Metadatos dinámicos Open Graph en SSR
│   ├── recruitment-ats-api/          # Embudo de postulaciones y ATS
│   └── direct-whatsapp-integration/  # Validación de teléfono y WhatsApp wa.me
├── src/
│   ├── controllers/                  # Controladores de solicitudes HTTP
│   ├── db/                           # Conexión a BD y scripts DDL / migraciones
│   │   └── schema.sql                # Definición completa de tablas
│   ├── middlewares/                  # Autenticación, control de roles y CORS
│   ├── routes/                       # Definición de rutas y endpoints
│   ├── services/                     # Lógica de negocio y casos de uso
│   └── utils/                        # Sanitizadores de video y teléfonos E.164
├── .env.example
├── package.json
└── README.md
```

---

## 📦 Scripts Disponibles

```bash
# Instalar dependencias
npm install

# Iniciar en modo desarrollo con recarga automática
npm run dev

# Compilar código TypeScript
npm run build

# Iniciar servidor compilado en producción
npm start

# Ejecutar migraciones de base de datos
npm run db:migrate
```

---

## 🔒 Restricciones de Arquitectura
1. **Rechazo a subidas Multipart:** No existen rutas de subida para archivos PDF o Word. Toda la información es persistida como registros JSON en PostgreSQL.
2. **Lista Blanca de Video:** Solo se aceptan y persisten enlaces HTTPS a YouTube, Vimeo y Google Drive previamente sanitizados.
3. **Privacidad de Contacto:** El número telefónico / WhatsApp del jugador solo se entrega a reclutadores con solicitudes activas asociadas.
