"use client";

import { useMemo, useState } from "react";

type Paciente = { id: number; nombre: string; telefono: string; registrado: string };

/**
 * Datos FICTICIOS de demostración. Esta pantalla aún no está conectada a la API.
 * Los campos definitivos del paciente se confirmarán con NALUX.
 */
const PACIENTES_DEMO: Paciente[] = [
  { id: 1, nombre: "Ana Prueba", telefono: "700 00001", registrado: "02/12/2026" },
  { id: 2, nombre: "Luis Ejemplo", telefono: "700 00002", registrado: "02/12/2026" },
  { id: 3, nombre: "María Demo", telefono: "700 00003", registrado: "03/12/2026" },
  { id: 4, nombre: "Carlos Ficticio", telefono: "700 00004", registrado: "03/12/2026" },
  { id: 5, nombre: "Sofía Muestra", telefono: "700 00005", registrado: "04/12/2026" },
];

export default function PacientesPage() {
  const [busqueda, setBusqueda] = useState("");
  const [mostrarFormulario, setMostrarFormulario] = useState(false);

  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return PACIENTES_DEMO;
    const qTel = q.replace(/\s/g, "");
    return PACIENTES_DEMO.filter(
      (p) => p.nombre.toLowerCase().includes(q) || p.telefono.replace(/\s/g, "").includes(qTel),
    );
  }, [busqueda]);

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Pacientes</h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            Datos ficticios de demostración. Los campos definitivos se confirmarán con NALUX.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-principal"
          onClick={() => setMostrarFormulario((v) => !v)}
          aria-expanded={mostrarFormulario}
        >
          + Nuevo paciente
        </button>
      </div>

      {mostrarFormulario && (
        <form
          className="tarjeta"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: 16,
          }}
          onSubmit={(e) => {
            e.preventDefault();
            setMostrarFormulario(false);
          }}
        >
          <label className="campo">
            Nombres
            <input type="text" name="nombres" placeholder="Ej. Ana" />
          </label>
          <label className="campo">
            Apellidos
            <input type="text" name="apellidos" placeholder="Ej. Prueba" />
          </label>
          <label className="campo">
            Fecha de nacimiento
            <input type="date" name="fechaNacimiento" />
          </label>
          <label className="campo">
            Teléfono
            <input type="tel" name="telefono" placeholder="Ej. 700 00000" />
          </label>
          <p className="aviso-atencion" style={{ gridColumn: "1 / -1" }}>
            Campos provisionales: falta confirmar con NALUX qué datos se registran y cuáles son
            obligatorios. Todavía no se guarda nada.
          </p>
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button type="submit" className="btn btn-principal">
              Guardar
            </button>
            <button
              type="button"
              className="btn btn-borde"
              onClick={() => setMostrarFormulario(false)}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      <label className="campo" style={{ maxWidth: 420 }}>
        Buscar paciente
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Nombre o teléfono"
        />
      </label>

      <div className="tabla-caja">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Paciente</th>
              <th scope="col">Teléfono</th>
              <th scope="col">Registrado</th>
              <th scope="col">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((p) => (
              <tr key={p.id}>
                <td style={{ fontWeight: 500 }}>{p.nombre}</td>
                <td className="texto-suave">{p.telefono}</td>
                <td className="texto-suave">{p.registrado}</td>
                <td>
                  <a href="#" aria-disabled="true">
                    Ver ficha
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filas.length === 0 && (
          <p className="texto-suave" style={{ margin: 0, padding: "24px 20px", fontSize: 14 }}>
            No hay pacientes que coincidan con la búsqueda.
          </p>
        )}
      </div>
    </>
  );
}
