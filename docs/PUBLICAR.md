# Publicar una versión

1. Cambia la versión en `Cargo.toml` y en `package.json`. Debe ser la misma.
2. Ejecuta `cargo check` para actualizar `Cargo.lock` y, si cambiaron las dependencias,
   `pnpm notices` para actualizar los avisos de licencias.
3. Anota los cambios en `CHANGELOG.md`.
4. Guarda el commit, por ejemplo `chore: prepara la versión 1.0.0`.
5. Crea la etiqueta y súbela:

   ```powershell
   git tag v1.0.0
   ```

   ```powershell
   git push origin main v1.0.0
   ```

GitHub compila el instalador y prepara un **borrador** en la sección Releases, junto con
`SHA256SUMS.txt`. Descárgalo, instálalo y compruébalo antes de publicarlo.

Para crear el instalador en tu equipo, `pnpm app:build` lo deja en
`target/release/bundle/nsis`.

## Actualizaciones

Instalar una versión nueva encima de la anterior conserva la biblioteca y el progreso.
La base de datos se actualiza sola al abrir Kioku, y antes se guarda al lado una copia
(`kioku.v5.db`, por ejemplo). Una versión antigua no abre los datos de una más nueva, para no
dañarlos; para volver atrás, cierra Kioku y pon esa copia en lugar de `kioku.db`.

Kioku no busca actualizaciones por sí mismo, porque no se conecta a Internet. Si algún día
se quiere, Tauri ofrece `tauri-plugin-updater`: es gratuito y necesita una clave de firma
propia, que se guarda como secreto en GitHub y nunca en el repositorio.

## Firma digital

El instalador no está firmado: un certificado reconocido por Windows es de pago. Por eso
SmartScreen avisa la primera vez que se ejecuta.
