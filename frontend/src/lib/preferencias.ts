/** Claves de localStorage para aplicar tema y menú antes de pintar (la fuente de verdad es usuarios.preferencias). */
export const CLAVE_TEMA = "nalux.tema";
export const CLAVE_MENU = "nalux.menu";
export const claveSucursal = (usuarioId: string) => `nalux.sucursal.${usuarioId}`;

/** Script inline del layout de /sistema: fija html[data-tema] y html[data-menu] sin esperar a la API. */
export const SCRIPT_PREFERENCIAS = `try{var d=document.documentElement;d.dataset.tema=localStorage.getItem(${JSON.stringify(CLAVE_TEMA)})==="oscuro"?"oscuro":"claro";d.dataset.menu=localStorage.getItem(${JSON.stringify(CLAVE_MENU)})==="reducido"?"reducido":"normal";}catch(e){}`;
