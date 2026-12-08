import { bolivianos } from "@/lib/inventario";
import { dioptria, dip, eje, fechaCorta, fechaHora, type FichaOrden } from "@/lib/ventas";

/**
 * Formato imprimible de la orden de trabajo (A5, PROVISIONAL, decisión B3).
 * El formato real depende de la foto de la orden impresa que enviará la dueña: cuando llegue,
 * solo se cambia este componente (los datos ya vienen completos en FichaOrden).
 */
export function PlantillaOrden({ orden, optica }: { orden: FichaOrden; optica: string }) {
  const ojos = [
    { ojo: "OD", esfera: orden.esfera_od, cilindro: orden.cilindro_od, eje: orden.eje_od, add: orden.add_od, dip: orden.dip_od },
    { ojo: "OI", esfera: orden.esfera_oi, cilindro: orden.cilindro_oi, eje: orden.eje_oi, add: orden.add_oi, dip: orden.dip_oi },
  ];
  return (
    <article className="plantilla-orden">
      <header className="plantilla-orden-cabecera">
        <div>
          <p className="plantilla-orden-optica">{optica}</p>
          <p>{orden.sucursal.nombre}</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p className="plantilla-orden-titulo">Orden de trabajo Nº {orden.numero}</p>
          <p>
            {fechaHora(orden.creado_en)} · Venta {orden.venta.numero}
          </p>
        </div>
      </header>

      <dl className="plantilla-orden-datos">
        <div>
          <dt>Paciente</dt>
          <dd>{orden.paciente?.nombre ?? "—"}</dd>
        </div>
        <div>
          <dt>Celular</dt>
          <dd>{orden.paciente?.celular ?? "—"}</dd>
        </div>
        <div>
          <dt>Fecha prometida</dt>
          <dd>{fechaCorta(orden.fecha_prometida)}</dd>
        </div>
        <div>
          <dt>Laboratorio</dt>
          <dd>{orden.laboratorio ?? "—"}</dd>
        </div>
      </dl>

      <table className="plantilla-orden-tabla">
        <thead>
          <tr>
            <th scope="col">Ojo</th>
            <th scope="col">Esfera</th>
            <th scope="col">Cilindro</th>
            <th scope="col">Eje</th>
            <th scope="col">ADD</th>
            <th scope="col">DIP</th>
          </tr>
        </thead>
        <tbody>
          {ojos.map((o) => (
            <tr key={o.ojo}>
              <th scope="row">{o.ojo}</th>
              <td>{dioptria(o.esfera)}</td>
              <td>{dioptria(o.cilindro)}</td>
              <td>{eje(o.eje)}</td>
              <td>{dioptria(o.add)}</td>
              <td>{dip(o.dip)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>DIP total: {dip(orden.dip_total)}</p>

      <dl className="plantilla-orden-datos">
        {orden.cristales.map((c) => (
          <div key={c.ojo}>
            <dt>Cristal {c.ojo}</dt>
            <dd>
              {c.codigo} · {c.material}
              {c.tipo_lente ? ` · ${c.tipo_lente}` : ""}
              {c.tratamiento ? ` · ${c.tratamiento}` : ""}
            </dd>
          </div>
        ))}
        <div>
          <dt>Montura</dt>
          <dd>{orden.montura ?? "—"}</dd>
        </div>
      </dl>
      {orden.indicaciones && (
        <div>
          <p className="plantilla-orden-etiqueta">Indicaciones</p>
          <p style={{ whiteSpace: "pre-wrap" }}>{orden.indicaciones}</p>
        </div>
      )}

      <footer className="plantilla-orden-pie">
        <span>Total {bolivianos(orden.venta.total)}</span>
        <span>A cuenta {bolivianos(orden.venta.pagado)}</span>
        <strong>Saldo {bolivianos(orden.venta.saldo)}</strong>
      </footer>
      <p className="plantilla-orden-nota">Formato provisional.</p>
    </article>
  );
}
