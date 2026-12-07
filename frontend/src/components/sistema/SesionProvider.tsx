"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { fijarSucursalActiva, mensajeDeError } from "@/lib/api";
import { CLAVE_MENU, CLAVE_TEMA, claveSucursal } from "@/lib/preferencias";
import { guardarPreferencias, obtenerSesion, salir, type DatosSesion, type Sucursal, type Tema } from "@/lib/sesion";

/**
 * Estado de la sesión en todo /sistema: se carga una vez con GET /api/sesion.
 *
 * - Tema y menú reducido: se guardan en usuarios.preferencias (PATCH /api/sesion/preferencias)
 *   y además en localStorage, solo para aplicarlos antes de pintar (ver ScriptPreferencias).
 * - Sucursal activa: se elige entre las sucursales de la sesión y se recuerda en este navegador.
 *   El cliente HTTP la envía en cada petición (X-Sucursal-Id) y el backend la valida.
 */

type ContextoSesion = {
  sesion: DatosSesion;
  /** true si el usuario tiene AL MENOS UNO de los permisos indicados. */
  puede: (...codigos: string[]) => boolean;
  sucursalActiva: Sucursal | null;
  cambiarSucursal: (id: string) => void;
  tema: Tema;
  cambiarTema: (tema: Tema) => void;
  menuReducido: boolean;
  alternarMenu: () => void;
  cerrarSesion: () => Promise<void>;
  /** Vuelve a pedir GET /api/sesion (p. ej. tras cambiar las propias sucursales o el nombre de la óptica). */
  recargarSesion: () => void;
};

const Contexto = createContext<ContextoSesion | null>(null);

function leerLocal(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function guardarLocal(clave: string, valor: string) {
  try {
    window.localStorage.setItem(clave, valor);
  } catch {
    /* modo privado o almacenamiento bloqueado: no es grave */
  }
}

function aplicarTema(tema: Tema) {
  document.documentElement.dataset.tema = tema;
  guardarLocal(CLAVE_TEMA, tema);
}
function aplicarMenu(reducido: boolean) {
  document.documentElement.dataset.menu = reducido ? "reducido" : "normal";
  guardarLocal(CLAVE_MENU, reducido ? "reducido" : "normal");
}

export function useSesion(): ContextoSesion {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useSesion debe usarse dentro de <SesionProvider>");
  return valor;
}

export function SesionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const avisos = useAvisos();
  const [sesion, setSesion] = useState<DatosSesion | null>(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const [tema, setTema] = useState<Tema>("claro");
  const [menuReducido, setMenuReducido] = useState(false);
  const [sucursalId, setSucursalId] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    setFallo(false);
    obtenerSesion()
      .then((datos) => {
        if (!vigente) return;
        setSesion(datos);
        setTema(datos.usuario.preferencias.tema);
        setMenuReducido(datos.usuario.preferencias.menuReducido);
        aplicarTema(datos.usuario.preferencias.tema);
        aplicarMenu(datos.usuario.preferencias.menuReducido);
        const recordada = leerLocal(claveSucursal(datos.usuario.id));
        const elegida = datos.sucursales.find((s) => s.id === recordada) ?? datos.sucursales[0] ?? null;
        fijarSucursalActiva(elegida?.id ?? null);
        setSucursalId(elegida?.id ?? null);
      })
      .catch(() => {
        // Un 401 ya redirigió a /login; cualquier otro error permite reintentar.
        if (vigente) setFallo(true);
      });
    return () => {
      vigente = false;
    };
  }, [intento]);

  const puede = useCallback(
    (...codigos: string[]) => !!sesion && (sesion.usuario.esAdministradorGeneral || codigos.some((c) => sesion.permisos.includes(c))),
    [sesion],
  );

  const cambiarSucursal = useCallback(
    (id: string) => {
      if (!sesion || !sesion.sucursales.some((s) => s.id === id)) return;
      fijarSucursalActiva(id);
      setSucursalId(id);
      guardarLocal(claveSucursal(sesion.usuario.id), id);
      // El contenido de la página se vuelve a montar (key = sucursal) y recarga sus datos.
    },
    [sesion],
  );

  const cambiarTema = useCallback(
    (nuevo: Tema) => {
      const anterior = tema;
      setTema(nuevo);
      aplicarTema(nuevo);
      guardarPreferencias({ tema: nuevo }).catch((e) => {
        setTema(anterior);
        aplicarTema(anterior);
        avisos.mostrar({ tipo: "error", mensaje: `No se pudo guardar el tema. ${mensajeDeError(e)}` });
      });
    },
    [tema, avisos],
  );

  const alternarMenu = useCallback(() => {
    const nuevo = !menuReducido;
    setMenuReducido(nuevo);
    aplicarMenu(nuevo);
    guardarPreferencias({ menuReducido: nuevo }).catch((e) => {
      setMenuReducido(!nuevo);
      aplicarMenu(!nuevo);
      avisos.mostrar({ tipo: "error", mensaje: `No se pudo guardar la preferencia del menú. ${mensajeDeError(e)}` });
    });
  }, [menuReducido, avisos]);

  const cerrarSesion = useCallback(async () => {
    await salir();
    fijarSucursalActiva(null);
    router.replace("/login");
    router.refresh();
  }, [router]);

  const recargarSesion = useCallback(() => setIntento((n) => n + 1), []);

  const valor = useMemo<ContextoSesion | null>(
    () =>
      sesion && {
        sesion,
        puede,
        sucursalActiva: sesion.sucursales.find((s) => s.id === sucursalId) ?? null,
        cambiarSucursal,
        tema,
        cambiarTema,
        menuReducido,
        alternarMenu,
        cerrarSesion,
        recargarSesion,
      },
    [sesion, puede, sucursalId, cambiarSucursal, tema, cambiarTema, menuReducido, alternarMenu, cerrarSesion, recargarSesion],
  );

  if (fallo)
    return (
      <div className="pantalla-completa">
        <div className="tarjeta">
          <EstadoError mensaje="No se pudo cargar tu sesión. Revisa tu conexión." alReintentar={() => setIntento((n) => n + 1)} />
        </div>
      </div>
    );
  if (!valor)
    return (
      <div className="pantalla-completa">
        <EstadoCarga texto="Cargando tu sesión…" />
      </div>
    );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
