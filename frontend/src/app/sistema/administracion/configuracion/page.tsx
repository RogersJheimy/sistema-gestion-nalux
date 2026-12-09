"use client";

import { useEffect, useRef, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, mensajeDeError } from "@/lib/api";
import { fechaHora, type DatosOrganizacion } from "@/lib/administracion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type Datos = {
  nombre: string;
  sufijoUsuarios: string;
  prefijoCodigos: string;
  telefono: string;
  whatsapp: string;
  correo: string;
  direccion: string;
  sitioWeb: string;
  presionIntraocular: boolean;
  reglaTotal: "" | "suma_ojos";
  prefijoVentas: string;
  prefijoOrdenes: string;
  categoriaMonturasId: string;
};

const LOGO_MAX = 512 * 1024;
const TELEFONO = /^(?=.*\d)[0-9+\- ]+$/;

function desdeOrganizacion(o: DatosOrganizacion): Datos {
  return {
    nombre: o.nombre,
    sufijoUsuarios: o.sufijoUsuarios ?? "",
    prefijoCodigos: o.prefijoCodigos ?? "",
    telefono: o.contacto.telefono ?? "",
    whatsapp: o.contacto.whatsapp ?? "",
    correo: o.contacto.correo ?? "",
    direccion: o.contacto.direccion ?? "",
    sitioWeb: o.contacto.sitioWeb ?? "",
    presionIntraocular: o.clinica.presionIntraocular,
    reglaTotal: o.cotizador.reglaTotal ?? "",
    prefijoVentas: o.ventas.prefijoNumero ?? "",
    prefijoOrdenes: o.ventas.prefijoOrden ?? "",
    categoriaMonturasId: o.reportes.categoriaMonturasId ?? "",
  };
}

/** Configuración de la óptica (configuracion.administrar): nombre, logo, contacto y sufijo de usuarios. */
export default function ConfiguracionPage() {
  const { puede, recargarSesion } = useSesion();
  const permitido = puede("configuracion.administrar");
  const [organizacion, setOrganizacion] = useState<DatosOrganizacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<DatosOrganizacion>("/organizacion")
      .then(setOrganizacion)
      .catch((e) => setError(mensajeDeError(e)));
  }, [permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Configuración de la óptica" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Configuración de la óptica"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Configuración de la óptica" }]}
      />
      {error ? (
        <div className="tarjeta">
          <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
        </div>
      ) : !organizacion ? (
        <EstadoCarga />
      ) : (
        <>
          <Logo organizacion={organizacion} alCambiar={setOrganizacion} />
          <section className="tarjeta">
            <h2 className="subtitulo-formulario">Datos de la óptica</h2>
            <FormularioOrganizacion
              key={organizacion.nombre + JSON.stringify(organizacion.contacto) + organizacion.sufijoUsuarios}
              organizacion={organizacion}
              alGuardar={(o) => {
                setOrganizacion(o);
                recargarSesion(); // el nombre de la óptica se muestra en la barra superior
              }}
            />
          </section>
        </>
      )}
    </>
  );
}

function FormularioOrganizacion({ organizacion, alGuardar }: { organizacion: DatosOrganizacion; alGuardar: (o: DatosOrganizacion) => void }) {
  const avisos = useAvisos();
  const f = useFormulario<Datos>({
    inicial: desdeOrganizacion(organizacion),
    validar: (v) => {
      const e: Errores<Datos> = {};
      if (!v.nombre.trim()) e.nombre = "El nombre es obligatorio";
      if (v.sufijoUsuarios.trim() && !/^[a-z0-9-]{2,20}$/.test(v.sufijoUsuarios.trim().toLowerCase())) {
        e.sufijoUsuarios = "De 2 a 20 letras minúsculas, números o guiones (sin punto)";
      }
      if (v.prefijoCodigos.trim() && !/^[A-Z0-9-]{1,10}$/.test(v.prefijoCodigos.trim().toUpperCase())) {
        e.prefijoCodigos = "Hasta 10 letras, números o guiones";
      }
      if (v.prefijoVentas.trim() && !/^[A-Z0-9-]{1,10}$/.test(v.prefijoVentas.trim().toUpperCase())) {
        e.prefijoVentas = "Hasta 10 letras, números o guiones";
      }
      if (v.prefijoOrdenes.trim() && !/^[A-Z0-9-]{1,10}$/.test(v.prefijoOrdenes.trim().toUpperCase())) {
        e.prefijoOrdenes = "Hasta 10 letras, números o guiones";
      }
      if (v.telefono.trim() && !TELEFONO.test(v.telefono.trim())) e.telefono = "Solo números, espacios, \"+\" y \"-\"";
      if (v.whatsapp.trim() && !TELEFONO.test(v.whatsapp.trim())) e.whatsapp = "Solo números, espacios, \"+\" y \"-\"";
      if (v.correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.correo.trim())) e.correo = "Escribe un correo válido";
      if (v.sitioWeb.trim() && !/^https?:\/\/\S+$/i.test(v.sitioWeb.trim())) e.sitioWeb = "Debe empezar con http:// o https://";
      return e;
    },
    alEnviar: async (v) => {
      const vacio = (t: string) => t.trim() || null;
      const r = await api.patch<DatosOrganizacion>("/organizacion", {
        nombre: v.nombre,
        sufijoUsuarios: vacio(v.sufijoUsuarios),
        prefijoCodigos: vacio(v.prefijoCodigos.toUpperCase()),
        contacto: { telefono: vacio(v.telefono), whatsapp: vacio(v.whatsapp), correo: vacio(v.correo), direccion: vacio(v.direccion), sitioWeb: vacio(v.sitioWeb) },
        clinica: { presionIntraocular: v.presionIntraocular },
        cotizador: { reglaTotal: v.reglaTotal || null },
        ventas: { prefijoNumero: vacio(v.prefijoVentas.toUpperCase()), prefijoOrden: vacio(v.prefijoOrdenes.toUpperCase()) },
        reportes: { categoriaMonturasId: v.categoriaMonturasId || null },
      });
      avisos.mostrar({ tipo: "exito", mensaje: "Configuración guardada." });
      alGuardar(r);
    },
  });
  const v = f.valores;
  const [categorias, setCategorias] = useState<{ id: string; nombre: string }[] | null>(null);
  useEffect(() => {
    api
      .get<{ id: string; nombre: string }[]>("/organizacion/categorias")
      .then(setCategorias)
      .catch(() => setCategorias([]));
  }, []);

  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Nombre de la óptica" error={f.errores.nombre} requerido className="campo-doble">
        <input value={v.nombre} onChange={(e) => f.cambiar("nombre", e.target.value)} maxLength={150} />
      </Campo>
      <Campo
        etiqueta="Sufijo de los nombres de usuario"
        error={f.errores.sufijoUsuarios}
        ayuda={v.sufijoUsuarios.trim() ? `Los usuarios nuevos se llamarán nombre.${v.sufijoUsuarios.trim().toLowerCase()}` : "Vacío: no se exige ninguna forma."}
      >
        <input value={v.sufijoUsuarios} onChange={(e) => f.cambiar("sufijoUsuarios", e.target.value)} maxLength={20} />
      </Campo>
      <Campo
        etiqueta="Prefijo de los códigos de inventario"
        error={f.errores.prefijoCodigos}
        ayuda={`Los productos nuevos tendrán códigos como ${v.prefijoCodigos.trim().toUpperCase()}000123. Los ya creados no cambian.`}
      >
        <input value={v.prefijoCodigos} onChange={(e) => f.cambiar("prefijoCodigos", e.target.value.toUpperCase())} maxLength={10} />
      </Campo>
      <Campo etiqueta="Teléfono" error={f.errores.telefono}>
        <input type="tel" value={v.telefono} onChange={(e) => f.cambiar("telefono", e.target.value)} maxLength={30} />
      </Campo>
      <Campo etiqueta="WhatsApp" error={f.errores.whatsapp}>
        <input type="tel" value={v.whatsapp} onChange={(e) => f.cambiar("whatsapp", e.target.value)} maxLength={30} />
      </Campo>
      <Campo etiqueta="Correo de contacto" error={f.errores.correo}>
        <input type="email" value={v.correo} onChange={(e) => f.cambiar("correo", e.target.value)} maxLength={150} />
      </Campo>
      <Campo etiqueta="Sitio web" error={f.errores.sitioWeb}>
        <input type="url" value={v.sitioWeb} onChange={(e) => f.cambiar("sitioWeb", e.target.value)} maxLength={200} placeholder="https://" />
      </Campo>
      <Campo etiqueta="Dirección" error={f.errores.direccion} className="campo-ancho">
        <input value={v.direccion} onChange={(e) => f.cambiar("direccion", e.target.value)} maxLength={300} />
      </Campo>
      <fieldset className="campo-ancho" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="subtitulo-formulario">Consulta clínica</legend>
        <label className="casilla">
          <input type="checkbox" checked={v.presionIntraocular} onChange={(e) => f.cambiar("presionIntraocular", e.target.checked)} />
          <span>
            Registrar la presión intraocular (PIO) en las consultas
            <span className="campo-ayuda" style={{ display: "block" }}>
              Desactivada por defecto. Al activarla, la consulta muestra la sección de PIO por ojo y el método.
            </span>
          </span>
        </label>
      </fieldset>
      <fieldset className="campo-ancho" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="subtitulo-formulario">Cotizador</legend>
        <Campo
          etiqueta="Regla del total de la cotización"
          error={f.errores.reglaTotal}
          ayuda={
            v.reglaTotal
              ? "El cotizador muestra el precio de cada ojo y el total como la suma de ambos."
              : "Sin regla: el cotizador muestra solo el precio de cada ojo y avisa que el total está pendiente de configurar."
          }
        >
          <select value={v.reglaTotal} onChange={(e) => f.cambiar("reglaTotal", e.target.value as Datos["reglaTotal"])}>
            <option value="">Sin regla (pendiente de definir)</option>
            <option value="suma_ojos">Suma de ambos ojos</option>
          </select>
        </Campo>
      </fieldset>
      <fieldset className="campo-ancho" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="subtitulo-formulario">Ventas</legend>
        <Campo
          etiqueta="Prefijo del número de venta"
          error={f.errores.prefijoVentas}
          ayuda={`Las ventas nuevas se numerarán como ${v.prefijoVentas.trim().toUpperCase()}000123. Las ya registradas no cambian.`}
        >
          <input value={v.prefijoVentas} onChange={(e) => f.cambiar("prefijoVentas", e.target.value.toUpperCase())} maxLength={10} />
        </Campo>
        <Campo
          etiqueta="Prefijo del número de orden de trabajo"
          error={f.errores.prefijoOrdenes}
          ayuda={`Las órdenes nuevas se numerarán como ${v.prefijoOrdenes.trim().toUpperCase()}000123. Las ya registradas no cambian.`}
        >
          <input value={v.prefijoOrdenes} onChange={(e) => f.cambiar("prefijoOrdenes", e.target.value.toUpperCase())} maxLength={10} />
        </Campo>
      </fieldset>
      <fieldset className="campo-ancho" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="subtitulo-formulario">Inicio y reportes</legend>
        <Campo
          etiqueta="Categoría que cuenta como monturas vendidas"
          error={f.errores.categoriaMonturasId}
          ayuda={
            v.categoriaMonturasId
              ? "El inicio y los reportes muestran las unidades vendidas de esta categoría como «monturas vendidas»."
              : "Sin categoría: no se muestra la tarjeta de monturas vendidas."
          }
        >
          <select value={v.categoriaMonturasId} onChange={(e) => f.cambiar("categoriaMonturasId", e.target.value)} disabled={categorias === null}>
            <option value="">Ninguna</option>
            {categorias?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>
      </fieldset>
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </form>
  );
}

/** Logo: PNG, JPG o WebP de hasta 512 KB, guardado en la base (D3). */
function Logo({ organizacion, alCambiar }: { organizacion: DatosOrganizacion; alCambiar: (o: DatosOrganizacion) => void }) {
  const avisos = useAvisos();
  const entrada = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quitar, setQuitar] = useState(false);
  const logo = organizacion.logo;

  async function elegir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    if (!["image/png", "image/jpeg", "image/webp"].includes(archivo.type)) return setError("El logo debe ser una imagen PNG, JPG o WebP.");
    if (archivo.size > LOGO_MAX) return setError("El logo no puede pasar de 512 KB.");
    setSubiendo(true);
    try {
      const r = await api.subir<DatosOrganizacion>("PUT", "/organizacion/logo", "logo", archivo, archivo.name);
      alCambiar(r);
      avisos.mostrar({ tipo: "exito", mensaje: "Logo actualizado." });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  return (
    <section className="tarjeta logo-optica">
      <div className="logo-vista">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- imagen servida por la API con sesión, sin optimizar
          <img src={`/api/organizacion/logo?v=${encodeURIComponent(logo.actualizadoEn)}`} alt={`Logo de ${organizacion.nombre}`} />
        ) : (
          <span className="texto-suave">Sin logo</span>
        )}
      </div>
      <div className="logo-acciones">
        <h2 className="subtitulo-formulario">Logo</h2>
        <p className="texto-suave m-0 fs-md">
          PNG, JPG o WebP de hasta 512 KB. Se usará en las impresiones (recetas, órdenes).
          {logo ? ` Actualizado: ${fechaHora(logo.actualizadoEn)}.` : ""}
        </p>
        <input
          ref={entrada}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="solo-lector"
          id="archivo-logo"
          aria-label="Archivo del logo"
          tabIndex={-1}
          onChange={(e) => elegir(e.target.files?.[0])}
        />
        <div className="botones-fila">
          <button type="button" className="btn btn-borde-dorado" disabled={subiendo} onClick={() => entrada.current?.click()}>
            {subiendo ? "Subiendo…" : logo ? "Cambiar logo" : "Subir logo"}
          </button>
          {logo && (
            <button type="button" className="btn btn-borde" disabled={subiendo} onClick={() => setQuitar(true)}>
              Quitar logo
            </button>
          )}
        </div>
        {error && (
          <p className="mensaje-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <ModalConfirmacion
        abierto={quitar}
        titulo="¿Quitar el logo?"
        textoConfirmar="Quitar"
        peligro
        alConfirmar={async () => {
          alCambiar(await api.delete<DatosOrganizacion>("/organizacion/logo"));
          setQuitar(false);
          avisos.mostrar({ tipo: "exito", mensaje: "Logo quitado." });
        }}
        alCancelar={() => setQuitar(false)}
      >
        La óptica quedará sin logo hasta que subas otro.
      </ModalConfirmacion>
    </section>
  );
}
