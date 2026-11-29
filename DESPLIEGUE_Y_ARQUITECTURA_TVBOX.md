# 🖥️ Arquitectura de Producción 24/7 y Despliegue en TV Box

Este documento deja constancia técnica y operativa de la arquitectura de producción de **Jugador Libre**, configurada para funcionar las **24 horas del día de manera 100% autónoma en una TV Box**, permitiendo que la computadora principal de desarrollo permanezca apagada.

---

## 🏗️ 1. Arquitectura del Sistema

```mermaid
flowchart TD
    subgraph Internet ["Nube e Internet"]
        User["Usuarios / Clubes / Futbolistas"]
        CF["Cloudflare Edge CDN / SSL (jugadorlibre.com)"]
        Supa[("Supabase Cloud DB (PostgreSQL - AWS)")]
        Resend["Resend API (Emails Transaccionales)"]
    end

    subgraph TVBox ["TV Box 24/7 (rk322x-box — Armbian Debian 12)"]
        Tunnel["Cloudflare Tunnel (tvbox-gitea)"]
        PM2["PM2 Process Manager (Autostart Systemd)"]
        Front["jl-frontend (Next.js Standalone - Puerto 3001)"]
        Back["jl-backend (Express API - Puerto 4000)"]
        Git["Gitea Git Server (Puerto 3000)"]
        DNS["AdGuard Home (Puerto 3080 / DNS 53)"]
    end

    User --> CF
    CF --> Tunnel
    Tunnel --> Front
    Tunnel --> Back
    Tunnel --> Git

    Back --> Supa
    Back --> Resend
    PM2 --> Front
    PM2 --> Back
```

---

## 📍 2. Datos de Conexión de la TV Box

| Parámetro | Valor |
| :--- | :--- |
| **Hostname** | `rk322x-box` |
| **Sistema Operativo** | Armbian 26.8.3 bookworm (Debian 12, Linux 6.18 armv7l) |
| **IP Red Local (LAN)** | `192.168.1.192` |
| **IP Tailscale (Remoto)** | `100.103.103.75` |
| **Usuario SSH** | `root` |
| **Directorio de la Aplicación** | `/opt/jugador-libre/` |
| **Consumo eléctrico estimado** | ~3 a 5 Watts (despreciable en la factura de luz) |

---

## ⚙️ 3. Servicios en Ejecución dentro de la TV Box

| Proceso PM2 | Directorio | Puerto Local | Consumo RAM | Estado |
| :--- | :--- | :--- | :--- | :--- |
| **`jl-frontend`** | `/opt/jugador-libre/frontend` | `3001` | ~60 MB | 🟢 Online |
| **`jl-backend`** | `/opt/jugador-libre/backend` | `4000` | ~56 MB | 🟢 Online |

### Otros servicios activos en la TV Box:
* **Gitea:** Puerto `3000` (almacena los repositorios git `jugador-libre-backend` y `jugador-libre-frontend`).
* **Cloudflare Tunnel (`tvbox-gitea`):** Conecta de forma segura y sin abrir puertos en el módem el tráfico de `jugadorlibre.com` y `api.jugadorlibre.com`.
* **AdGuard Home:** Puerto `3080` (bloqueador de publicidad y servidor DNS local).
* **Arranque en frío (Reboot resilience):** El servicio `pm2-root.service` está habilitado en `systemd`. Si se corta la luz o la TV Box se reinicia, **ambos servicios levantan automáticamente**.

---

## 🔌 4. Independencia de la PC Principal

> [!IMPORTANT]
> **La computadora de desarrollo puede estar apagada o desconectada.**
> Todo el código ejecutable, librerías, variables de entorno y túneles corren de forma nativa en la memoria RAM y procesador de la TV Box.

* En la PC principal **no queda ningún proceso activo ni servidores corriendo en terminal**.
* La base de datos está alojada en **Supabase Cloud**, por lo que tampoco consume recursos de la PC ni se degrada si la PC se apaga.

---

## 🚀 5. Flujo de Trabajo para Publicar Nuevas Versiones

Cuando quieras programar cambios, mejoras o corregir cosas en el futuro:

### Paso 1: Trabajar en tu PC (Rama `main`)
Prendes tu PC y programas normalmente en tu editor. Subes tus avances diarios a Gitea:
```bash
git add .
git commit -m "feat: nueva funcionalidad"
git push gitea main
```
*(Esto guarda tu trabajo en tu servidor Git sin modificar la web pública en vivo).*

---

### Paso 2: Desplegar a Producción con 1 solo comando
Cuando hayas probado tus cambios y decidas que la versión está lista para salir al público:

Abre la terminal en la raíz del proyecto en tu PC (`d:\Nueva carpeta`) y ejecuta:
```bash
npm run deploy
```

#### ¿Qué hace este comando automáticamente en ~15 segundos?
1. Sincroniza y fusiona (`merge`) la rama `main` hacia `produccion` en Gitea.
2. Compila el backend TypeScript (`tsc`) y el frontend Next.js Standalone en tu PC aprovechando la potencia de tu CPU.
3. Se conecta por red local / Tailscale a la TV Box y transfiere los archivos compilados por SFTP.
4. Descomprime en `/opt/jugador-libre/` y ejecuta `pm2 reload all` en la TV Box.
5. **Cero tiempo de inactividad (Zero-downtime):** La web nunca se cae mientras se actualiza.

### Paso 3: Apagar la PC
Una vez que veas el mensaje `✅ ¡DESPLIEGUE A PRODUCCIÓN COMPLETADO CON ÉXITO!`, puedes **apagar tu computadora nuevamente**. La TV Box ya quedó actualizada.

---

## 🛠️ 6. Comandos Útiles de Mantenimiento en la TV Box

Si alguna vez entras por SSH a la TV Box (`ssh root@192.168.1.192` o `ssh root@100.103.103.75`):

```bash
# Ver estado de los procesos de Jugador Libre
pm2 status

# Ver logs en vivo del backend
pm2 logs jl-backend

# Ver logs en vivo del frontend
pm2 logs jl-frontend

# Reiniciar los servicios manualmente
pm2 restart all

# Ver consumo de memoria RAM de la TV Box
free -m
```
