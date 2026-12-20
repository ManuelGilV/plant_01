# Proxy privado de Pl@ntNet

Este Worker recibe una foto JPEG, la reenvía a Pl@ntNet y devuelve solo el nombre probable, el nombre común y la puntuación. La clave de Pl@ntNet se guarda como secreto en Cloudflare y nunca se incluye en Plant Place.

## Preparación

1. Crea una cuenta de desarrollador de Pl@ntNet y genera una clave de API. Su política actual permite hasta 500 identificaciones diarias gratuitas.
2. (Opcional) Crea una cuenta de Perenual y genera una clave. El plan personal gratuito documenta 100 llamadas diarias y acceso a las primeras 3.000 fichas; la cobertura puede variar.
3. Crea una cuenta gratuita de Cloudflare Workers.
4. En PowerShell, despliega este Worker:

```powershell
cd C:\Users\manue\Documents\Codex\2026-12-18\act-a-como-arquitecto-y-desarrollador\plant-place\backend\plant-identification
npx wrangler@latest login
npx wrangler@latest secret put PLANTNET_API_KEY
npx wrangler@latest secret put PERENUAL_API_KEY
npx wrangler@latest deploy
```

Cuando `secret put` lo pida, pega la clave que corresponda. Para omitir Perenual y dejar los cuidados manuales, puedes saltarte el segundo `secret put`. No añadas claves a un archivo del proyecto ni a GitHub.

5. Copia la URL del Worker que aparece al desplegar y crea `plant-place/.env.local` con esta línea, cambiando la URL por la tuya:

```dotenv
EXPO_PUBLIC_PLANT_IDENTIFY_URL=https://plant-place-plant-identification.TU-SUBDOMINIO.workers.dev/identify
```

La variable contiene una URL pública, no una clave secreta. Reinicia Metro después de crearla:

```powershell
cd C:\Users\manue\Documents\Codex\2026-12-18\act-a-como-arquitecto-y-desarrollador\plant-place
npx expo start --go --tunnel --clear
```

Para que la IPA de GitHub Actions use el servicio, añade también la misma URL en el repositorio de GitHub: **Settings → Secrets and variables → Actions → Variables → New repository variable**. Usa el nombre `PLANT_IDENTIFY_URL`. No hace falta poner allí las claves de Pl@ntNet o Perenual.

## Límites

El Worker limita las solicitudes a 10 por minuto y dirección de red. El contador de Cloudflare es aproximado y puede agrupar a personas conectadas desde la misma red. Pl@ntNet aplica además su cuota diaria. No publiques esta URL como un servicio para terceros sin añadir autenticación y controles de uso propios.

Pl@ntNet devuelve candidatos botánicos, no cuidados. Perenual puede aportar cuidados generales para especies cubiertas. Plant Place conserva los datos y la fuente en el perfil; comprueba siempre la etiqueta, y deja los campos sin confirmar cuando no hay ficha.
