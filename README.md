# Sorteos MDQ Importaciones

Aplicación web responsive con rutas `/general` y `/vip`. `/` redirige automáticamente a `/general`.

## Ejecutar

```bash
npm install
npm run dev
```

## Persistencia

Por defecto usa `localStorage` del navegador. Para compartir reservas entre dispositivos y usuarios, configurá Supabase:

1. Creá un proyecto en Supabase.
2. Ejecutá `supabase.sql` en el SQL Editor.
3. Copiá `.env.example` a `.env.local`.
4. Completá `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
5. Reiniciá el servidor de desarrollo.

La tabla usa clave única `(sorteo, numero)`, por lo que las reservas simultáneas no pueden pisarse.

## PIN de organizador

Configurá `VITE_GENERAL_PIN` y `VITE_VIP_PIN` en `.env.local`. Si no están definidos, ambos sorteos usan `051120`.
