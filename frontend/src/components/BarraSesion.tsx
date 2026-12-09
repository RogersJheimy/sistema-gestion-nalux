"use client";

import { useId } from "react";
import { Icono } from "@/components/Iconos";
import { abrirBuscadorGlobal } from "@/components/sistema/BuscadorGlobal";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Avatar } from "@/components/ui/Avatar";

type Props = { menuAbierto: boolean; alAbrirMenu: () => void };

/** Barra superior: menú (celular), óptica, búsqueda global (Ctrl+K), sucursal activa, tema, usuario y salir. */
export function BarraSesion({ menuAbierto, alAbrirMenu }: Props) {
  const idSucursal = useId();
  const { sesion, sucursalActiva, cambiarSucursal, tema, cambiarTema, cerrarSesion } = useSesion();
  const siguienteTema = tema === "oscuro" ? "claro" : "oscuro";

  return (
    <header className="barra-superior">
      <div className="barra-izquierda">
        <button
          type="button"
          className="boton-icono barra-menu"
          onClick={alAbrirMenu}
          aria-label="Abrir menú"
          aria-controls="menu-lateral"
          aria-expanded={menuAbierto}
        >
          <Icono nombre="menu" />
        </button>
        <span className="barra-optica">{sesion.organizacion.nombre}</span>
        <button type="button" className="barra-buscar" onClick={abrirBuscadorGlobal} aria-label="Buscar pacientes, productos o ventas (Ctrl+K)">
          <Icono nombre="buscar" tamano={18} />
          <span className="barra-buscar-texto">Buscar…</span>
          <kbd className="atajo-teclado barra-buscar-atajo">Ctrl K</kbd>
        </button>
      </div>

      <div className="barra-derecha">
        {sesion.sucursales.length > 1 ? (
          <div className="selector-sucursal">
            <label htmlFor={idSucursal} className="solo-lector">
              Sucursal activa
            </label>
            <select id={idSucursal} value={sucursalActiva?.id ?? ""} onChange={(e) => cambiarSucursal(e.target.value)}>
              {sesion.sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.tipo === "campana" ? `Campaña · ${s.nombre}` : s.nombre}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <span className="barra-sucursal" title="Sucursal activa">
            {sucursalActiva?.nombre ?? "Sin sucursal asignada"}
          </span>
        )}

        <button
          type="button"
          className="boton-icono"
          onClick={() => cambiarTema(siguienteTema)}
          aria-label={`Cambiar a tema ${siguienteTema}`}
          title={`Tema ${siguienteTema}`}
        >
          <Icono nombre={tema === "oscuro" ? "sol" : "luna"} />
        </button>

        <span className="barra-usuario" title={sesion.usuario.correo}>
          <Avatar nombre={sesion.usuario.nombreCompleto} tamano="sm" />
          <span className="barra-usuario-nombre">{sesion.usuario.nombreCompleto}</span>
        </span>

        <button type="button" className="btn btn-borde btn-compacto barra-salir" onClick={cerrarSesion} aria-label="Salir">
          <Icono nombre="salir" tamano={18} />
          <span className="barra-salir-texto">Salir</span>
        </button>
      </div>
    </header>
  );
}
