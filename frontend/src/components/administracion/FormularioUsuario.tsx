"use client";

import { useEffect, useMemo, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { api, mensajeDeError, type Pagina } from "@/lib/api";
import {
  NOMBRE_TIPO_SUCURSAL,
  type DatosOrganizacion,
  type DatosUsuario,
  type GrupoPermisos,
  type Plantilla,
  type Sucursal,
  type UsuarioFicha,
} from "@/lib/administracion";
import { CasillasPermisos } from "./CasillasPermisos";

type Props = {
  /** Sin usuario = crear (pide contraseña inicial). */
  usuario?: UsuarioFicha;
  alGuardar: (usuario: UsuarioFicha) => void;
  alCancelar: () => void;
};

const VACIO: DatosUsuario = {
  nombreCompleto: "",
  correo: "",
  nombreUsuario: "",
  esAdministradorGeneral: false,
  rolPlantillaId: "",
  permisos: [],
  sucursales: [],
  contrasena: "",
};

function desdeFicha(u: UsuarioFicha): DatosUsuario {
  return {
    nombreCompleto: u.nombre_completo,
    correo: u.correo,
    nombreUsuario: u.nombre_usuario ?? "",
    esAdministradorGeneral: u.es_administrador_general,
    rolPlantillaId: u.rol_plantilla_id ?? "",
    permisos: u.permisos,
    sucursales: u.sucursales.map((s) => s.id),
    contrasena: "",
  };
}

type Catalogos = { grupos: GrupoPermisos[]; plantillas: Plantilla[]; sucursales: Sucursal[]; sufijo: string | null };

/**
 * Crear o editar un usuario (usuarios.administrar).
 * - La plantilla PREMARCA las casillas; después se marcan o desmarcan a mano (U1, D6).
 * - Quien no es administrador general no puede marcar permisos que él no tiene, ni la casilla
 *   de administrador general (D1): esas casillas salen deshabilitadas. El backend lo vuelve a validar.
 * - Las sucursales: al menos una, salvo para un administrador general (que ve todas).
 */
export function FormularioUsuario({ usuario, alGuardar, alCancelar }: Props) {
  const { sesion, puede } = useSesion();
  const esAdminGeneral = sesion.usuario.esAdministradorGeneral;
  const esUnoMismo = usuario?.id === sesion.usuario.id;
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    setErrorCarga(null);
    (async () => {
      const [grupos, plantillas, sucursales] = await Promise.all([
        api.get<GrupoPermisos[]>("/permisos"),
        api.get<Pagina<Plantilla>>("/plantillas", { consulta: { estado: "todos", tamano: 100 } }),
        api.get<Pagina<Sucursal>>("/sucursales", { consulta: { estado: "todos", tamano: 100 } }),
      ]);
      // El sufijo de usuarios solo lo ve quien administra la configuración; si no, el backend igual lo exige.
      const organizacion = puede("configuracion.administrar") ? await api.get<DatosOrganizacion>("/organizacion").catch(() => null) : null;
      setCatalogos({ grupos, plantillas: plantillas.datos, sucursales: sucursales.datos, sufijo: organizacion?.sufijoUsuarios ?? null });
    })().catch((e) => setErrorCarga(mensajeDeError(e)));
  }, [reintento, puede]);

  const permisosIniciales = useMemo(() => new Set(usuario?.permisos ?? []), [usuario]);
  /** Lo que quien edita NO puede agregar: permisos que él no tiene (salvo los que el usuario ya tenía). */
  const bloqueados = useMemo(() => {
    if (esAdminGeneral || !catalogos) return new Set<string>();
    const propios = new Set(sesion.permisos);
    return new Set(
      catalogos.grupos.flatMap((g) => g.permisos.map((p) => p.codigo)).filter((c) => !propios.has(c) && !permisosIniciales.has(c)),
    );
  }, [esAdminGeneral, catalogos, sesion.permisos, permisosIniciales]);

  const f = useFormulario<DatosUsuario>({
    inicial: usuario ? desdeFicha(usuario) : VACIO,
    validar: (v) => {
      const e: Errores<DatosUsuario> = {};
      if (!v.nombreCompleto.trim()) e.nombreCompleto = "El nombre completo es obligatorio";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.correo.trim())) e.correo = "Escribe un correo válido";
      if (v.nombreUsuario.trim() && !/^[A-Za-z0-9._-]{3,40}$/.test(v.nombreUsuario.trim())) {
        e.nombreUsuario = "De 3 a 40 caracteres: letras, números, punto, guion o guion bajo";
      } else if (v.nombreUsuario.trim() && catalogos?.sufijo && !v.nombreUsuario.trim().toLowerCase().endsWith(`.${catalogos.sufijo}`)) {
        e.nombreUsuario = `Usa la forma nombre.${catalogos.sufijo}`;
      }
      if (!usuario && v.contrasena.length < 8) e.contrasena = "Al menos 8 caracteres";
      if (!v.esAdministradorGeneral && v.sucursales.length === 0) e.sucursales = "Asigna al menos una sucursal o campaña";
      return e;
    },
    alEnviar: async (v) => {
      const cuerpo = {
        nombreCompleto: v.nombreCompleto,
        correo: v.correo,
        nombreUsuario: v.nombreUsuario.trim() || null,
        esAdministradorGeneral: v.esAdministradorGeneral,
        rolPlantillaId: v.rolPlantillaId || null,
        permisos: v.esAdministradorGeneral ? [] : v.permisos,
        sucursales: v.sucursales,
        ...(usuario ? {} : { contrasena: v.contrasena }),
      };
      const guardado = usuario
        ? await api.patch<UsuarioFicha>(`/usuarios/${usuario.id}`, cuerpo)
        : await api.post<UsuarioFicha>("/usuarios", cuerpo);
      alGuardar(guardado);
    },
  });

  if (errorCarga) return <EstadoError mensaje={errorCarga} alReintentar={() => setReintento((n) => n + 1)} />;
  if (!catalogos) return <EstadoCarga />;

  const v = f.valores;
  const plantillasElegibles = catalogos.plantillas.filter((p) => p.activo || p.id === usuario?.rol_plantilla_id);
  // Se ofrecen las vigentes (activas y sin terminar) y las que ya tiene asignadas, para poder quitarlas.
  const sucursalesElegibles = catalogos.sucursales.filter((s) => s.vigente || v.sucursales.includes(s.id));

  function elegirPlantilla(id: string) {
    f.cambiar("rolPlantillaId", id);
    const plantilla = catalogos!.plantillas.find((p) => p.id === id);
    // Premarca: las casillas pasan a ser las de la plantilla (menos las que no se pueden otorgar).
    if (plantilla) f.cambiar("permisos", plantilla.permisos.filter((c) => !bloqueados.has(c)));
  }

  function alternarSucursal(id: string) {
    f.cambiar("sucursales", v.sucursales.includes(id) ? v.sucursales.filter((s) => s !== id) : [...v.sucursales, id]);
  }

  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Nombre completo" error={f.errores.nombreCompleto} requerido>
        <input value={v.nombreCompleto} onChange={(e) => f.cambiar("nombreCompleto", e.target.value)} maxLength={150} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Correo" error={f.errores.correo} requerido>
        <input type="email" value={v.correo} onChange={(e) => f.cambiar("correo", e.target.value)} maxLength={150} autoComplete="off" />
      </Campo>
      <Campo
        etiqueta="Nombre de usuario"
        error={f.errores.nombreUsuario}
        ayuda={catalogos.sufijo ? `Opcional. Forma nombre.${catalogos.sufijo}, p. ej. maria.${catalogos.sufijo}` : "Opcional. Sirve para ingresar sin el correo."}
      >
        <input value={v.nombreUsuario} onChange={(e) => f.cambiar("nombreUsuario", e.target.value)} maxLength={40} autoComplete="off" />
      </Campo>
      {!usuario && (
        <Campo etiqueta="Contraseña inicial" error={f.errores.contrasena} ayuda="Al menos 8 caracteres. Entrégala a la persona en privado." requerido>
          <input type="password" value={v.contrasena} onChange={(e) => f.cambiar("contrasena", e.target.value)} maxLength={128} autoComplete="new-password" />
        </Campo>
      )}

      <div className="campo-ancho">
        <label className="casilla">
          <input
            type="checkbox"
            checked={v.esAdministradorGeneral}
            disabled={!esAdminGeneral || esUnoMismo}
            onChange={(e) => f.cambiar("esAdministradorGeneral", e.target.checked)}
          />
          <span>
            <strong>Administrador general</strong>: ve y hace todo, en todas las sucursales.
            {!esAdminGeneral && " Solo un administrador general puede marcarlo."}
            {esUnoMismo && esAdminGeneral && " No puedes quitártelo a ti mismo."}
          </span>
        </label>
      </div>

      <fieldset className="campo-ancho grupo-sucursales">
        <legend>
          Sucursales y campañas{" "}
          {!v.esAdministradorGeneral && (
            <span className="obligatorio" aria-hidden="true">
              *
            </span>
          )}
        </legend>
        <p className="campo-ayuda">
          {v.esAdministradorGeneral ? "El administrador general puede trabajar en todas; marcar alguna es opcional." : "Dónde puede trabajar esta persona."}
        </p>
        <div className="casillas-lista">
          {sucursalesElegibles.map((s) => (
            <label key={s.id} className="casilla">
              <input type="checkbox" checked={v.sucursales.includes(s.id)} onChange={() => alternarSucursal(s.id)} />
              <span>
                {s.nombre}{" "}
                <span className="texto-suave">
                  ({NOMBRE_TIPO_SUCURSAL[s.tipo].toLowerCase()}
                  {!s.activo ? ", inactiva" : !s.vigente ? ", terminada" : ""})
                </span>
              </span>
            </label>
          ))}
        </div>
        {f.errores.sucursales && <span className="campo-error">{f.errores.sucursales}</span>}
      </fieldset>

      {!v.esAdministradorGeneral && (
        <>
          <Campo etiqueta="Plantilla de rol" ayuda="Premarca las casillas. Después puedes marcar o desmarcar cada una." error={f.errores.rolPlantillaId}>
            <select value={v.rolPlantillaId} onChange={(e) => elegirPlantilla(e.target.value)}>
              <option value="">Sin plantilla</option>
              {plantillasElegibles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                  {!p.activo ? " (desactivada)" : ""}
                </option>
              ))}
            </select>
          </Campo>
          <div className="campo-ancho">
            <h3 className="subtitulo-formulario">Permisos</h3>
            {bloqueados.size > 0 && (
              <p className="campo-ayuda">Las casillas en gris son permisos que tú no tienes: no puedes otorgarlos.</p>
            )}
            <CasillasPermisos
              grupos={catalogos.grupos}
              marcados={v.permisos}
              alCambiar={(p) => f.cambiar("permisos", p)}
              bloqueados={bloqueados}
              error={f.errores.permisos}
            />
          </div>
        </>
      )}

      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : usuario ? "Guardar cambios" : "Crear usuario"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
